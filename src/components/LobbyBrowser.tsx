// src/components/LobbyBrowser.tsx
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import type { ChangeEvent } from "react";
import type { User, Lobby, Character, LobbyRow, MemberRow } from "../types";
import { supabase } from "../lib/supabase";
import CharEditor from "./CharEditor";
import AdminPanel from "./AdminPanel";
import HelpCenter from "./HelpCenter";
import AccountPanel from "./AccountPanel";
import { CONDITIONS, I, bc, calcBarPct, getAttrBonus, getHpBarColor, getResourceMeta } from "../utils/constants";
import { RPG_SYSTEM_NAMES, getSystemPreset } from "../utils/rpgSystems";
import { validateLobbyName, isValidLobbyId, sanitize } from "../utils/security";
import { exportCharacterJson, parseImportedCharacterJson } from "../utils/charTransfer";
import { isSoundEnabled, setSoundEnabled } from "../utils/soundFx";
import { useToast } from "../hooks/useToast";

// ── Tipos & Constantes ────────────────────────────────────────────────────────

interface LobbyActivity {
  total: number;
  mestres: number;
  jogadores: number;
  espectadores: number;
  nomes: string[];
}

type FilterType = "todas" | "ativas" | "publicas" | "privadas";
type SortType = "atividade" | "nome" | "recente";
type HubTab = "lobbies" | "chars" | "help" | "account" | "admin";

const RPG_SYSTEMS = RPG_SYSTEM_NAMES;

const tempoRelativo = (ts: number): string => {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60_000);
  const hrs = Math.floor(diff / 3_600_000);
  const days = Math.floor(diff / 86_400_000);
  if (mins < 1) return "agora mesmo";
  if (mins < 60) return `há ${mins}min`;
  if (hrs < 24) return `há ${hrs}h`;
  return `há ${days}d`;
};

const extractLobbyIdFromInput = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    if (trimmed.includes("lobby=")) {
      const url = new URL(trimmed.startsWith("http") ? trimmed : `https://x.local/?${trimmed.split("?")[1] || trimmed}`);
      const id = url.searchParams.get("lobby");
      if (id) return id.trim();
    }
  } catch {
    const m = trimmed.match(/lobby=([a-z0-9]+)/i);
    if (m) return m[1];
  }
  return trimmed;
};

const VAZIO: LobbyActivity = { total: 0, mestres: 0, jogadores: 0, espectadores: 0, nomes: [] };
const ITEMS_PER_PAGE = 6;

// ── Card individual de Lobby ──────────────────────────────────────────────────

interface LobbyCardProps {
  l: Lobby;
  isOwner: boolean;
  canModerate: boolean;
  activity: LobbyActivity;
  joinPw: string;
  onJoinPwChange: (v: string) => void;
  onJoin: () => void;
  onDelete: () => void;
  onEdit: (id: string, name: string, systemName: string, description: string) => Promise<void>;
  onCopyInvite: (id: string) => void;
}

