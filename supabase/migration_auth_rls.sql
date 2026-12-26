-- ============================================================================
-- RPG Companion — Limpeza Completa (Opção B) + Migração Supabase Auth + RLS
-- Projeto: cuqzlhrkmceqjgbytdww (Postgres 17)
-- ============================================================================
-- Rode este script inteiro de uma vez no SQL Editor do Supabase Dashboard.
-- Depois, em Authentication -> Providers -> Email, desative "Confirm email"
-- para que o cadastro com Usuário + Senha funcione imediatamente.
-- ============================================================================

begin;

-- 1. Limpeza total dos dados antigos (Opção B)
truncate table
  public.members,
  public.canvas_state,
  public.characters,
  public.lobbies,
  public.users
cascade;

-- 2. Remover RPCs antigas inseguras (SECURITY DEFINER abertas para anon)
drop function if exists public.buscar_meus_personagens(text, text);
drop function if exists public.deletar_meu_personagem(text, text, text);
drop function if exists public.salvar_meu_personagem(
  text, text, text, text, text, text, integer, integer, integer, integer, integer, jsonb, jsonb, text
);

-- 3. Remover chaves estrangeiras antigas e a tabela caseira public.users
alter table public.characters drop constraint if exists characters_owner_fkey;
alter table public.lobbies    drop constraint if exists lobbies_owner_id_fkey;
drop table if exists public.users cascade;

-- 4. Schema privado (não exposto na API PostgREST) para segredos e triggers
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- 5. Tabela de perfis vinculada ao Supabase Auth (auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_-]{3,20}$'),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_authenticated" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;

create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Trigger automático para criar o profile ao registrar no Supabase Auth
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
begin
  v_username := lower(trim(coalesce(new.raw_user_meta_data->>'username', '')));
  if v_username = '' then
    v_username := lower(regexp_replace(split_part(coalesce(new.email, new.id::text), '@', 1), '[^a-z0-9_-]', '', 'g'));
  end if;

  insert into public.profiles (id, username)
  values (new.id, left(v_username, 20));

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- 6. Characters: dono real via auth.uid() + RLS completo
alter table public.characters
  add column if not exists user_id uuid not null references auth.users(id) on delete cascade;

alter table public.characters
  alter column owner set not null;

create index if not exists idx_characters_user_id on public.characters(user_id);

alter table public.characters enable row level security;

drop policy if exists "characters_select_own" on public.characters;
drop policy if exists "characters_insert_own" on public.characters;
drop policy if exists "characters_update_own" on public.characters;
drop policy if exists "characters_delete_own" on public.characters;

create policy "characters_select_own"
  on public.characters for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "characters_insert_own"
  on public.characters for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "characters_update_own"
  on public.characters for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "characters_delete_own"
  on public.characters for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 7. Lobbies: remove pw_hash da tabela pública + dono real via owner_user_id
alter table public.lobbies drop column if exists pw_hash;
alter table public.lobbies
  add column if not exists owner_user_id uuid not null references auth.users(id) on delete cascade;

create index if not exists idx_lobbies_owner_user_id on public.lobbies(owner_user_id);

drop policy if exists "Apenas o dono deleta o lobby" on public.lobbies;
drop policy if exists "Qualquer um pode criar lobby" on public.lobbies;
drop policy if exists "Visualização seletiva de lobbies" on public.lobbies;
drop policy if exists "lobbies: criação autenticada" on public.lobbies;
drop policy if exists "lobbies: deleção apenas pelo dono" on public.lobbies;
drop policy if exists "lobbies: leitura pública" on public.lobbies;

alter table public.lobbies enable row level security;

create policy "lobbies_select_authenticated"
  on public.lobbies for select
  to authenticated
  using (true);

create policy "lobbies_insert_own"
  on public.lobbies for insert
  to authenticated
  with check ((select auth.uid()) = owner_user_id);

create policy "lobbies_update_own"
  on public.lobbies for update
  to authenticated
  using ((select auth.uid()) = owner_user_id)
  with check ((select auth.uid()) = owner_user_id);

create policy "lobbies_delete_own"
  on public.lobbies for delete
  to authenticated
  using ((select auth.uid()) = owner_user_id);

-- 8. Segredos de salas privadas fora do schema public (invisível ao cliente)
create table if not exists private.lobby_secrets (
  lobby_id text primary key references public.lobbies(id) on delete cascade,
  pw_hash text not null
);

