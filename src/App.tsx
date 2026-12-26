// src/App.tsx
import { supabase } from "./lib/supabase";
import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import type { User, Lobby, Character, Member, CharacterRow, Bonuses, LobbyRow } from "./types";
import LoginScreen from "./components/LoginScreen";
import { useToast } from "./hooks/useToast";

const LobbyBrowser = lazy(() => import("./components/LobbyBrowser"));
const RoleSelect = lazy(() => import("./components/RoleSelect"));
const GameScreen = lazy(() => import("./components/GameScreen"));
const CharEditor = lazy(() => import("./components/CharEditor"));

const DEFAULT_BONUSES: Bonuses = {
  for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0, sob: 0, sor: 0, fe: 0, resourceName: "Vigor",
};

const LoadingFallback = () => (
  <div style={{ minHeight: "100vh", background: "#0f172a", display: "flex", alignItems: "center", justifyContent: "center", color: "#f59e0b", fontSize: "40px" }}>🎲</div>
);

export default function App() {
  const { showToast } = useToast();
  const [screen, setScreen] = useState<"loading" | "login" | "lobbies" | "role" | "game">("loading");
  const [user, setUser] = useState<User | null>(null);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const [chars, setChars] = useState<Character[]>([]);
  const [creatingChar, setCreatingChar] = useState(false);

  const loadChars = useCallback(async (userId: string) => {
    try {
      const { data: loaded, error } = await supabase
        .from("characters")
        .select("*")
        .eq("user_id", userId)
        .order("name", { ascending: true });

      if (error) throw error;
      if (loaded) {
        const adaptados: Character[] = (loaded as CharacterRow[]).map((c) => ({
          id: c.id,
          owner: c.owner,
          name: c.name,
          systemName: c.system_name || "Sistema Próprio",
          classe: c.classe ?? "",
          raca: c.raca ?? "",
          nivel: c.nivel ?? 1,
          hp: c.hp ?? 10,
          hpMax: c.hp_max ?? 10,
          vigor: c.vigor ?? 0,
          vigorMax: c.vigor_max ?? 0,
          bonuses: { ...DEFAULT_BONUSES, ...(c.bonuses || {}) },
          skills: c.skills ?? [],
          notes: c.notes ?? "",
          avatarUrl: c.avatar_url ?? "",
          inventory: c.inventory ?? [],
          gold: c.gold ?? 0,
          conditions: c.conditions ?? [],
        }));
        setChars(adaptados);
      } else {
        setChars([]);
      }
    } catch (e) {
      console.error("Erro ao buscar personagens:", e);
      setChars([]);
    }
  }, []);

  // ── Restauração de sessão via Supabase Auth ───────────────────────────────

  useEffect(() => {
    let active = true;

    const restoreSession = async () => {
      try {
        // Remove resquício do formato de sessão legado, se existir
        await window.storage.delete("rpg_sess").catch(() => undefined);

        const { data: authData, error: authErr } = await supabase.auth.getUser();
        if (!active) return;

        if (authErr || !authData.user) {
          setScreen("login");
          return;
        }

        const authUser = authData.user;
        const { data: profile } = await supabase
          .from("profiles")
          .select("username, is_admin, avatar_url")
          .eq("id", authUser.id)
          .maybeSingle();

        if (!active) return;

        const fallbackUsername = (authUser.email || "").split("@")[0] || "aventureiro";
        const username = profile?.username || fallbackUsername;
        if (!profile) {
          await supabase.from("profiles").upsert({ id: authUser.id, username });
        }

        setUser({
          id: authUser.id,
          username,
          isAdmin: Boolean(profile?.is_admin),
          avatarUrl: (profile?.avatar_url as string | undefined) || "",
        });
        await loadChars(authUser.id);
        if (!active) return;

        // Verifica link de convite direto (?lobby=<id>)
        const inviteLobbyId = new URLSearchParams(window.location.search).get("lobby");
        if (inviteLobbyId) {
          window.history.replaceState({}, "", window.location.pathname);
          const { data: invData } = await supabase
            .from("lobbies")
            .select("id, name, owner_id, owner_user_id, is_public, created_at, system_name, description, allow_spectator_chat, show_npc_hp")
            .eq("id", inviteLobbyId)
            .maybeSingle();
          if (active && invData) {
            const row = invData as LobbyRow;
            if (row.is_public || row.owner_user_id === authUser.id || Boolean(profile?.is_admin)) {
              setLobby({
                id: row.id,
                name: row.name,
                ownerId: row.owner_id,
                ownerUserId: row.owner_user_id,
                isPublic: row.is_public,
                createdAt: row.created_at,
                systemName: row.system_name || "Sistema Próprio",
                description: row.description || "",
                allowSpectatorChat: Boolean(row.allow_spectator_chat),
                showNpcHp: Boolean(row.show_npc_hp),
              });
              setScreen("role");
              return;
            }
            showToast(`Mesa privada "${row.name}" — informe a senha para entrar.`, "info");
          }
        }

        // Tenta restaurar a sala em que o usuário estava antes do F5
        try {
          const cr = await window.storage.get("rpg_cur");
          if (cr) {
            const cs = JSON.parse(cr.value) as Member;
            if (cs.lobbyId && cs.username === username) {
              const { data: lobData } = await supabase
                .from("lobbies")
                .select("id, name, owner_id, owner_user_id, is_public, created_at, system_name, description, allow_spectator_chat, show_npc_hp")
                .eq("id", cs.lobbyId)
                .maybeSingle();

              if (active && lobData) {
                const row = lobData as LobbyRow;
                const isAdminFlag = Boolean(profile?.is_admin);
                const canBeMaster = row.owner_user_id === authUser.id || isAdminFlag;

                let hasPrivateAccess = row.is_public || canBeMaster;
                if (!hasPrivateAccess) {
                  const { data: accessRow } = await supabase
                    .from("lobby_access")
                    .select("lobby_id")
                    .eq("lobby_id", row.id)
                    .eq("user_id", authUser.id)
                    .maybeSingle();
                  hasPrivateAccess = Boolean(accessRow);
                }

                if (hasPrivateAccess) {
                  const restoredLobby: Lobby = {
                    id: row.id,
                    name: row.name,
                    ownerId: row.owner_id,
                    ownerUserId: row.owner_user_id,
                    isPublic: row.is_public,
                    createdAt: row.created_at,
                    systemName: row.system_name || "Sistema Próprio",
                    description: row.description || "",
                    allowSpectatorChat: Boolean(row.allow_spectator_chat),
                    showNpcHp: Boolean(row.show_npc_hp),
                  };
                  setLobby(restoredLobby);
                  // Impede restauração forjada como Mestre para quem não é dono nem admin
                  if (cs.role === "mestre" && !canBeMaster) {
                    await window.storage.delete("rpg_cur");
                    setScreen("role");
                    return;
                  }
                  setMember(cs);
                  setScreen("game");
                  return;
                }
                await window.storage.delete("rpg_cur");
              }
            }
          }
        } catch (err) {
          console.warn("Não foi possível restaurar a sala anterior:", err);
        }

        setScreen("lobbies");
      } catch (e) {
        console.error("Erro na restauração de sessão:", e);
        if (active) setScreen("login");
      }
    };

    void restoreSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setUser(null);
        setLobby(null);
        setMember(null);
        setChars([]);
        setScreen("login");
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadChars, showToast]);

  // ── CRUD de Personagens via RLS ───────────────────────────────────────────

  const saveChar = useCallback(async (c: Character) => {
    if (!user) return;
    const ch = { ...c, owner: user.username };
    setChars(p => (p.find(x => x.id === ch.id) ? p.map(x => (x.id === ch.id ? ch : x)) : [...p, ch]));

    try {
      const { error } = await supabase.from("characters").upsert({
        id: ch.id,
        user_id: user.id,
        owner: user.username,
        name: ch.name,
        system_name: ch.systemName || "Sistema Próprio",
        classe: ch.classe,
        raca: ch.raca,
        nivel: ch.nivel,
        hp: ch.hp,
        hp_max: ch.hpMax,
        vigor: ch.vigor,
        vigor_max: ch.vigorMax,
        bonuses: ch.bonuses,
        skills: ch.skills,
        notes: ch.notes,
        avatar_url: ch.avatarUrl ?? "",
        inventory: ch.inventory ?? [],
        gold: ch.gold ?? 0,
        conditions: ch.conditions ?? [],
      });
      if (error) throw error;
    } catch (e) {
      console.error("Erro ao salvar personagem:", e);
      await loadChars(user.id);
      showToast("A conexão falhou. Suas últimas alterações no personagem não foram salvas.", "error");
    }
  }, [user, loadChars, showToast]);

  const deleteChar = useCallback(async (id: string) => {
    if (!user) return;
    setChars(p => p.filter(c => c.id !== id));
    try {
      const { error } = await supabase
        .from("characters")
        .delete()
        .eq("id", id)
        .eq("user_id", user.id);
      if (error) throw error;
    } catch (e) {
      console.error("Erro ao deletar personagem:", e);
      await loadChars(user.id);
      showToast("Erro de conexão. O personagem não pôde ser apagado do servidor.", "error");
    }
  }, [user, loadChars, showToast]);

  const logout = useCallback(async () => {
    if (member && lobby && user) {
      try {
        await supabase.from("members").delete().eq("lobby_id", lobby.id).eq("user_id", user.id);
        await window.storage.delete(`rpg_lob:${lobby.id}`);
        await window.storage.delete("rpg_cur");
      } catch (err) {
        console.warn("Erro ao limpar cache da sala:", err);
      }
    }
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn("Erro ao encerrar sessão:", err);
    }
    setUser(null);
    setLobby(null);
    setMember(null);
    setChars([]);
    setScreen("login");
  }, [member, lobby, user]);

  // ── Screens ───────────────────────────────────────────────────────────────

  if (screen === "loading") return <LoadingFallback />;

  if (creatingChar) return (
    <Suspense fallback={<LoadingFallback />}>
      <div style={{ background: "#0f172a", minHeight: "100vh", padding: "20px", fontFamily: "'Segoe UI',sans-serif" }}>
        <button onClick={() => setCreatingChar(false)} style={{ background: "transparent", color: "#64748b", border: "none", cursor: "pointer", marginBottom: "16px", fontSize: "14px" }}>← Voltar</button>
        <CharEditor char={null} owner={user?.username || ""} defaultSystemName={lobby?.systemName} onSave={async c => { await saveChar(c); setCreatingChar(false); }} onCancel={() => setCreatingChar(false)} />
      </div>
    </Suspense>
  );

  if (screen === "login") return (
    <LoginScreen onLogin={async u => {
      setUser(u);
      await loadChars(u.id);
      const inviteLobbyId = new URLSearchParams(window.location.search).get("lobby");
      if (inviteLobbyId) {
        window.history.replaceState({}, "", window.location.pathname);
        const { data: invData } = await supabase
          .from("lobbies")
          .select("id, name, owner_id, owner_user_id, is_public, created_at, system_name, description, allow_spectator_chat, show_npc_hp")
          .eq("id", inviteLobbyId)
          .maybeSingle();
        if (invData) {
          const row = invData as LobbyRow;
          if (row.is_public || row.owner_user_id === u.id || u.isAdmin) {
            setLobby({
              id: row.id,
              name: row.name,
              ownerId: row.owner_id,
              ownerUserId: row.owner_user_id,
              isPublic: row.is_public,
              createdAt: row.created_at,
              systemName: row.system_name || "Sistema Próprio",
              description: row.description || "",
              allowSpectatorChat: Boolean(row.allow_spectator_chat),
              showNpcHp: Boolean(row.show_npc_hp),
            });
            setScreen("role");
            return;
          }
          showToast(`Mesa privada "${row.name}" — informe a senha para entrar.`, "info");
        }
      }
      setScreen("lobbies");
    }} />
  );

  if (screen === "lobbies" && user) return (
    <Suspense fallback={<LoadingFallback />}>
      <LobbyBrowser
        user={user}
        chars={chars}
        onEnterLobby={l => {
          try { localStorage.setItem("rpg_last_lobby", l.id); } catch { /* ignore */ }
          setLobby(l);
          setScreen("role");
        }}
        onLogout={logout}
        onSaveChar={saveChar}
        onDeleteChar={deleteChar}
        onUpdateUser={setUser}
      />
    </Suspense>
  );

  if (screen === "role" && user && lobby) return (
    <Suspense fallback={<LoadingFallback />}>
      <RoleSelect user={user} lobby={lobby} chars={chars} onJoin={m => { setMember(m); setScreen("game"); }} onCreateChar={() => setCreatingChar(true)} onBack={() => setScreen("lobbies")} />
    </Suspense>
  );

  if (screen === "game" && user && lobby && member) return (
    <Suspense fallback={<LoadingFallback />}>
      <GameScreen
        user={user} lobby={lobby} member={member} chars={chars}
        onLeave={async () => {
          try {
            await supabase.from("members").delete().eq("lobby_id", lobby.id).eq("user_id", user.id);
            await window.storage.delete(`rpg_lob:${lobby.id}`);
            await window.storage.delete("rpg_cur");
          } catch (err) {
            console.warn("Erro ao sair da sala:", err);
          }
          setMember(null);
          setScreen("lobbies");
        }}
        onSaveChar={saveChar} onDeleteChar={deleteChar} onUpdateMember={setMember}
      />
    </Suspense>
  );

  return null;
}