function LobbyCard({
  l,
  isOwner,
  canModerate,
  activity,
  joinPw,
  onJoinPwChange,
  onJoin,
  onDelete,
  onEdit,
  onCopyInvite,
}: LobbyCardProps) {
  const [delConfirm, setDelConfirm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(l.name);
  const [editSys, setEditSys] = useState(l.systemName || "Sistema Próprio");
  const [editDesc, setEditDesc] = useState(l.description || "");
  const [savingEdit, setSavingEdit] = useState(false);

  const isActive = activity.total > 0;
  const hasMestre = activity.mestres > 0;

  const borderColor = isOwner
    ? "rgba(245,158,11,0.38)"
    : isActive ? "rgba(34,197,94,0.3)" : "#334155";

  const topBarBg = isOwner
    ? "rgba(245,158,11,0.08)"
    : isActive ? "rgba(34,197,94,0.08)" : "rgba(15,23,42,0.45)";

  const topBarBorder = isOwner
    ? "rgba(245,158,11,0.14)"
    : isActive ? "rgba(34,197,94,0.14)" : "#0f172a";

  const statusColor = isActive ? "#22c55e" : "#475569";

  const handleSaveEdit = async () => {
    setSavingEdit(true);
    await onEdit(l.id, editName, editSys, editDesc);
    setSavingEdit(false);
    setEditing(false);
  };

  return (
    <div style={{ background: "#1e293b", border: `1.5px solid ${borderColor}`, borderRadius: "14px", overflow: "hidden", marginBottom: "10px" }}>
      <div style={{ background: topBarBg, borderBottom: `1px solid ${topBarBorder}`, padding: "8px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <div style={{ width: "7px", height: "7px", borderRadius: "50%", background: statusColor, boxShadow: isActive ? `0 0 7px ${statusColor}` : "none", flexShrink: 0 }} />
          <span style={{ fontSize: "10px", fontWeight: "bold", letterSpacing: "0.6px", color: statusColor }}>
            {isActive ? "EM SESSÃO" : "AGUARDANDO"}
          </span>
          {isActive && (
            <span style={{ fontSize: "10px", color: "#64748b", marginLeft: "4px" }}>
              — {activity.nomes.slice(0, 2).join(", ")}
              {activity.nomes.length > 2 ? ` +${activity.nomes.length - 2}` : ""}
            </span>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span style={{ fontSize: "10px", padding: "2px 7px", borderRadius: "10px", fontWeight: "bold", background: "rgba(59,130,246,0.14)", color: "#93c5fd", border: "1px solid rgba(59,130,246,0.28)" }}>
            🎲 {sanitize(l.systemName || "Sistema Próprio")}
          </span>
          <span style={{ fontSize: "10px", padding: "2px 7px", borderRadius: "10px", fontWeight: "bold", background: l.isPublic ? "#14532d" : "#450a0a", color: l.isPublic ? "#4ade80" : "#f87171" }}>
            {l.isPublic ? "🔓 PÚBLICA" : "🔒 PRIVADA"}
          </span>
          <button title="Copiar link de convite" onClick={() => onCopyInvite(l.id)} style={{ background: "transparent", color: "#60a5fa", border: "none", cursor: "pointer", fontSize: "13px", padding: "0 2px", lineHeight: 1 }}>🔗</button>
          {(isOwner || canModerate) && !delConfirm && (
            <>
              <button
                title="Editar informações da mesa"
                onClick={() => {
                  setEditName(l.name);
                  setEditSys(l.systemName || "Sistema Próprio");
                  setEditDesc(l.description || "");
                  setEditing(v => !v);
                }}
                style={{ background: "transparent", color: "#94a3b8", border: "none", cursor: "pointer", fontSize: "12px", padding: "0 2px", lineHeight: 1 }}
              >
                ✏️
              </button>
              <button title="Apagar mesa" onClick={() => { setEditing(false); setDelConfirm(true); }} style={{ background: "transparent", color: "#94a3b8", border: "none", cursor: "pointer", fontSize: "13px", padding: "0 2px", lineHeight: 1 }}>🗑️</button>
            </>
          )}
        </div>
      </div>

      <div style={{ padding: "12px 14px" }}>
        {delConfirm ? (
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ color: "#f87171", flex: 1, fontSize: "13px" }}>Dissipar permanentemente <strong>{sanitize(l.name)}</strong>?</span>
            <button onClick={() => { onDelete(); setDelConfirm(false); }} style={{ background: "#ef4444", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 12px", cursor: "pointer", fontWeight: "bold", fontSize: "12px" }}>Sim</button>
            <button onClick={() => setDelConfirm(false)} style={{ background: "#374151", color: "#e2e8f0", border: "none", borderRadius: "6px", padding: "6px 12px", cursor: "pointer", fontSize: "12px" }}>Não</button>
          </div>
        ) : editing ? (
          <div style={{ display: "grid", gap: "8px" }}>
            <input style={{ ...I, fontSize: "13px", padding: "7px 10px" }} value={editName} onChange={e => setEditName(e.target.value)} maxLength={40} placeholder="Nome da campanha" />
            <select style={{ ...I, fontSize: "12px", padding: "7px 10px" }} value={editSys} onChange={e => setEditSys(e.target.value)}>
              {RPG_SYSTEMS.map(sys => <option key={sys} value={sys}>{sys}</option>)}
            </select>
            <textarea style={{ ...I, fontSize: "12px", padding: "7px 10px", minHeight: "54px", resize: "vertical" }} value={editDesc} onChange={e => setEditDesc(e.target.value)} maxLength={160} placeholder="Descrição curta da campanha..." />
            <div style={{ display: "flex", gap: "6px" }}>
              <button onClick={() => void handleSaveEdit()} disabled={savingEdit} style={{ flex: 1, background: "#22c55e", color: "#111", border: "none", borderRadius: "7px", padding: "7px", fontWeight: "bold", fontSize: "12px", cursor: "pointer" }}>
                {savingEdit ? "Salvando..." : "💾 Salvar"}
              </button>
              <button onClick={() => setEditing(false)} style={{ background: "#334155", color: "#e2e8f0", border: "none", borderRadius: "7px", padding: "7px 12px", fontSize: "12px", cursor: "pointer" }}>
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{ fontWeight: "bold", fontSize: "16px", color: "#f1f5f9", marginBottom: "2px" }}>{sanitize(l.name)}</div>
            <div style={{ fontSize: "11px", color: "#64748b", marginBottom: l.description ? "6px" : "10px" }}>
              {isOwner ? "Sua mesa" : `por @${sanitize(l.ownerId)}`} · {tempoRelativo(l.createdAt)}
            </div>
            {l.description && (
              <div style={{ fontSize: "12px", color: "#94a3b8", lineHeight: 1.45, marginBottom: "10px" }}>
                {sanitize(l.description)}
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: "5px", marginBottom: "12px", flexWrap: "wrap" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "3px 8px", borderRadius: "7px", fontSize: "11px", fontWeight: "bold", background: hasMestre ? "rgba(245,158,11,0.12)" : "rgba(255,255,255,0.03)", color: hasMestre ? "#f59e0b" : "#475569", border: `1px solid ${hasMestre ? "rgba(245,158,11,0.25)" : "#334155"}` }}>👑 {activity.mestres}</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "3px 8px", borderRadius: "7px", fontSize: "11px", fontWeight: "bold", background: activity.jogadores > 0 ? "rgba(59,130,246,0.1)" : "rgba(255,255,255,0.03)", color: activity.jogadores > 0 ? "#60a5fa" : "#475569", border: `1px solid ${activity.jogadores > 0 ? "rgba(59,130,246,0.25)" : "#334155"}` }}>⚔️ {activity.jogadores}</span>
              {activity.espectadores > 0 && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "3px 8px", borderRadius: "7px", fontSize: "11px", fontWeight: "bold", background: "rgba(168,85,247,0.1)", color: "#a855f7", border: "1px solid rgba(168,85,247,0.25)" }}>👁️ {activity.espectadores}</span>
              )}
              {isActive && <span style={{ marginLeft: "auto", fontSize: "11px", color: "#22c55e", fontWeight: "bold" }}>{activity.total} online</span>}
            </div>
            {!l.isPublic && !isOwner && !canModerate && (
              <input type="password" style={{ ...I, padding: "7px 10px", fontSize: "13px", marginBottom: "10px" }} value={joinPw} onChange={e => onJoinPwChange(e.target.value)} onKeyDown={e => e.key === "Enter" && onJoin()} placeholder="Senha de acesso" maxLength={72} />
            )}
            <button onClick={onJoin} style={{ width: "100%", background: isOwner ? "rgba(245,158,11,0.14)" : isActive ? "rgba(59,130,246,0.14)" : "#111827", color: isOwner ? "#f59e0b" : isActive ? "#60a5fa" : "#cbd5e1", border: `1px solid ${isOwner ? "rgba(245,158,11,0.35)" : isActive ? "rgba(59,130,246,0.35)" : "#334155"}`, borderRadius: "8px", padding: "9px", fontWeight: "bold", cursor: "pointer", fontSize: "13px" }}>
              {isOwner ? "Iniciar Sessão (Mestre) →" : canModerate && !l.isPublic ? "Entrar como Admin →" : "Entrar na Mesa →"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Paginação ─────────────────────────────────────────────────────────────────

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  onPrev: () => void;
  onNext: () => void;
  onPage: (p: number) => void;
}

function Pagination({ currentPage, totalPages, totalItems, onPrev, onNext, onPage }: PaginationProps) {
  if (totalPages <= 1) return null;
  const pages: (number | "...")[] = [];
  if (totalPages <= 5) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (currentPage > 3) pages.push("...");
    for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) pages.push(i);
    if (currentPage < totalPages - 2) pages.push("...");
    pages.push(totalPages);
  }
  const btn: React.CSSProperties = { background: "transparent", border: "1px solid #334155", borderRadius: "7px", color: "#94a3b8", cursor: "pointer", fontSize: "12px", padding: "5px 9px", minWidth: "32px", textAlign: "center" as const };
  const btnA: React.CSSProperties = { ...btn, background: "#f59e0b", border: "1px solid #f59e0b", color: "#111", fontWeight: "bold" };
  const btnD: React.CSSProperties = { ...btn, opacity: 0.3, cursor: "not-allowed" };
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "8px" }}>
      <span style={{ fontSize: "11px", color: "#475569" }}>
        {Math.min((currentPage - 1) * ITEMS_PER_PAGE + 1, totalItems)}–{Math.min(currentPage * ITEMS_PER_PAGE, totalItems)} de {totalItems}
      </span>
      <div style={{ display: "flex", gap: "4px" }}>
        <button onClick={onPrev} disabled={currentPage === 1} style={currentPage === 1 ? btnD : btn}>‹</button>
        {pages.map((p, i) =>
          p === "..." ? (
            <span key={`d${i}`} style={{ padding: "5px 4px", fontSize: "12px", color: "#475569" }}>…</span>
          ) : (
            <button key={p} onClick={() => onPage(p as number)} style={p === currentPage ? btnA : btn}>{p}</button>
          ),
        )}
        <button onClick={onNext} disabled={currentPage === totalPages} style={currentPage === totalPages ? btnD : btn}>›</button>
      </div>
    </div>
  );
}

// ── Hub Principal (LobbyBrowser V4) ──────────────────────────────────────────

interface LobbyBrowserProps {
  user: User;
  chars: Character[];
  onLogout: () => void;
  onEnterLobby: (l: Lobby) => void;
  onSaveChar: (c: Character) => Promise<void>;
  onDeleteChar: (id: string) => Promise<void>;
  onUpdateUser: (u: User) => void;
}