alter table private.lobby_secrets enable row level security;

-- RPC segura: cria lobby + salva senha bcrypt em private.lobby_secrets
create or replace function public.criar_lobby_seguro(
  p_id text,
  p_name text,
  p_is_public boolean,
  p_password text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_username text;
begin
  if v_uid is null then
    raise exception 'Usuário não autenticado';
  end if;

  select username into v_username
  from public.profiles
  where id = v_uid;

  if v_username is null then
    raise exception 'Perfil não encontrado';
  end if;

  if length(trim(coalesce(p_name, ''))) < 2 or length(trim(p_name)) > 40 then
    raise exception 'Nome do lobby inválido';
  end if;

  insert into public.lobbies (id, name, owner_id, owner_user_id, is_public, created_at)
  values (
    p_id,
    trim(p_name),
    v_username,
    v_uid,
    p_is_public,
    (extract(epoch from now()) * 1000)::bigint
  );

  if not p_is_public then
    if trim(coalesce(p_password, '')) = '' then
      raise exception 'Salas privadas exigem senha';
    end if;

    insert into private.lobby_secrets (lobby_id, pw_hash)
    values (p_id, extensions.crypt(p_password, extensions.gen_salt('bf')));
  end if;
end;
$$;

-- RPC segura: valida senha da sala privada no servidor
create or replace function public.verificar_senha_lobby(
  p_lobby_id text,
  p_password text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_public boolean;
  v_owner_uid uuid;
  v_hash text;
begin
  if v_uid is null then
    return false;
  end if;

  select is_public, owner_user_id
    into v_is_public, v_owner_uid
  from public.lobbies
  where id = p_lobby_id;

  if not found then
    return false;
  end if;

  if v_is_public or v_owner_uid = v_uid then
    return true;
  end if;

  select pw_hash into v_hash
  from private.lobby_secrets
  where lobby_id = p_lobby_id;

  if v_hash is null then
    return true;
  end if;

  return extensions.crypt(coalesce(p_password, ''), v_hash) = v_hash;
end;
$$;

revoke all on function public.criar_lobby_seguro(text, text, boolean, text) from public, anon;
revoke all on function public.verificar_senha_lobby(text, text) from public, anon;
grant execute on function public.criar_lobby_seguro(text, text, boolean, text) to authenticated;
grant execute on function public.verificar_senha_lobby(text, text) to authenticated;

-- 9. Members: presença autenticada sem spoofing de usuário
alter table public.members
  add column if not exists user_id uuid not null references auth.users(id) on delete cascade;

create index if not exists idx_members_user_id  on public.members(user_id);
create index if not exists idx_members_lobby_id on public.members(lobby_id);

drop policy if exists "Leitura livre de membros na mesa" on public.members;
drop policy if exists "Usuário gerencia própria presença" on public.members;
drop policy if exists "members: atualização livre" on public.members;
drop policy if exists "members: deleção ao sair" on public.members;
drop policy if exists "members: leitura pública" on public.members;
drop policy if exists "members: upsert livre (presença online)" on public.members;

alter table public.members enable row level security;

create policy "members_select_authenticated"
  on public.members for select
  to authenticated
  using (true);

create policy "members_insert_own"
  on public.members for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and username = (select p.username from public.profiles p where p.id = (select auth.uid()))
  );

create policy "members_update_own"
  on public.members for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and username = (select p.username from public.profiles p where p.id = (select auth.uid()))
  );

create policy "members_delete_own"
  on public.members for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 10. Canvas state: leitura para autenticados, escrita apenas Mestre ativo ou dono da sala
drop policy if exists "Sincronização livre do Canvas" on public.canvas_state;
drop policy if exists "canvas_state: atualização livre" on public.canvas_state;
drop policy if exists "canvas_state: escrita livre" on public.canvas_state;
drop policy if exists "canvas_state: leitura pública" on public.canvas_state;

alter table public.canvas_state enable row level security;

create policy "canvas_select_authenticated"
  on public.canvas_state for select
  to authenticated
  using (true);

create policy "canvas_insert_gm_or_owner"
  on public.canvas_state for insert
  to authenticated
  with check (
    exists (
      select 1 from public.lobbies l
      where l.id = lobby_id and l.owner_user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.members m
      where m.lobby_id = canvas_state.lobby_id
        and m.user_id = (select auth.uid())
        and m.role = 'mestre'
    )
  );

create policy "canvas_update_gm_or_owner"
  on public.canvas_state for update
  to authenticated
  using (
    exists (
      select 1 from public.lobbies l
      where l.id = lobby_id and l.owner_user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.members m
      where m.lobby_id = canvas_state.lobby_id
        and m.user_id = (select auth.uid())
        and m.role = 'mestre'
    )
  )
  with check (
    exists (
      select 1 from public.lobbies l
      where l.id = lobby_id and l.owner_user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.members m
      where m.lobby_id = canvas_state.lobby_id
        and m.user_id = (select auth.uid())
        and m.role = 'mestre'
    )
  );

create policy "canvas_delete_gm_or_owner"
  on public.canvas_state for delete
  to authenticated
  using (
    exists (
      select 1 from public.lobbies l
      where l.id = lobby_id and l.owner_user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.members m
      where m.lobby_id = canvas_state.lobby_id
        and m.user_id = (select auth.uid())
        and m.role = 'mestre'
    )
  );

-- 11. Storage (canvas_images): leitura pública (para renderizar URLs), escrita só autenticados
drop policy if exists "Permitir Uploads 1u12pmn_0" on storage.objects;
drop policy if exists "Permitir Uploads 1u12pmn_1" on storage.objects;
drop policy if exists "Permitir Uploads 1u12pmn_2" on storage.objects;
drop policy if exists "canvas_images_select_public" on storage.objects;
drop policy if exists "canvas_images_insert_auth" on storage.objects;
drop policy if exists "canvas_images_update_auth" on storage.objects;
drop policy if exists "canvas_images_delete_auth" on storage.objects;

create policy "canvas_images_select_public"
  on storage.objects for select
  to public
  using (bucket_id = 'canvas_images');

create policy "canvas_images_insert_auth"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'canvas_images');

create policy "canvas_images_update_auth"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'canvas_images')
  with check (bucket_id = 'canvas_images');

create policy "canvas_images_delete_auth"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'canvas_images');

-- 12. Papel de Administrador (is_admin) protegido contra auto-promoção
alter table public.profiles
  add column if not exists is_admin boolean not null default false;

revoke insert, update on public.profiles from authenticated;
grant insert (id, username) on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and is_admin = true
  );
$$;

revoke all on function private.is_admin() from public, anon, authenticated;
grant execute on function private.is_admin() to authenticated;

create or replace function public.verificar_senha_lobby(
  p_lobby_id text,
  p_password text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_public boolean;
  v_owner_uid uuid;
  v_hash text;
begin
  if v_uid is null then
    return false;
  end if;

  select is_public, owner_user_id
    into v_is_public, v_owner_uid
  from public.lobbies
  where id = p_lobby_id;

  if not found then
    return false;
  end if;

  if v_is_public or v_owner_uid = v_uid or private.is_admin() then
    return true;
  end if;

  select pw_hash into v_hash
  from private.lobby_secrets
  where lobby_id = p_lobby_id;

  if v_hash is null then
    return true;
  end if;

  return extensions.crypt(coalesce(p_password, ''), v_hash) = v_hash;
end;
$$;

drop policy if exists "lobbies_delete_admin" on public.lobbies;
create policy "lobbies_delete_admin"
  on public.lobbies for delete
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "members_delete_admin" on public.members;
create policy "members_delete_admin"
  on public.members for delete
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "canvas_admin_all" on public.canvas_state;
create policy "canvas_admin_all"
  on public.canvas_state for all
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- 13. V2: Log de rolagens persistente, Rastreador de Combate, Névoa de Guerra e Visão do Grupo
create table if not exists public.roll_logs (
  id bigint primary key,
  lobby_id text not null references public.lobbies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  char_name text not null,
  dice text not null,
  res jsonb not null default '[]'::jsonb,
  attr text not null default '',
  skill_name text not null default '',
  total integer not null,
  bpd integer not null default 0,
  fb integer not null default 0,
  is_crit boolean not null default false,
  is_crit_fail boolean not null default false,
  is_secret boolean not null default false,
  adv_mode text not null default 'normal',
  created_at bigint not null
);

create index if not exists idx_roll_logs_lobby_created
  on public.roll_logs(lobby_id, created_at desc);

alter table public.roll_logs enable row level security;

drop policy if exists "roll_logs_select_visible" on public.roll_logs;
create policy "roll_logs_select_visible"
  on public.roll_logs for select
  to authenticated
  using (
    not is_secret
    or user_id = (select auth.uid())
    or (select private.is_admin())
    or exists (
      select 1 from public.members m
      where m.lobby_id = roll_logs.lobby_id
        and m.user_id = (select auth.uid())
        and m.role = 'mestre'
    )
  );

drop policy if exists "roll_logs_insert_own" on public.roll_logs;
create policy "roll_logs_insert_own"
  on public.roll_logs for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "roll_logs_delete_gm_or_admin" on public.roll_logs;
create policy "roll_logs_delete_gm_or_admin"
  on public.roll_logs for delete
  to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.lobbies l
      where l.id = lobby_id and l.owner_user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.members m
      where m.lobby_id = roll_logs.lobby_id
        and m.user_id = (select auth.uid())
        and m.role = 'mestre'
    )
  );