export default function LobbyBrowser({
  user,
  chars,
  onLogout,
  onEnterLobby,
  onSaveChar,
  onDeleteChar,
  onUpdateUser,
}: LobbyBrowserProps) {
  const { showToast } = useToast();
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [subTab, setSubTab] = useState<HubTab>("lobbies");
  const [lobbies, setLobbies] = useState<Lobby[]>([]);
  const [activityPerLobby, setActivityPerLobby] = useState<Record<string, LobbyActivity>>({});
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());

  const [showCreation, setShowCreation] = useState(false);
  const [newLobbyName, setNewLobbyName] = useState("");
  const [newLobbySystem, setNewLobbySystem] = useState<string>("Sistema Próprio");
  const [newLobbyDesc, setNewLobbyDesc] = useState("");
  const [newLobbyPw, setNewLobbyPw] = useState("");
  const [isPublic, setIsPublic] = useState(true);

  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<FilterType>("todas");
  const [sortBy, setSortBy] = useState<SortType>("atividade");
  const [currentPage, setCurrentPage] = useState(1);

  const [joinPw, setJoinPw] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const [editChar, setEditChar] = useState<Character | null>(null);
  const [showCE, setShowCE] = useState(false);
  const [delC, setDelC] = useState<string | null>(null);

  const [lastLobbyId] = useState<string>(() => {
    try { return localStorage.getItem("rpg_last_lobby") || ""; } catch { return ""; }
  });

  // ── Fetch Lobbies ─────────────────────────────────────────────────────────

  const loadLobbiesData = useCallback(async () => {
    const { data, error } = await supabase
      .from("lobbies")
      .select("id, name, owner_id, owner_user_id, is_public, created_at, system_name, description, allow_spectator_chat, show_npc_hp")
      .order("created_at", { ascending: false });
    if (error) throw error;
    if (!data) return null;

    const mapped: Lobby[] = (data as LobbyRow[]).map((l) => ({
      id: l.id,
      name: l.name,
      ownerId: l.owner_id,
      ownerUserId: l.owner_user_id,
      isPublic: l.is_public,
      createdAt: l.created_at,
      systemName: l.system_name || "Sistema Próprio",
      description: l.description || "",
      allowSpectatorChat: Boolean(l.allow_spectator_chat),
      showNpcHp: Boolean(l.show_npc_hp),
    }));

    const ids = mapped.map(l => l.id);
    const grouped: Record<string, LobbyActivity> = {};

    if (ids.length > 0) {
      const cutoff = Date.now() - 40_000;
      const { data: memberData } = await supabase
        .from("members")
        .select("lobby_id, username, role, ts")
        .in("lobby_id", ids)
        .gt("ts", cutoff);

      if (memberData) {
        (memberData as MemberRow[]).forEach((m) => {
          if (!grouped[m.lobby_id]) grouped[m.lobby_id] = { total: 0, mestres: 0, jogadores: 0, espectadores: 0, nomes: [] };
          const g = grouped[m.lobby_id];
          g.total++;
          if (m.role === "mestre") g.mestres++;
          else if (m.role === "jogador") g.jogadores++;
          else if (m.role === "espectador") g.espectadores++;
          g.nomes.push(m.username);
        });
      }
    }

    return { mapped, grouped };
  }, []);

  const fetchLobbies = useCallback(async () => {
    try {
      const res = await loadLobbiesData();
      if (!res) return;
      setLobbies(res.mapped);
      setActivityPerLobby(res.grouped);
      setLastRefresh(new Date());
    } catch {
      console.error("Erro ao buscar lobbies.");
    }
  }, [loadLobbiesData]);

  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const res = await loadLobbiesData();
        if (!active || !res) return;
        setLobbies(res.mapped);
        setActivityPerLobby(res.grouped);
        setLastRefresh(new Date());
      } catch {
        console.error("Erro ao buscar lobbies.");
      }
    };
    void sync();
    const iv = setInterval(() => { void sync(); }, 15_000);
    return () => { active = false; clearInterval(iv); };
  }, [loadLobbiesData]);

  // ── Filtro + ordenação ────────────────────────────────────────────────────

  const myLobbies = useMemo(
    () => lobbies.filter(l => l.ownerUserId === user.id),
    [lobbies, user.id],
  );

  const lastVisitedLobby = useMemo(
    () => (lastLobbyId ? lobbies.find(l => l.id === lastLobbyId) ?? null : null),
    [lobbies, lastLobbyId],
  );

  const filteredOtherLobbies = useMemo(() => {
    let result = lobbies.filter(l => l.ownerUserId !== user.id);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        l =>
          l.name.toLowerCase().includes(q) ||
          l.ownerId.toLowerCase().includes(q) ||
          (l.systemName || "").toLowerCase().includes(q) ||
          (l.description || "").toLowerCase().includes(q),
      );
    }
    if (filterType === "ativas") result = result.filter(l => (activityPerLobby[l.id]?.total ?? 0) > 0);
    if (filterType === "publicas") result = result.filter(l => l.isPublic);
    if (filterType === "privadas") result = result.filter(l => !l.isPublic);
    if (sortBy === "atividade") result = [...result].sort((a, b) => (activityPerLobby[b.id]?.total ?? 0) - (activityPerLobby[a.id]?.total ?? 0));
    if (sortBy === "nome") result = [...result].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    if (sortBy === "recente") result = [...result].sort((a, b) => b.createdAt - a.createdAt);
    return result;
  }, [lobbies, user.id, searchQuery, filterType, sortBy, activityPerLobby]);

  const totalPages = Math.ceil(filteredOtherLobbies.length / ITEMS_PER_PAGE);
  const safePage = Math.min(currentPage, Math.max(1, totalPages));
  const paginatedLobbies = filteredOtherLobbies.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);
  const totalAtivos = Object.values(activityPerLobby).reduce((acc, a) => acc + a.total, 0);

  // ── Ações de Lobby ────────────────────────────────────────────────────────

  const handleCreateLobby = async () => {
    setErr("");
    const nameValidation = validateLobbyName(newLobbyName);
    if (!nameValidation.ok) { setErr(nameValidation.message!); return; }
    if (!isPublic && !newLobbyPw.trim()) { setErr("Salas privadas exigem uma senha."); return; }
    if (!isPublic && newLobbyPw.length > 72) { setErr("Senha muito longa."); return; }

    setLoading(true);
    const lobbyId = Math.random().toString(36).slice(2) + Date.now().toString(36);

    try {
      const { error } = await supabase.rpc("criar_lobby_seguro", {
        p_id: lobbyId,
        p_name: sanitize(newLobbyName.trim()),
        p_is_public: isPublic,
        p_password: isPublic ? null : newLobbyPw,
        p_system_name: sanitize(newLobbySystem.trim() || "Sistema Próprio"),
        p_description: sanitize(newLobbyDesc.trim()),
      });
      if (error) throw error;
      setNewLobbyName("");
      setNewLobbyDesc("");
      setNewLobbyPw("");
      setNewLobbySystem("Sistema Próprio");
      setIsPublic(true);
      setShowCreation(false);
      showToast("Nova mesa conjurada!", "success");
      await fetchLobbies();
    } catch {
      setErr("Erro ao conjurar o lobby no servidor.");
    }
    setLoading(false);
  };

  const handleEditLobby = async (id: string, name: string, systemName: string, description: string) => {
    const v = validateLobbyName(name);
    if (!v.ok) { showToast(v.message || "Nome inválido.", "warning"); return; }
    try {
      const { error } = await supabase
        .from("lobbies")
        .update({
          name: sanitize(name.trim()),
          system_name: sanitize(systemName.trim() || "Sistema Próprio"),
          description: sanitize(description.trim()),
        })
        .eq("id", id);
      if (error) throw error;
      showToast("Mesa atualizada!", "success");
      await fetchLobbies();
    } catch {
      showToast("Não foi possível atualizar a mesa.", "error");
    }
  };

  const handleDeleteLobby = async (id: string) => {
    setErr("");
    if (!isValidLobbyId(id)) {
      setErr("ID de lobby inválido.");
      return;
    }
    try {
      const { data: files } = await supabase.storage.from("canvas_images").list(id);
      if (files?.length) {
        await supabase.storage.from("canvas_images").remove(files.map(f => `${id}/${f.name}`));
      }
      // Notifica imediatamente quem estiver dentro da mesa antes de deletá-la
      try {
        const notifyChan = supabase.channel(`mesa_scene_${id}`);
        await new Promise<void>(resolve => {
          const timeout = setTimeout(resolve, 600);
          notifyChan.subscribe((status) => {
            if (status === "SUBSCRIBED") {
              clearTimeout(timeout);
              void notifyChan.send({ type: "broadcast", event: "lobby_deleted", payload: {} }).finally(resolve);
            }
          });
        });
        await supabase.removeChannel(notifyChan);
      } catch { /* ignore notification failure */ }
      const { error } = await supabase.from("lobbies").delete().eq("id", id);
      if (error) throw error;
      showToast("Mesa dissipada.", "info");
      await fetchLobbies();
    } catch {
      setErr("Erro ao tentar dissipar o lobby.");
    }
  };

  const handleJoinLobby = async (lob: Lobby) => {
    setErr("");
    if (!lob.isPublic && lob.ownerUserId !== user.id && !user.isAdmin) {
      const inputPw = joinPw[lob.id] || "";
      if (!inputPw) {
        // Verifica se o usuário já possui acesso validado anteriormente nesta sala privada
        const { data: existingAccess } = await supabase
          .from("lobby_access")
          .select("lobby_id")
          .eq("lobby_id", lob.id)
          .eq("user_id", user.id)
          .maybeSingle();
        if (existingAccess) {
          onEnterLobby(lob);
          return;
        }
        setSearchQuery(lob.name);
        setErr(`Digite a senha para entrar na sala privada "${sanitize(lob.name)}".`);
        return;
      }
      try {
        const { data: ok, error } = await supabase.rpc("verificar_senha_lobby", {
          p_lobby_id: lob.id,
          p_password: inputPw,
        });
        if (error) throw error;
        if (!ok) { setErr(`Senha incorreta para: ${sanitize(lob.name)}`); return; }
      } catch {
        setErr("Erro ao validar a senha no servidor.");
        return;
      }
    }
    onEnterLobby(lob);
  };

  const handleJoinByCode = () => {
    const extracted = extractLobbyIdFromInput(inviteCodeInput);
    if (!extracted) {
      showToast("Cole um código ou link de convite (?lobby=...).", "warning");
      return;
    }
    const found = lobbies.find(l => l.id === extracted);
    if (!found) {
      showToast("Nenhuma mesa encontrada com esse código.", "error");
      return;
    }
    setInviteCodeInput("");
    if (!found.isPublic && found.ownerUserId !== user.id && !user.isAdmin) {
      setSearchQuery(found.name);
      showToast(`Mesa privada "${found.name}" localizada — digite a senha no card abaixo.`, "info");
      return;
    }
    onEnterLobby(found);
  };

  const handleCopyInvite = async (lobbyId: string) => {
    const url = `${window.location.origin}${window.location.pathname}?lobby=${encodeURIComponent(lobbyId)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Link de convite copiado!", "success");
    } catch {
      showToast(`Código da mesa: ${lobbyId}`, "info");
    }
  };

  const handleImportCharFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    try {
      const text = await file.text();
      const imported = parseImportedCharacterJson(text, user.username);
      if (!imported) {
        showToast("Arquivo JSON inválido ou incompatível.", "error");
        return;
      }
      await onSaveChar(imported);
      showToast(`Ficha "${imported.name}" importada com sucesso!`, "success");
    } catch {
      showToast("Erro ao ler o arquivo da ficha.", "error");
    }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    showToast(next ? "🔊 Efeitos sonoros ativados" : "🔇 Efeitos sonoros silenciados", "info");
  };

  // ── Tela de edição de personagem ──────────────────────────────────────────

  if (showCE) return (
    <div style={{ background: "#0f172a", minHeight: "100vh", padding: "20px" }}>
      <button onClick={() => { setShowCE(false); setEditChar(null); }} style={{ background: "transparent", color: "#94a3b8", border: "none", cursor: "pointer", marginBottom: "16px", fontSize: "14px" }}>← Voltar ao Hub</button>
      <CharEditor char={editChar} owner={user.username} onSave={async c => { await onSaveChar(c); setShowCE(false); setEditChar(null); showToast(`Herói "${c.name}" salvo!`, "success"); }} onCancel={() => { setShowCE(false); setEditChar(null); }} />
    </div>
  );

  // ── Render do Hub ─────────────────────────────────────────────────────────

  const NAV_TABS: ReadonlyArray<{ id: HubTab; icon: string; label: string; accent?: string }> = [
    { id: "lobbies", icon: "🏠", label: "Início & Mesas" },
    { id: "chars", icon: "⚔️", label: `Personagens (${chars.length})` },
    { id: "help", icon: "❓", label: "Ajuda & Guia" },
    { id: "account", icon: "⚙️", label: "Conta" },
    ...(user.isAdmin ? [{ id: "admin" as HubTab, icon: "🛠️", label: "Admin / QA", accent: "#c084fc" }] : []),
  ];

  const showOnboarding = chars.length === 0 || myLobbies.length === 0;

  return (
    <div style={{ background: "#0f172a", minHeight: "100vh", color: "#e2e8f0" }}>
      {/* Header Principal */}
      <header style={{ background: "#1e293b", borderBottom: "1px solid #334155" }}>
        <div style={{ maxWidth: "1180px", margin: "0 auto", padding: "12px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }} onClick={() => setSubTab("lobbies")}>
            <span style={{ fontSize: "26px" }}>🎲</span>
            <div>
              <div style={{ fontFamily: "var(--font-display)", fontWeight: "bold", color: "#f59e0b", fontSize: "18px", lineHeight: 1.1 }}>RPG Companion</div>
              <div style={{ fontSize: "11px", color: "#64748b" }}>Mesa Virtual de RPG</div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            {totalAtivos > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: "5px", background: "rgba(34,197,94,0.1)", border: "1px solid rgba(34,197,94,0.25)", borderRadius: "20px", padding: "4px 10px" }}>
                <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#22c55e", boxShadow: "0 0 5px #22c55e" }} />
                <span style={{ fontSize: "11px", color: "#22c55e", fontWeight: "bold" }}>{totalAtivos} online</span>
              </div>
            )}

            <button onClick={toggleSound} title={soundOn ? "Silenciar sons" : "Ativar sons"} style={{ background: "#0f172a", color: soundOn ? "#f59e0b" : "#64748b", border: "1px solid #334155", borderRadius: "8px", padding: "5px 8px", cursor: "pointer", fontSize: "13px" }}>
              {soundOn ? "🔊" : "🔇"}
            </button>

            <button
              onClick={() => setSubTab("account")}
              title="Abrir configurações da conta"
              style={{ display: "flex", alignItems: "center", gap: "7px", background: "#0f172a", border: "1px solid #334155", borderRadius: "20px", padding: "4px 10px 4px 5px", cursor: "pointer", color: "#f8fafc" }}
            >
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt={user.username} style={{ width: "24px", height: "24px", borderRadius: "50%", objectFit: "cover" }} />
              ) : (
                <span style={{ width: "24px", height: "24px", borderRadius: "50%", background: "#1e293b", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "13px" }}>🧙‍♂️</span>
              )}
              <span style={{ fontWeight: "bold", color: "#f59e0b", fontSize: "13px" }}>{sanitize(user.username)}</span>
              {user.isAdmin && (
                <span style={{ fontSize: "9px", fontWeight: "bold", padding: "1px 6px", borderRadius: "10px", background: "rgba(168,85,247,0.22)", color: "#c084fc", border: "1px solid rgba(168,85,247,0.45)" }}>
                  🛡️ ADMIN
                </span>
              )}
            </button>

            <button onClick={onLogout} style={{ background: "transparent", color: "#94a3b8", border: "1px solid #334155", borderRadius: "8px", padding: "6px 12px", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}>Sair</button>
          </div>
        </div>
      </header>

      {/* Barra de Navegação */}
      <nav style={{ background: "#111827", borderBottom: "2px solid #1e293b", overflowX: "auto" }}>
        <div style={{ maxWidth: "1180px", margin: "0 auto", display: "flex", padding: "0 12px" }}>
          {NAV_TABS.map(t => {
            const active = subTab === t.id;
            const color = t.accent || "#f59e0b";
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id)}
                style={{
                  padding: "13px 16px",
                  background: "none",
                  border: "none",
                  borderBottom: active ? `3px solid ${color}` : "3px solid transparent",
                  color: active ? color : "#64748b",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "13px",
                  whiteSpace: "nowrap",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <span>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Conteúdo Principal */}
      <main style={{ maxWidth: "1180px", margin: "0 auto", padding: "20px" }}>
        {err && <div style={{ color: "#f87171", fontSize: "13px", padding: "10px 14px", background: "#1c0a0a", border: "1px solid #ef444455", borderRadius: "8px", marginBottom: "16px" }}>⚠️ {err}</div>}

        {/* ABA 1: INÍCIO & MESAS (HUB) */}
        {subTab === "lobbies" && (
          <div style={{ display: "grid", gap: "18px" }}>
            {/* Banner de Boas-Vindas + Métricas + Código de Convite */}
            <div style={{ background: "linear-gradient(135deg, rgba(30,41,59,0.95), rgba(15,23,42,0.98))", border: "1px solid #334155", borderRadius: "16px", padding: "18px 20px", display: "grid", gap: "14px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", flexWrap: "wrap" }}>
                <div>
                  <h2 style={{ color: "#f59e0b", margin: 0, fontSize: "22px" }}>Bem-vindo à Taverna, {sanitize(user.username)}!</h2>
                  <p style={{ color: "#94a3b8", fontSize: "13px", margin: "4px 0 0" }}>
                    Crie sua campanha, monte seus heróis ou entre direto na mesa dos seus amigos.
                  </p>
                </div>

                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    onClick={() => setShowCreation(true)}
                    style={{ background: "#f59e0b", color: "#111", border: "none", borderRadius: "9px", padding: "9px 14px", fontWeight: "bold", fontSize: "13px", cursor: "pointer", boxShadow: "0 4px 12px rgba(245,158,11,0.28)" }}
                  >
                    ✨ Nova Mesa
                  </button>
                  <button
                    onClick={() => { setEditChar(null); setShowCE(true); }}
                    style={{ background: "#22c55e", color: "#111", border: "none", borderRadius: "9px", padding: "9px 14px", fontWeight: "bold", fontSize: "13px", cursor: "pointer" }}
                  >
                    ⚔️ Novo Herói
                  </button>
                  <button
                    onClick={() => setSubTab("help")}
                    style={{ background: "#0f172a", color: "#cbd5e1", border: "1px solid #334155", borderRadius: "9px", padding: "9px 12px", fontWeight: "bold", fontSize: "13px", cursor: "pointer" }}
                  >
                    ❓ Como Jogar
                  </button>
                </div>
              </div>

              {/* Métricas + Entrar por código */}
              <div className="hub-metrics-bar">
                <div style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: "10px", padding: "10px 12px" }}>
                  <div style={{ fontSize: "18px", fontWeight: "bold", color: "#f59e0b" }}>{myLobbies.length}</div>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>Suas Mesas</div>
                </div>
                <div style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: "10px", padding: "10px 12px" }}>
                  <div style={{ fontSize: "18px", fontWeight: "bold", color: "#60a5fa" }}>{chars.length}</div>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>Seus Heróis</div>
                </div>
                <div style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: "10px", padding: "10px 12px" }}>
                  <div style={{ fontSize: "18px", fontWeight: "bold", color: "#22c55e" }}>{totalAtivos}</div>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>Online Agora</div>
                </div>

                <div className="hub-join-code" style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: "10px", padding: "8px 10px", display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontSize: "14px" }}>🔑</span>
                  <input
                    value={inviteCodeInput}
                    onChange={e => setInviteCodeInput(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && handleJoinByCode()}
                    placeholder="Entrar por código ou link de convite (?lobby=...)"
                    style={{ flex: 1, background: "transparent", border: "none", color: "#e2e8f0", fontSize: "13px", padding: "4px" }}
                  />
                  <button onClick={handleJoinByCode} style={{ background: "#1e3a5f", color: "#60a5fa", border: "1px solid #1e40af", borderRadius: "7px", padding: "6px 12px", fontWeight: "bold", fontSize: "12px", cursor: "pointer", whiteSpace: "nowrap" }}>
                    Entrar →
                  </button>
                </div>
              </div>
            </div>

            {/* Banner: Continuar Última Mesa */}
            {lastVisitedLobby && (
              <div style={{ background: "rgba(59,130,246,0.1)", border: "1px solid rgba(59,130,246,0.35)", borderRadius: "12px", padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span style={{ fontSize: "20px" }}>⚡</span>
                  <div>
                    <div style={{ fontSize: "11px", color: "#60a5fa", fontWeight: "bold", letterSpacing: "0.5px" }}>CONTINUAR ÚLTIMA MESA</div>
                    <div style={{ fontSize: "14px", fontWeight: "bold", color: "#f8fafc" }}>
                      {sanitize(lastVisitedLobby.name)} <span style={{ fontWeight: "normal", color: "#94a3b8", fontSize: "12px" }}>· {sanitize(lastVisitedLobby.systemName || "Sistema Próprio")}</span>
                    </div>
                  </div>
                </div>
                <button onClick={() => void handleJoinLobby(lastVisitedLobby)} style={{ background: "#3b82f6", color: "#fff", border: "none", borderRadius: "8px", padding: "8px 14px", fontWeight: "bold", fontSize: "12px", cursor: "pointer" }}>
                  Voltar para a Mesa →
                </button>
              </div>
            )}

            {/* Grid em 2 Colunas no Desktop */}
            <div className="hub-two-col">
              {/* COLUNA ESQUERDA: Criação + Mesas */}
              <div style={{ display: "grid", gap: "16px" }}>
                {/* Checklist de Primeiros Passos para contas novas */}
                {showOnboarding && (
                  <div style={{ background: "#1e293b", border: "1px solid rgba(245,158,11,0.3)", borderRadius: "14px", padding: "14px 16px", display: "grid", gap: "10px" }}>
                    <div style={{ fontSize: "12px", fontWeight: "bold", color: "#f59e0b", letterSpacing: "0.6px" }}>🧭 PRIMEIROS PASSOS</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "8px" }}>
                      <button
                        onClick={() => { setEditChar(null); setShowCE(true); }}
                        style={{ textAlign: "left", background: "#0f172a", border: `1px solid ${chars.length > 0 ? "#22c55e55" : "#334155"}`, borderRadius: "10px", padding: "10px", cursor: "pointer", color: "#e2e8f0" }}
                      >
                        <div style={{ fontSize: "12px", fontWeight: "bold", color: chars.length > 0 ? "#4ade80" : "#f8fafc" }}>
                          {chars.length > 0 ? "✅" : "1."} Forjar seu herói
                        </div>
                        <div style={{ fontSize: "11px", color: "#64748b", marginTop: "3px" }}>Monte ficha, habilidades e inventário</div>
                      </button>

                      <button
                        onClick={() => setShowCreation(true)}
                        style={{ textAlign: "left", background: "#0f172a", border: `1px solid ${myLobbies.length > 0 ? "#22c55e55" : "#334155"}`, borderRadius: "10px", padding: "10px", cursor: "pointer", color: "#e2e8f0" }}
                      >
                        <div style={{ fontSize: "12px", fontWeight: "bold", color: myLobbies.length > 0 ? "#4ade80" : "#f8fafc" }}>
                          {myLobbies.length > 0 ? "✅" : "2."} Criar ou entrar numa mesa
                        </div>
                        <div style={{ fontSize: "11px", color: "#64748b", marginTop: "3px" }}>Abra uma campanha ou cole um convite</div>
                      </button>

                      <button
                        onClick={() => setSubTab("help")}
                        style={{ textAlign: "left", background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px", cursor: "pointer", color: "#e2e8f0" }}
                      >
                        <div style={{ fontSize: "12px", fontWeight: "bold", color: "#60a5fa" }}>3. Ver comandos & mapa</div>
                        <div style={{ fontSize: "11px", color: "#64748b", marginTop: "3px" }}>Atalhos, /r, /w, névoa e iniciativa</div>
                      </button>
                    </div>
                  </div>
                )}

                {/* Formulário de Criação de Mesa */}
                <div style={{ background: "#1e293b", borderRadius: "14px", overflow: "hidden", border: "1px solid #334155" }}>
                  <button onClick={() => setShowCreation(v => !v)} style={{ width: "100%", background: "none", border: "none", cursor: "pointer", padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", color: "#f59e0b" }}>
                    <span style={{ fontWeight: "bold", fontFamily: "var(--font-display)", fontSize: "15px" }}>✨ Conjurar Nova Mesa</span>
                    <span style={{ fontSize: "12px", color: "#94a3b8" }}>{showCreation ? "▲ fechar" : "▼ abrir"}</span>
                  </button>
                  {showCreation && (
                    <div style={{ padding: "0 16px 16px", display: "grid", gap: "10px", borderTop: "1px solid #334155" }}>
                      <div style={{ height: "6px" }} />
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "8px" }}>
                        <input style={I} value={newLobbyName} onChange={e => setNewLobbyName(e.target.value)} placeholder="Nome do Lobby / Campanha" maxLength={40} />
                        <select style={I} value={newLobbySystem} onChange={e => setNewLobbySystem(e.target.value)}>
                          {RPG_SYSTEMS.map(sys => <option key={sys} value={sys}>{sys}</option>)}
                        </select>
                      </div>
                      <textarea
                        style={{ ...I, minHeight: "56px", resize: "vertical", fontSize: "13px" }}
                        value={newLobbyDesc}
                        onChange={e => setNewLobbyDesc(e.target.value)}
                        placeholder="Descrição curta da campanha (opcional, ex: Mesa toda sexta às 20h, nível inicial 3...)"
                        maxLength={160}
                      />
                      <div style={{ display: "flex", gap: "10px" }}>
                        <button onClick={() => setIsPublic(true)} style={{ flex: 1, padding: "8px", borderRadius: "7px", border: "none", background: isPublic ? "#f59e0b" : "#111827", color: isPublic ? "#111" : "#64748b", fontWeight: "bold", cursor: "pointer" }}>🔓 Pública</button>
                        <button onClick={() => setIsPublic(false)} style={{ flex: 1, padding: "8px", borderRadius: "7px", border: "none", background: !isPublic ? "#ef4444" : "#111827", color: !isPublic ? "#fff" : "#64748b", fontWeight: "bold", cursor: "pointer" }}>🔒 Privada</button>
                      </div>
                      {!isPublic && <input type="password" style={I} value={newLobbyPw} onChange={e => setNewLobbyPw(e.target.value)} placeholder="Defina a senha de entrada" maxLength={72} />}
                      <button onClick={() => void handleCreateLobby()} disabled={loading} style={{ background: "#3b82f6", color: "white", border: "none", borderRadius: "8px", padding: "10px", fontWeight: "bold", cursor: loading ? "wait" : "pointer", fontSize: "14px" }}>
                        {loading ? "Criando..." : "Abrir Mesa de Jogo"}
                      </button>
                    </div>
                  )}
                </div>

                {/* Suas Mesas */}
                {myLobbies.length > 0 && (
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
                      <span style={{ fontSize: "11px", color: "#f59e0b", fontWeight: "bold", letterSpacing: "0.8px" }}>SUAS MESAS</span>
                      <div style={{ flex: 1, height: "1px", background: "rgba(245,158,11,0.2)" }} />
                      <span style={{ fontSize: "10px", color: "#64748b" }}>{myLobbies.length}</span>
                    </div>
                    {myLobbies.map(l => (
                      <LobbyCard
                        key={l.id}
                        l={l}
                        isOwner
                        canModerate={user.isAdmin}
                        activity={activityPerLobby[l.id] ?? VAZIO}
                        joinPw={joinPw[l.id] || ""}
                        onJoinPwChange={v => setJoinPw(p => ({ ...p, [l.id]: v }))}
                        onJoin={() => void handleJoinLobby(l)}
                        onDelete={() => void handleDeleteLobby(l.id)}
                        onEdit={handleEditLobby}
                        onCopyInvite={id => void handleCopyInvite(id)}
                      />
                    ))}
                  </div>
                )}

                {/* Mesas Online */}
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
                    <span style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "bold", letterSpacing: "0.8px" }}>MESAS ONLINE</span>
                    <span style={{ fontSize: "10px", color: "#64748b" }}>{filteredOtherLobbies.length}</span>
                    <div style={{ flex: 1, height: "1px", background: "#1e293b" }} />
                    {lastRefresh && (
                      <button onClick={() => void fetchLobbies()} title="Atualizar lista" style={{ background: "transparent", border: "none", cursor: "pointer", fontSize: "11px", color: "#64748b", display: "flex", alignItems: "center", gap: "4px", padding: 0 }}>
                        ↺ {lastRefresh.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                      </button>
                    )}
                  </div>

                  <div style={{ position: "relative", marginBottom: "10px" }}>
                    <span style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)", fontSize: "14px", pointerEvents: "none", color: "#475569" }}>🔍</span>
                    <input type="text" value={searchQuery} onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1); }} placeholder="Buscar por nome, sistema, descrição ou criador..." style={{ ...I, paddingLeft: "34px", paddingRight: searchQuery ? "34px" : "10px" }} />
                    {searchQuery && (
                      <button onClick={() => { setSearchQuery(""); setCurrentPage(1); }} style={{ position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", background: "transparent", border: "none", cursor: "pointer", color: "#94a3b8", fontSize: "14px", padding: 0, lineHeight: 1 }}>✕</button>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: "6px", marginBottom: "14px", flexWrap: "wrap", alignItems: "center" }}>
                    {(["todas", "ativas", "publicas", "privadas"] as FilterType[]).map(f => {
                      const labels: Record<FilterType, string> = { todas: "Todas", ativas: "🟢 Ativas", publicas: "🔓 Públicas", privadas: "🔒 Privadas" };
                      const isOn = filterType === f;
                      return (
                        <button key={f} onClick={() => { setFilterType(f); setCurrentPage(1); }} style={{ padding: "4px 10px", borderRadius: "20px", border: `1px solid ${isOn ? "#f59e0b" : "#334155"}`, background: isOn ? "rgba(245,158,11,0.12)" : "transparent", color: isOn ? "#f59e0b" : "#94a3b8", fontSize: "11px", fontWeight: isOn ? "bold" : "normal", cursor: "pointer", whiteSpace: "nowrap" as const }}>{labels[f]}</button>
                      );
                    })}
                    <div style={{ flex: 1 }} />
                    <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                      <span style={{ fontSize: "10px", color: "#64748b", whiteSpace: "nowrap" as const }}>ordenar:</span>
                      <select value={sortBy} onChange={e => { setSortBy(e.target.value as SortType); setCurrentPage(1); }} style={{ background: "#111827", border: "1px solid #334155", borderRadius: "6px", color: "#cbd5e1", fontSize: "11px", padding: "4px 6px", cursor: "pointer" }}>
                        <option value="atividade">Atividade</option>
                        <option value="nome">Nome A–Z</option>
                        <option value="recente">Mais recente</option>
                      </select>
                    </div>
                  </div>

                  {paginatedLobbies.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "32px 20px", color: "#64748b", background: "#111827", borderRadius: "12px", border: "1px dashed #334155" }}>
                      <div style={{ fontSize: "30px", marginBottom: "8px" }}>{searchQuery || filterType !== "todas" ? "🔎" : "🌑"}</div>
                      <div style={{ fontWeight: "bold", color: "#94a3b8", marginBottom: "4px" }}>{searchQuery || filterType !== "todas" ? "Nenhum resultado" : "Nenhuma mesa de outros jogadores"}</div>
                      <div style={{ fontSize: "12px" }}>{searchQuery ? `Nada encontrado para "${sanitize(searchQuery)}".` : filterType !== "todas" ? "Tente outro filtro." : "Crie uma mesa acima ou peça o link de convite de um amigo."}</div>
                      {(searchQuery || filterType !== "todas") && (
                        <button onClick={() => { setSearchQuery(""); setFilterType("todas"); }} style={{ marginTop: "10px", background: "transparent", border: "1px solid #334155", borderRadius: "6px", color: "#94a3b8", padding: "5px 12px", cursor: "pointer", fontSize: "12px" }}>Limpar filtros</button>
                      )}
                    </div>
                  ) : (
                    <>
                      {paginatedLobbies.map(l => (
                        <LobbyCard
                          key={l.id}
                          l={l}
                          isOwner={false}
                          canModerate={user.isAdmin}
                          activity={activityPerLobby[l.id] ?? VAZIO}
                          joinPw={joinPw[l.id] || ""}
                          onJoinPwChange={v => setJoinPw(p => ({ ...p, [l.id]: v }))}
                          onJoin={() => void handleJoinLobby(l)}
                          onDelete={() => void handleDeleteLobby(l.id)}
                          onEdit={handleEditLobby}
                          onCopyInvite={id => void handleCopyInvite(id)}
                        />
                      ))}
                      <Pagination currentPage={safePage} totalPages={totalPages} totalItems={filteredOtherLobbies.length} onPrev={() => setCurrentPage(p => Math.max(1, p - 1))} onNext={() => setCurrentPage(p => Math.min(totalPages, p + 1))} onPage={setCurrentPage} />
                    </>
                  )}
                </div>
              </div>

              {/* COLUNA DIREITA: Seus Heróis + Dica Rápida */}
              <aside style={{ display: "grid", gap: "14px" }}>
                <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "14px", display: "grid", gap: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: "13px", fontWeight: "bold", color: "#f59e0b" }}>⚔️ Seus Heróis ({chars.length})</span>
                    <button onClick={() => { setEditChar(null); setShowCE(true); }} style={{ background: "#22c55e", color: "#111", border: "none", borderRadius: "6px", padding: "4px 9px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}>
                      + Novo
                    </button>
                  </div>

                  {chars.length === 0 ? (
                    <div style={{ background: "#0f172a", borderRadius: "10px", padding: "16px 12px", textAlign: "center", fontSize: "12px", color: "#64748b" }}>
                      Você ainda não forjou nenhum herói.
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: "8px" }}>
                      {chars.slice(0, 4).map(c => (
                        <div key={c.id} style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: "10px", padding: "8px 10px", display: "flex", alignItems: "center", gap: "9px" }}>
                          {c.avatarUrl ? (
                            <img src={c.avatarUrl} alt={c.name} style={{ width: "36px", height: "36px", borderRadius: "8px", objectFit: "cover", flexShrink: 0 }} />
                          ) : (
                            <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#1e293b", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "16px", flexShrink: 0 }}>⚔️</div>
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: "13px", fontWeight: "bold", color: "#f8fafc", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {sanitize(c.name)} <span style={{ color: "#f59e0b", fontSize: "11px" }}>Nv.{c.nivel}</span>
                            </div>
                            <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                              ❤️ {c.hp}/{c.hpMax}{c.classe ? ` · ${sanitize(c.classe)}` : ""}
                            </div>
                          </div>
                          <button title="Editar ficha" onClick={() => { setEditChar(c); setShowCE(true); }} style={{ background: "#1e293b", color: "#cbd5e1", border: "1px solid #334155", borderRadius: "6px", padding: "4px 7px", fontSize: "11px", cursor: "pointer" }}>✏️</button>
                        </div>
                      ))}
                    </div>
                  )}

                  <button onClick={() => setSubTab("chars")} style={{ background: "#0f172a", color: "#60a5fa", border: "1px solid #1e40af", borderRadius: "8px", padding: "7px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>
                    Abrir Armaria Completa →
                  </button>
                </div>

                {/* Card de Dicas & Comandos Rápidos */}
                <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "14px", display: "grid", gap: "8px" }}>
                  <div style={{ fontSize: "13px", fontWeight: "bold", color: "#f59e0b" }}>💡 Cola Rápida</div>
                  <div style={{ fontSize: "12px", color: "#94a3b8", lineHeight: 1.55, display: "grid", gap: "4px" }}>
                    <div>• <code style={{ color: "#60a5fa" }}>/r 2d6+3</code> rola dados no chat</div>
                    <div>• <code style={{ color: "#c084fc" }}>/w mestre ...</code> envia sussurro</div>
                    <div>• <code style={{ color: "#fbbf24" }}>Ctrl+D</code> clona tokens no mapa</div>
                    <div>• <code style={{ color: "#fbbf24" }}>Ctrl+V</code> cola imagem direto no mapa</div>
                  </div>
                  <button onClick={() => setSubTab("help")} style={{ marginTop: "2px", background: "rgba(245,158,11,0.12)", color: "#f59e0b", border: "1px solid rgba(245,158,11,0.35)", borderRadius: "8px", padding: "7px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>
                    ❓ Abrir Central de Ajuda →
                  </button>
                </div>
              </aside>
            </div>
          </div>
        )}

        {/* ABA 2: ARMARIA DE HERÓIS */}
        {subTab === "chars" && (
          <div style={{ maxWidth: "760px", margin: "0 auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", gap: "8px", flexWrap: "wrap" }}>
              <h3 style={{ color: "#f59e0b", margin: 0, fontSize: "20px" }}>⚔️ Armaria de Heróis</h3>
              <div style={{ display: "flex", gap: "6px" }}>
                <button onClick={() => importInputRef.current?.click()} style={{ background: "#1e3a5f", color: "#60a5fa", border: "1px solid #1e40af", borderRadius: "7px", padding: "8px 12px", fontWeight: "bold", cursor: "pointer", fontSize: "12px" }}>📥 Importar JSON</button>
                <input ref={importInputRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={e => void handleImportCharFile(e)} />
                <button onClick={() => { setEditChar(null); setShowCE(true); }} style={{ background: "#22c55e", color: "#111", border: "none", borderRadius: "7px", padding: "8px 14px", fontWeight: "bold", cursor: "pointer", fontSize: "13px" }}>➕ Criar Personagem</button>
              </div>
            </div>
            {chars.length === 0 && (
              <div style={{ fontStyle: "italic", color: "#64748b", textAlign: "center", padding: "48px 20px", background: "#1e293b", borderRadius: "14px", border: "1px dashed #334155" }}>
                Nenhum herói forjado ainda. Clique em <strong>➕ Criar Personagem</strong> ou importe um arquivo JSON.
              </div>
            )}
            {chars.map(c => {
              const preset = getSystemPreset(c.systemName);
              return (
              <div key={c.id} style={{ background: "#1e293b", border: "1.5px solid #334155", borderRadius: "12px", padding: "14px", marginBottom: "10px", display: "flex", gap: "12px" }}>
                {delC === c.id ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", width: "100%" }}>
                    <span style={{ color: "#f87171", flex: 1, fontSize: "14px" }}>Banir permanentemente <strong>{sanitize(c.name)}</strong>?</span>
                    <button onClick={async () => { await onDeleteChar(c.id); setDelC(null); }} style={{ background: "#ef4444", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 12px", cursor: "pointer", fontWeight: "bold", fontSize: "12px" }}>Sim</button>
                    <button onClick={() => setDelC(null)} style={{ background: "#374151", color: "#e2e8f0", border: "none", borderRadius: "6px", padding: "6px 12px", cursor: "pointer", fontSize: "12px" }}>Não</button>
                  </div>
                ) : (
                  <>
                    {c.avatarUrl && (
                      <img src={c.avatarUrl} alt={c.name} style={{ width: "52px", height: "52px", borderRadius: "10px", objectFit: "cover", border: "1px solid #475569", flexShrink: 0 }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}>
                        <span style={{ fontWeight: "bold", fontSize: "15px" }}>{sanitize(c.name)}</span>
                        <span style={{ background: "#0f172a", borderRadius: "10px", padding: "1px 8px", fontSize: "11px", color: "#f59e0b" }}>Nv.{c.nivel}</span>
                        {c.systemName && c.systemName !== "Sistema Próprio" && (
                          <span style={{ background: `${preset.accentColor}20`, border: `1px solid ${preset.accentColor}44`, borderRadius: "10px", padding: "1px 7px", fontSize: "10px", color: preset.accentColor, fontWeight: "bold" }}>
                            🎲 {preset.shortBadge}
                          </span>
                        )}
                        {c.classe && <span style={{ fontSize: "12px", color: "#94a3b8" }}>{sanitize(c.classe)}</span>}
                        {preset.hasDefense && typeof c.bonuses.ca === "number" && (
                          <span style={{ fontSize: "11px", color: "#93c5fd", fontWeight: "bold" }}>🛡️ {preset.defenseLabel} {c.bonuses.ca}</span>
                        )}
                        {preset.hasSpeed && c.bonuses.speed && (
                          <span style={{ fontSize: "11px", color: "#6ee7b7", fontWeight: "bold" }}>🏃 {c.bonuses.speed}</span>
                        )}
                        {(c.gold ?? 0) > 0 && <span style={{ fontSize: "11px", color: "#fbbf24" }}>🪙 {c.gold}</span>}
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "6px" }}>
                        <div>
                          <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "2px" }}>❤️ {c.hp}/{c.hpMax}</div>
                          <div style={{ background: "#0f172a", borderRadius: "4px", height: "5px" }}>
                            <div style={{ background: getHpBarColor(c.hp, c.hpMax), width: `${calcBarPct(c.hp, c.hpMax)}%`, height: "100%", borderRadius: "4px" }} />
                          </div>
                        </div>
                        {c.vigorMax > 0 && (() => {
                          const resMeta = getResourceMeta(c.bonuses);
                          return (
                            <div>
                              <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "2px" }}>{resMeta.icon} {c.vigor}/{c.vigorMax}</div>
                              <div style={{ background: "#0f172a", borderRadius: "4px", height: "5px" }}>
                                <div style={{ background: resMeta.color, width: `${calcBarPct(c.vigor, c.vigorMax)}%`, height: "100%", borderRadius: "4px" }} />
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                      {(c.conditions?.length ?? 0) > 0 && (
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginBottom: "5px" }}>
                          {CONDITIONS.filter(cond => c.conditions?.includes(cond.id)).map(cond => (
                            <span key={cond.id} style={{ fontSize: "10px", padding: "1px 6px", borderRadius: "10px", background: `${cond.color}22`, color: cond.color, border: `1px solid ${cond.color}55` }}>
                              {cond.icon} {cond.label}
                            </span>
                          ))}
                        </div>
                      )}
                      <div style={{ display: "flex", gap: "3px", flexWrap: "wrap" }}>
                        {preset.attrs.map(a => { const bv = getAttrBonus(c.bonuses, a.key); return <span key={a.key} style={{ background: "#0f172a", borderRadius: "4px", padding: "2px 5px", fontSize: "10px", color: bc(bv) }}>{a.short}: {preset.quickRollDie === 100 ? bv : `${bv >= 0 ? "+" : ""}${bv}`}</span>; })}
                      </div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: "38px", flexShrink: 0 }}>
                      <button title="Editar" onClick={() => { setEditChar(c); setShowCE(true); }} style={{ background: "#111827", color: "#94a3b8", border: "1px solid #374151", borderRadius: "6px", padding: "5px", cursor: "pointer", fontSize: "12px" }}>✏️</button>
                      <button title="Exportar JSON" onClick={() => { exportCharacterJson(c); showToast(`Ficha de ${c.name} exportada!`, "success"); }} style={{ background: "#111827", color: "#60a5fa", border: "1px solid #1e40af", borderRadius: "6px", padding: "5px", cursor: "pointer", fontSize: "12px" }}>📤</button>
                      <button title="Excluir" onClick={() => setDelC(c.id)} style={{ background: "#1c0a0a", color: "#ef4444", border: "1px solid #ef4444", borderRadius: "6px", padding: "5px", cursor: "pointer", fontSize: "12px" }}>🗑️</button>
                    </div>
                  </>
                )}
              </div>
              );
            })}
          </div>
        )}

        {/* ABA 3: CENTRAL DE AJUDA & GUIA */}
        {subTab === "help" && <HelpCenter />}

        {/* ABA 4: MINHA CONTA */}
        {subTab === "account" && (
          <AccountPanel
            user={user}
            charsCount={chars.length}
            myLobbiesCount={myLobbies.length}
            onUpdateUser={onUpdateUser}
            onLogout={onLogout}
          />
        )}

        {/* ABA 5: ADMIN / QA */}
        {subTab === "admin" && user.isAdmin && (
          <div style={{ maxWidth: "760px", margin: "0 auto" }}>
            <AdminPanel
              user={user}
              lobbies={lobbies}
              totalOnline={totalAtivos}
              onEnterLobby={onEnterLobby}
              onDeleteLobby={handleDeleteLobby}
              onRefreshLobbies={fetchLobbies}
            />
          </div>
        )}
      </main>
    </div>
  );
}