create table if not exists public.combat_state (
  lobby_id text primary key references public.lobbies(id) on delete cascade,
  entries jsonb not null default '[]'::jsonb,
  turn_index integer not null default 0,
  round integer not null default 1,
  active boolean not null default false,
  ts bigint not null default 0
);

alter table public.combat_state enable row level security;

drop policy if exists "combat_select_authenticated" on public.combat_state;
create policy "combat_select_authenticated"
  on public.combat_state for select
  to authenticated
  using (true);

drop policy if exists "combat_write_gm_or_admin" on public.combat_state;
create policy "combat_write_gm_or_admin"
  on public.combat_state for all
  to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.lobbies l
      where l.id = lobby_id and l.owner_user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.members m
      where m.lobby_id = combat_state.lobby_id
        and m.user_id = (select auth.uid())
        and m.role = 'mestre'
    )
  )
  with check (
    (select private.is_admin())
    or exists (
      select 1 from public.lobbies l
      where l.id = lobby_id and l.owner_user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.members m
      where m.lobby_id = combat_state.lobby_id
        and m.user_id = (select auth.uid())
        and m.role = 'mestre'
    )
  );

alter table public.canvas_state
  add column if not exists fog_enabled boolean not null default false,
  add column if not exists fog_reveals jsonb not null default '[]'::jsonb,
  add column if not exists map_locked boolean not null default false;

drop policy if exists "characters_select_gm_in_lobby" on public.characters;
create policy "characters_select_gm_in_lobby"
  on public.characters for select
  to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1
      from public.members m_player
      join public.members m_gm
        on m_gm.lobby_id = m_player.lobby_id
      where m_player.char_id = characters.id
        and m_gm.user_id = (select auth.uid())
        and m_gm.role = 'mestre'
    )
  );

-- 14. V3: Avatar, Inventário, Moedas, Condições, Diário, Notas Secretas, Cena/Clima e Tokens de Jogador
alter table public.characters
  add column if not exists avatar_url text not null default '',
  add column if not exists inventory jsonb not null default '[]'::jsonb,
  add column if not exists gold integer not null default 0,
  add column if not exists conditions jsonb not null default '[]'::jsonb;

alter table public.canvas_state
  add column if not exists allow_player_token_move boolean not null default true;

create table if not exists public.lobby_notes (
  lobby_id text primary key references public.lobbies(id) on delete cascade,
  shared_notes text not null default '',
  updated_by text not null default '',
  ts bigint not null default 0
);

alter table public.lobby_notes enable row level security;

drop policy if exists "lobby_notes_select_auth" on public.lobby_notes;
create policy "lobby_notes_select_auth"
  on public.lobby_notes for select
  to authenticated
  using (true);

drop policy if exists "lobby_notes_write_auth" on public.lobby_notes;
create policy "lobby_notes_write_auth"
  on public.lobby_notes for all
  to authenticated
  using (
    (select private.is_admin())
    or exists (select 1 from public.lobbies l where l.id = lobby_id and l.owner_user_id = (select auth.uid()))
    or exists (select 1 from public.members m where m.lobby_id = lobby_notes.lobby_id and m.user_id = (select auth.uid()))
  )
  with check (
    (select private.is_admin())
    or exists (select 1 from public.lobbies l where l.id = lobby_id and l.owner_user_id = (select auth.uid()))
    or exists (select 1 from public.members m where m.lobby_id = lobby_notes.lobby_id and m.user_id = (select auth.uid()))
  );

create table if not exists public.lobby_gm_notes (
  lobby_id text primary key references public.lobbies(id) on delete cascade,
  secret_notes text not null default '',
  ts bigint not null default 0
);

alter table public.lobby_gm_notes enable row level security;

drop policy if exists "lobby_gm_notes_gm_only" on public.lobby_gm_notes;
create policy "lobby_gm_notes_gm_only"
  on public.lobby_gm_notes for all
  to authenticated
  using (
    (select private.is_admin())
    or exists (select 1 from public.lobbies l where l.id = lobby_id and l.owner_user_id = (select auth.uid()))
    or exists (select 1 from public.members m where m.lobby_id = lobby_gm_notes.lobby_id and m.user_id = (select auth.uid()) and m.role = 'mestre')
  )
  with check (
    (select private.is_admin())
    or exists (select 1 from public.lobbies l where l.id = lobby_id and l.owner_user_id = (select auth.uid()))
    or exists (select 1 from public.members m where m.lobby_id = lobby_gm_notes.lobby_id and m.user_id = (select auth.uid()) and m.role = 'mestre')
  );

create table if not exists public.lobby_scene (
  lobby_id text primary key references public.lobbies(id) on delete cascade,
  time_of_day text not null default 'dia',
  weather text not null default 'limpo',
  day_count integer not null default 1,
  show_banner boolean not null default false,
  ts bigint not null default 0
);

alter table public.lobby_scene enable row level security;

drop policy if exists "lobby_scene_select_auth" on public.lobby_scene;
create policy "lobby_scene_select_auth"
  on public.lobby_scene for select
  to authenticated
  using (true);

drop policy if exists "lobby_scene_write_gm_only" on public.lobby_scene;
create policy "lobby_scene_write_gm_only"
  on public.lobby_scene for all
  to authenticated
  using (
    (select private.is_admin())
    or exists (select 1 from public.lobbies l where l.id = lobby_id and l.owner_user_id = (select auth.uid()))
    or exists (select 1 from public.members m where m.lobby_id = lobby_scene.lobby_id and m.user_id = (select auth.uid()) and m.role = 'mestre')
  )
  with check (
    (select private.is_admin())
    or exists (select 1 from public.lobbies l where l.id = lobby_id and l.owner_user_id = (select auth.uid()))
    or exists (select 1 from public.members m where m.lobby_id = lobby_scene.lobby_id and m.user_id = (select auth.uid()) and m.role = 'mestre')
  );

-- 15. V4: Hub Inicial (sistema/descrição nas mesas, avatar no perfil e edição de mesa para admin)
alter table public.lobbies
  add column if not exists system_name text not null default 'Sistema Próprio',
  add column if not exists description text not null default '';

alter table public.profiles
  add column if not exists avatar_url text not null default '';

grant update (username, avatar_url) on public.profiles to authenticated;

drop policy if exists "lobbies_update_admin" on public.lobbies;
create policy "lobbies_update_admin"
  on public.lobbies for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create or replace function public.criar_lobby_seguro(
  p_id text,
  p_name text,
  p_is_public boolean,
  p_password text default '',
  p_system_name text default 'Sistema Próprio',
  p_description text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_username text;
begin
  if v_uid is null then
    raise exception 'Usuário não autenticado';
  end if;

  select username into v_username
  from public.profiles
  where id = v_uid;

  if v_username is null then
    raise exception 'Perfil não encontrado';
  end if;

  if length(trim(coalesce(p_name, ''))) < 2 or length(trim(p_name)) > 40 then
    raise exception 'Nome do lobby inválido';
  end if;

  insert into public.lobbies (id, name, owner_id, owner_user_id, is_public, created_at, system_name, description)
  values (
    p_id,
    trim(p_name),
    v_username,
    v_uid,
    p_is_public,
    (extract(epoch from now()) * 1000)::bigint,
    coalesce(nullif(trim(p_system_name), ''), 'Sistema Próprio'),
    left(trim(coalesce(p_description, '')), 180)
  );

  if not p_is_public then
    if trim(coalesce(p_password, '')) = '' then
      raise exception 'Salas privadas exigem senha';
    end if;

    insert into private.lobby_secrets (lobby_id, pw_hash)
    values (p_id, extensions.crypt(p_password, extensions.gen_salt('bf')));
  end if;
end;
$$;

revoke all on function public.criar_lobby_seguro(text, text, boolean, text, text, text) from public, anon;
grant execute on function public.criar_lobby_seguro(text, text, boolean, text, text, text) to authenticated;

-- 16. V4.1: Isolamento rigoroso de papéis (Mestre só Dono/Admin, Espectador leitura, salas privadas + Storage)
alter table public.lobbies
  add column if not exists allow_spectator_chat boolean not null default false;

create table if not exists public.lobby_access (
  lobby_id text not null references public.lobbies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  granted_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (lobby_id, user_id)
);

create index if not exists idx_lobby_access_user on public.lobby_access(user_id);

alter table public.lobby_access enable row level security;

drop policy if exists "lobby_access_select_own" on public.lobby_access;
create policy "lobby_access_select_own"
  on public.lobby_access for select
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

create or replace function private.can_access_lobby(p_lobby_id text)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.lobbies l
    where l.id = p_lobby_id
      and (
        l.is_public = true
        or l.owner_user_id = (select auth.uid())
        or private.is_admin()
        or exists (
          select 1 from public.lobby_access a
          where a.lobby_id = l.id
            and a.user_id = (select auth.uid())
        )
      )
  );
$$;

create or replace function private.can_be_mestre(p_lobby_id text)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select private.is_admin()
    or exists (
      select 1 from public.lobbies l
      where l.id = p_lobby_id
        and l.owner_user_id = (select auth.uid())
    );
$$;

revoke all on function private.can_access_lobby(text) from public, anon, authenticated;
grant execute on function private.can_access_lobby(text) to authenticated;

revoke all on function private.can_be_mestre(text) from public, anon, authenticated;
grant execute on function private.can_be_mestre(text) to authenticated;

create or replace function public.verificar_senha_lobby(
  p_lobby_id text,
  p_password text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_public boolean;
  v_owner_uid uuid;
  v_hash text;
  v_ok boolean := false;
begin
  if v_uid is null then
    return false;
  end if;

  select is_public, owner_user_id
    into v_is_public, v_owner_uid
  from public.lobbies
  where id = p_lobby_id;

  if not found then
    return false;
  end if;

  if v_is_public or v_owner_uid = v_uid or private.is_admin() then
    return true;
  end if;

  select pw_hash into v_hash
  from private.lobby_secrets
  where lobby_id = p_lobby_id;

  if v_hash is null then
    v_ok := true;
  else
    v_ok := extensions.crypt(coalesce(p_password, ''), v_hash) = v_hash;
  end if;

  if v_ok then
    insert into public.lobby_access (lobby_id, user_id, granted_at)
    values (p_lobby_id, v_uid, (extract(epoch from now()) * 1000)::bigint)
    on conflict (lobby_id, user_id)
    do update set granted_at = excluded.granted_at;
  end if;

  return v_ok;
end;
$$;

alter policy "members_insert_own" on public.members
  with check (
    (select auth.uid()) = user_id
    and username = (select p.username from public.profiles p where p.id = (select auth.uid()))
    and role in ('mestre', 'jogador', 'espectador')
    and (select private.can_access_lobby(lobby_id))
    and (role <> 'mestre' or (select private.can_be_mestre(lobby_id)))
  );

alter policy "members_update_own" on public.members
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and username = (select p.username from public.profiles p where p.id = (select auth.uid()))
    and role in ('mestre', 'jogador', 'espectador')
    and (select private.can_access_lobby(lobby_id))
    and (role <> 'mestre' or (select private.can_be_mestre(lobby_id)))
  );

alter policy "canvas_select_authenticated" on public.canvas_state
  using ((select private.can_access_lobby(lobby_id)));

alter policy "combat_select_authenticated" on public.combat_state
  using ((select private.can_access_lobby(lobby_id)));

alter policy "lobby_notes_select_auth" on public.lobby_notes
  using ((select private.can_access_lobby(lobby_id)));

alter policy "lobby_scene_select_auth" on public.lobby_scene
  using ((select private.can_access_lobby(lobby_id)));

alter policy "lobby_notes_write_auth" on public.lobby_notes
  using (
    (select private.is_admin())
    or exists (select 1 from public.lobbies l where l.id = lobby_id and l.owner_user_id = (select auth.uid()))
    or exists (
      select 1 from public.members m
      where m.lobby_id = lobby_notes.lobby_id
        and m.user_id = (select auth.uid())
        and m.role in ('mestre', 'jogador')
    )
  )
  with check (
    (select private.is_admin())
    or exists (select 1 from public.lobbies l where l.id = lobby_id and l.owner_user_id = (select auth.uid()))
    or exists (
      select 1 from public.members m
      where m.lobby_id = lobby_notes.lobby_id
        and m.user_id = (select auth.uid())
        and m.role in ('mestre', 'jogador')
    )
  );

alter policy "roll_logs_insert_own" on public.roll_logs
  with check (
    (select auth.uid()) = user_id
    and (select private.can_access_lobby(lobby_id))
    and (
      (select private.can_be_mestre(lobby_id))
      or exists (
        select 1 from public.members m
        where m.lobby_id = roll_logs.lobby_id
          and m.user_id = (select auth.uid())
          and m.role in ('mestre', 'jogador')
      )
    )
  );

alter policy "roll_logs_select_visible" on public.roll_logs
  using (
    (select private.can_access_lobby(lobby_id))
    and (
      not is_secret
      or user_id = (select auth.uid())
      or exists (
        select 1 from public.members m
        where m.lobby_id = roll_logs.lobby_id
          and m.user_id = (select auth.uid())
          and m.role = 'mestre'
      )
    )
  );

alter policy "canvas_images_update_auth" on storage.objects
  using (
    bucket_id = 'canvas_images'
    and (
      owner = (select auth.uid())
      or (select private.is_admin())
      or exists (
        select 1 from public.lobbies l
        where l.id = split_part(name, '/', 1)
          and l.owner_user_id = (select auth.uid())
      )
    )
  )
  with check (
    bucket_id = 'canvas_images'
    and (
      owner = (select auth.uid())
      or (select private.is_admin())
      or exists (
        select 1 from public.lobbies l
        where l.id = split_part(name, '/', 1)
          and l.owner_user_id = (select auth.uid())
      )
    )
  );

alter policy "canvas_images_delete_auth" on storage.objects
  using (
    bucket_id = 'canvas_images'
    and (
      owner = (select auth.uid())
      or (select private.is_admin())
      or exists (
        select 1 from public.lobbies l
        where l.id = split_part(name, '/', 1)
          and l.owner_user_id = (select auth.uid())
      )
    )
  );

-- 17. V4.2: Persistência de chat e sussurros em roll_logs (com RLS para espectador e sussurros por personagem)
alter table public.roll_logs
  add column if not exists entry_kind text not null default 'roll',
  add column if not exists message text not null default '',
  add column if not exists sender_username text not null default '',
  add column if not exists whisper_to text not null default '';

alter policy "roll_logs_insert_own" on public.roll_logs
  with check (
    (select auth.uid()) = user_id
    and entry_kind in ('roll', 'chat', 'whisper')
    and (select private.can_access_lobby(lobby_id))
    and (
      (select private.can_be_mestre(lobby_id))
      or exists (
        select 1 from public.members m
        where m.lobby_id = roll_logs.lobby_id
          and m.user_id = (select auth.uid())
          and m.role in ('mestre', 'jogador')
      )
      or (
        entry_kind = 'chat'
        and not is_secret
        and exists (
          select 1 from public.lobbies l
          where l.id = roll_logs.lobby_id
            and l.allow_spectator_chat = true
        )
        and exists (
          select 1 from public.members m
          where m.lobby_id = roll_logs.lobby_id
            and m.user_id = (select auth.uid())
            and m.role = 'espectador'
        )
      )
    )
  );

alter policy "roll_logs_select_visible" on public.roll_logs
  using (
    (select private.can_access_lobby(lobby_id))
    and (
      (entry_kind <> 'whisper' and not is_secret)
      or user_id = (select auth.uid())
      or exists (
        select 1 from public.members m
        where m.lobby_id = roll_logs.lobby_id
          and m.user_id = (select auth.uid())
          and m.role = 'mestre'
      )
      or (
        entry_kind = 'whisper'
        and (
          lower(ltrim(whisper_to, '@')) = lower((select p.username from public.profiles p where p.id = (select auth.uid())))
          or exists (
            select 1 from public.characters c
            where c.user_id = (select auth.uid())
              and lower(c.name) = lower(ltrim(whisper_to, '@'))
          )
        )
      )
    )
  );

-- 18. V4.3: Controle do Mestre sobre visibilidade da vida de NPCs/monstros (Mapa + Combate)
alter table public.lobbies
  add column if not exists show_npc_hp boolean not null default false;

-- 19. V4.4: Sistema de RPG da ficha (presets por sistema)
alter table public.characters
  add column if not exists system_name text not null default 'Sistema Próprio';

commit;
