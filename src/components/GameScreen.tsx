// src/components/GameScreen.tsx
import { useState, useEffect, useRef, useCallback, memo } from "react";
import type { User, Lobby, Character, Member, CanvasTool, MemberRow, Role } from "../types";
import { useCanvas } from "../hooks/useCanvas";
import { useRollChannel } from "../hooks/useRollChannel";
import { supabase } from "../lib/supabase";
import CharEditor from "./CharEditor";
import DiceRoller from "./DiceRoller";
import CharacterList from "./CharacterList";
import SessionPanel from "./SessionPanel";
import GlobalRollLog from "./GlobalRollLog";
import { PAL } from "../utils/constants";
import { loadAdminFlags } from "../utils/adminFlags";

/* ── Admin Telemetry & QA Overlay (apenas isAdmin) ──────────────────────────── */
interface AdminCanvasOverlayProps {
  showTelemetry: boolean;
  showSimulator: boolean;
  zoom: number;
  strokesCount: number;
  tokensCount: number;
  pingsCount: number;
  membersCount: number;
  onSimulateRoll: (kind: "normal" | "crit" | "secret") => void;
  onSimulatePing: () => void;
}

const AdminCanvasOverlay = memo(function AdminCanvasOverlay({
  showTelemetry,
  showSimulator,
  zoom,
  strokesCount,
  tokensCount,
  pingsCount,
  membersCount,
  onSimulateRoll,
  onSimulatePing,
}: AdminCanvasOverlayProps) {
  const [fps, setFps] = useState(60);
  const [qaOpen, setQaOpen] = useState(false);

  useEffect(() => {
    if (!showTelemetry) return;
    let raf = 0;
    let frames = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frames++;
      if (now - last >= 1000) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [showTelemetry]);

  if (!showTelemetry && !showSimulator) return null;

  return (
    <>
      {showTelemetry && (
        <div style={{ position: "absolute", top: "10px", right: "10px", zIndex: 25, background: "rgba(15,23,42,0.88)", border: "1px solid rgba(168,85,247,0.45)", borderRadius: "10px", padding: "6px 10px", fontSize: "11px", color: "#cbd5e1", fontFamily: "monospace", display: "flex", gap: "8px", flexWrap: "wrap", pointerEvents: "none" }}>
          <span style={{ color: "#c084fc", fontWeight: "bold" }}>🛡️ QA</span>
          <span>{fps} FPS</span>
          <span>{Math.round(zoom * 100)}%</span>
          <span>✏️ {strokesCount}</span>
          <span>🖼️ {tokensCount}</span>
          <span>📍 {pingsCount}</span>
          <span>👥 {membersCount}</span>
        </div>
      )}

      {showSimulator && (
        <div style={{ position: "absolute", top: "10px", left: "10px", zIndex: 25, display: "flex", flexDirection: "column", gap: "6px" }}>
          <button
            onClick={() => setQaOpen(v => !v)}
            style={{ background: "rgba(88,28,135,0.88)", color: "#e9d5ff", border: "1px solid #a855f7", borderRadius: "8px", padding: "5px 10px", fontSize: "11px", fontWeight: "bold", cursor: "pointer", width: "fit-content" }}
          >
            🛠️ QA {qaOpen ? "▲" : "▼"}
          </button>
          {qaOpen && (
            <div style={{ background: "rgba(15,23,42,0.95)", border: "1px solid rgba(168,85,247,0.45)", borderRadius: "10px", padding: "8px", display: "grid", gap: "6px", width: "175px", boxShadow: "0 8px 20px rgba(0,0,0,0.5)" }}>
              <button onClick={() => onSimulateRoll("normal")} style={{ background: "#1e293b", color: "#e2e8f0", border: "1px solid #334155", borderRadius: "6px", padding: "6px 8px", fontSize: "11px", cursor: "pointer", textAlign: "left" }}>🎲 Simular Rolagem</button>
              <button onClick={() => onSimulateRoll("crit")} style={{ background: "#1e293b", color: "#fde047", border: "1px solid #334155", borderRadius: "6px", padding: "6px 8px", fontSize: "11px", cursor: "pointer", textAlign: "left" }}>⭐ Simular Crítico (20)</button>
              <button onClick={() => onSimulateRoll("secret")} style={{ background: "#1e293b", color: "#c084fc", border: "1px solid #334155", borderRadius: "6px", padding: "6px 8px", fontSize: "11px", cursor: "pointer", textAlign: "left" }}>🕵️ Simular Secreta</button>
              <button onClick={onSimulatePing} style={{ background: "#1e293b", color: "#60a5fa", border: "1px solid #334155", borderRadius: "6px", padding: "6px 8px", fontSize: "11px", cursor: "pointer", textAlign: "left" }}>📍 Simular Ping</button>
            </div>
          )}
        </div>
      )}
    </>
  );
});

/* ── Canvas Toolbar ──────────────────────────────────────────────────────────── */
interface CanvasToolbarProps {
  cv: ReturnType<typeof useCanvas>;
  isMestre: boolean;
  onTriggerFileUpload: () => void;
}

const CanvasToolbar = memo(function CanvasToolbar({ cv, isMestre, onTriggerFileUpload }: CanvasToolbarProps) {
  const [showSizePop, setShowSizePop] = useState(false);
  const sizePopRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (sizePopRef.current && !sizePopRef.current.contains(e.target as Node)) {
        setShowSizePop(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const tools: ReadonlyArray<{ id: CanvasTool; icon: string; label: string }> = isMestre
    ? [
        { id: "pan", icon: "✋", label: "Arrastar" },
        { id: "select", icon: "🖱️", label: "Selecionar" },
        { id: "pen", icon: "✏️", label: "Caneta" },
        { id: "eraser", icon: "⬜", label: "Borracha" },
      ]
    : [
        { id: "pan", icon: "✋", label: "Arrastar Mapa" },
        { id: "ping", icon: "📍", label: "Sinalizar (Ping)" },
      ];

  const hasSelection = cv.selImg.length > 0;
  const zoomPct = Math.round(cv.zoom * 100);

  return (
    <>
      <div style={{ position: "absolute", bottom: "14px", left: "50%", transform: "translateX(-50%)", background: "#1e293b", border: "1px solid #334155", borderRadius: "16px", padding: "6px 8px", display: "flex", alignItems: "center", gap: "4px", zIndex: 20, boxShadow: "0 4px 24px rgba(0,0,0,.55)", maxWidth: "calc(100vw - 24px)", overflowX: "auto" }}>
        {tools.map(t => (
          <button
            key={t.id}
            title={t.label}
            onClick={() => { cv.setTool(t.id); if (t.id !== "select") cv.setSelImg([]); setShowSizePop(false); }}
            style={{ width: "40px", height: "40px", borderRadius: "11px", border: "none", background: cv.tool === t.id ? "#f59e0b" : "transparent", color: cv.tool === t.id ? "#111" : "#94a3b8", cursor: "pointer", fontSize: "17px", display: "flex", alignItems: "center", justifyContent: "center", transition: "all .15s", flexShrink: 0 }}
          >
            {t.icon}
          </button>
        ))}

        <div style={{ width: "1px", height: "26px", background: "#334155", margin: "0 2px", flexShrink: 0 }} />

        <button
          title="Resetar câmera e zoom (100%)"
          onClick={cv.resetCamera}
          style={{ height: "34px", padding: "0 8px", borderRadius: "9px", border: "1px solid #334155", background: "#0f172a", color: "#94a3b8", cursor: "pointer", fontSize: "11px", fontWeight: "bold", flexShrink: 0 }}
        >
          {zoomPct}%
        </button>

        {isMestre && (
          <div style={{ width: "1px", height: "26px", background: "#334155", margin: "0 2px", flexShrink: 0 }} />
        )}

        {isMestre && (
          <div title="Cor do Traço" onClick={() => setShowSizePop(false)} style={{ width: "40px", height: "40px", borderRadius: "11px", border: "none", background: "transparent", color: "#94a3b8", cursor: "pointer", position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <span style={{ fontSize: "17px", pointerEvents: "none" }}>🎨</span>
            <div style={{ width: "16px", height: "4px", background: cv.color, borderRadius: "2px", marginTop: "2px", pointerEvents: "none" }} />
            <input type="color" value={cv.color} onChange={e => { cv.setColor(e.target.value); cv.setTool("pen"); }} style={{ position: "absolute", opacity: 0, width: "100%", height: "100%", cursor: "pointer", top: 0, left: 0 }} />
          </div>
        )}

        {isMestre && (cv.tool === "pen" || cv.tool === "eraser") && (
          <div ref={sizePopRef} style={{ position: "relative" }}>
            <button title="Tamanho do Traço" onClick={() => setShowSizePop(v => !v)} style={{ width: "40px", height: "40px", borderRadius: "11px", border: "none", background: showSizePop ? "#374151" : "transparent", color: "#94a3b8", cursor: "pointer", fontSize: "17px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>📏</button>
            {showSizePop && (
              <div style={{ position: "absolute", bottom: "calc(100% + 8px)", left: "50%", transform: "translateX(-50%)", background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "10px", display: "flex", alignItems: "center", gap: "8px", zIndex: 30, boxShadow: "0 4px 20px rgba(0,0,0,.6)", minWidth: "150px" }}>
                <span style={{ fontSize: "10px", color: "#64748b", fontWeight: "bold", whiteSpace: "nowrap" }}>TAM</span>
                <input type="range" min="2" max="30" value={cv.brush} onChange={e => cv.setBrush(+e.target.value)} style={{ flex: 1, cursor: "pointer" }} />
                <span style={{ fontSize: "11px", color: "#94a3b8", minWidth: "18px", textAlign: "center" }}>{cv.brush}</span>
              </div>
            )}
          </div>
        )}

        {isMestre && (cv.tool === "pen" || cv.tool === "eraser") && <div style={{ width: "1px", height: "26px", background: "#334155", margin: "0 2px", flexShrink: 0 }} />}

        {isMestre && (
          <>
            <button
              title="Desfazer último traço (Ctrl+Z)"
              onClick={cv.undoLastStroke}
              disabled={!cv.canUndo}
              style={{ width: "40px", height: "40px", borderRadius: "11px", border: "none", background: "transparent", color: cv.canUndo ? "#94a3b8" : "#334155", cursor: cv.canUndo ? "pointer" : "not-allowed", fontSize: "17px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
            >
              ↩️
            </button>
            <button title="Alternar Grade Tática" onClick={() => cv.setShowGrid(!cv.showGrid)} style={{ width: "40px", height: "40px", borderRadius: "11px", border: "none", background: cv.showGrid ? "#3b82f6" : "transparent", color: cv.showGrid ? "#ffffff" : "#94a3b8", cursor: "pointer", fontSize: "17px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>▦</button>
            <button title="Inserir Imagem/Token" onClick={onTriggerFileUpload} style={{ width: "40px", height: "40px", borderRadius: "11px", border: "none", background: "transparent", color: "#94a3b8", cursor: "pointer", fontSize: "17px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🖼️</button>
            <button title="Limpar Canvas" onClick={cv.clearCv} style={{ width: "40px", height: "40px", borderRadius: "11px", border: "none", background: "transparent", color: "#ef4444", cursor: "pointer", fontSize: "17px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🗑️</button>
          </>
        )}
      </div>

      {isMestre && hasSelection && (
        <div style={{ position: "absolute", bottom: "74px", left: "50%", transform: "translateX(-50%)", background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "6px 10px", display: "flex", alignItems: "center", gap: "6px", zIndex: 25, boxShadow: "0 4px 20px rgba(0,0,0,.55)", whiteSpace: "nowrap" }}>
          <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "bold", paddingRight: "4px", borderRight: "1px solid #334155", marginRight: "4px" }}>{cv.selImg.length} SEL</span>
          <button onClick={() => cv.setImages(prev => prev.map(img => cv.selImg.includes(img.id) ? { ...img, layer: "token" } : img))} style={{ padding: "5px 10px", borderRadius: "8px", border: "1px solid #60a5fa22", background: "#1e3a5f", color: "#60a5fa", cursor: "pointer", fontSize: "12px", fontWeight: "bold", fontFamily: "inherit" }}>⬆️ Frente</button>
          <button onClick={() => cv.setImages(prev => prev.map(img => cv.selImg.includes(img.id) ? { ...img, layer: "map" } : img))} style={{ padding: "5px 10px", borderRadius: "8px", border: "1px solid #f59e0b22", background: "#422006", color: "#f59e0b", cursor: "pointer", fontSize: "12px", fontWeight: "bold", fontFamily: "inherit" }}>⬇️ Fundo</button>
          <button onClick={() => void cv.deleteSelectedImages()} style={{ padding: "5px 10px", borderRadius: "8px", border: "1px solid #ef444422", background: "#1c0a0a", color: "#ef4444", cursor: "pointer", fontSize: "12px", fontWeight: "bold", fontFamily: "inherit" }}>🗑️ Excluir</button>
        </div>
      )}
    </>
  );
});

/* ── GameScreen ──────────────────────────────────────────────────────────────── */
interface GameScreenProps {
  user: User;
  lobby: Lobby;
  member: Member;
  chars: Character[];
  onLeave: () => void;
  onSaveChar: (c: Character) => Promise<void> | void;
  onDeleteChar: (id: string) => Promise<void> | void;
  onUpdateMember: (m: Member) => void;
}

export default function GameScreen({ user, lobby, member, chars, onLeave, onSaveChar, onDeleteChar, onUpdateMember }: GameScreenProps) {
  const isMestre = member.role === "mestre";
  const isEsp = member.role === "espectador";
  const activeChar = member.charId ? chars.find(c => c.id === member.charId) : null;

  const TABS = isMestre
    ? [["dados", "🎲"], ["mestre", "🗺️"], ["sessao", "👥"]]
    : isEsp
      ? [["tela", "🗺️"], ["sessao", "👥"]]
      : [["dados", "🎲"], ["personagens", "⚔️"], ["tela", "🗺️"], ["sessao", "👥"]];
  const TLABELS: Record<string, string> = { dados: "Dados", personagens: "Chars", mestre: "Mestre", sessao: "Sessão", tela: "Tela" };

  const [tab, setTab] = useState(TABS[0][0]);
  const [members, setMembers] = useState<Member[]>([]);
  const [editChar, setEditChar] = useState<Character | null>(null);
  const [showCE, setShowCE] = useState(false);
  const [adminFlags] = useState(() => loadAdminFlags());

  // Refs de DOM mantidos no componente para evitar retorno de refs em objeto do hook
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef<HTMLCanvasElement | null>(null);
  const fgRef = useRef<HTMLCanvasElement | null>(null);
  const contRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const cv = useCanvas(lobby.id, isMestre, tab, { bgRef, drawRef, fgRef, contRef });
  const { setColor } = cv;
  const rollChannel = useRollChannel(lobby.id, isMestre);

  const cvColorRef = useRef(cv.color);
  useEffect(() => { cvColorRef.current = cv.color; }, [cv.color]);

  const corDefinida = useRef(false);

  // Heartbeat de presença e escolha de cor única para pings
  useEffect(() => {
    const pingOnline = async () => {
      try {
        let corParaEnviar = cvColorRef.current;
        if (!corDefinida.current && !isMestre) {
          const { data } = await supabase.from("members").select("color, ts, username").eq("lobby_id", lobby.id);
          if (data) {
            const rows = data as Array<{ color?: string | null; ts: number; username: string }>;
            const ativos = rows.filter(m => m.username !== user.username && Date.now() - m.ts < 40000);
            const coresOcupadas = ativos.map(m => m.color).filter((c): c is string => Boolean(c));
            const coresLivres = PAL.filter(c => !coresOcupadas.includes(c));
            corParaEnviar = coresLivres.length > 0
              ? coresLivres[Math.floor(Math.random() * coresLivres.length)]
              : PAL[Math.floor(Math.random() * PAL.length)];
          }
          setColor(corParaEnviar);
          corDefinida.current = true;
        }
        await supabase.from("members").upsert({
          lobby_id: lobby.id,
          user_id: user.id,
          username: user.username,
          role: member.role,
          char_id: member.charId || null,
          ts: Date.now(),
          color: isMestre ? cvColorRef.current : corParaEnviar,
        });
      } catch (err) {
        console.warn("Falha no heartbeat de presença:", err);
      }
    };
    void pingOnline();
    const iv = setInterval(() => { void pingOnline(); }, 20000);
    return () => clearInterval(iv);
  }, [lobby.id, member, user.id, user.username, isMestre, setColor]);

  // Assinatura de participantes ativos na sala
  useEffect(() => {
    let active = true;
    const syncMembers = async () => {
      try {
        const { data } = await supabase.from("members").select("*").eq("lobby_id", lobby.id);
        if (!active || !data) return;
        const activeMembers: Member[] = (data as MemberRow[])
          .filter(m => Date.now() - m.ts < 40000)
          .map(m => ({
            lobbyId: m.lobby_id,
            username: m.username,
            role: (m.role === "mestre" || m.role === "jogador" || m.role === "espectador" ? m.role : "espectador") as Role,
            charId: m.char_id ?? null,
            ts: m.ts,
            color: m.color || "#ef4444",
          }));
        setMembers(activeMembers);
      } catch (err) {
        console.warn("Falha ao carregar membros da sala:", err);
      }
    };

    void syncMembers();
    const canal = supabase.channel(`lobby_members:${lobby.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "members", filter: `lobby_id=eq.${lobby.id}` }, () => { void syncMembers(); })
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(canal);
    };
  }, [lobby.id]);

  const handleSwitchRoleInsideGame = useCallback(async (newRole: Role, chosenCharId: string | null) => {
    try {
      const timestamp = Date.now();
      const updatedMemberData = {
        lobby_id: lobby.id,
        user_id: user.id,
        username: user.username,
        role: newRole,
        char_id: newRole === "jogador" ? chosenCharId : null,
        ts: timestamp,
        color: cvColorRef.current,
      };
      const { error } = await supabase.from("members").upsert(updatedMemberData);
      if (error) throw error;
      const localMemberObj: Member = {
        lobbyId: lobby.id,
        username: user.username,
        role: newRole,
        charId: newRole === "jogador" ? chosenCharId : null,
        ts: timestamp,
        color: cvColorRef.current,
      };
      await window.storage.set("rpg_cur", JSON.stringify(localMemberObj));
      onUpdateMember(localMemberObj);
      const allowed = newRole === "mestre" ? ["dados", "mestre", "sessao"] : newRole === "espectador" ? ["tela", "sessao"] : ["dados", "personagens", "tela", "sessao"];
      if (!allowed.includes(tab)) setTab(allowed[0]);
    } catch {
      alert("⚠️ Erro ao transmutar papel no servidor.");
    }
  }, [lobby.id, user.id, user.username, onUpdateMember, tab]);

  const saveChar = useCallback(async (c: Character) => {
    await onSaveChar(c);
    setShowCE(false);
    setEditChar(null);
  }, [onSaveChar]);

  const handleEditChar = useCallback((c: Character) => {
    setEditChar(c);
    setShowCE(true);
  }, []);

  const triggerFileUpload = useCallback(() => {
    fileRef.current?.click();
  }, []);

  const handleSimulateRoll = useCallback((kind: "normal" | "crit" | "secret") => {
    const val = kind === "crit" ? 20 : Math.floor(Math.random() * 20) + 1;
    rollChannel.sendRoll({
      id: Date.now() + Math.floor(Math.random() * 1000),
      charName: kind === "secret" ? "Mestre (QA)" : "Bot QA",
      dice: "1d20",
      res: [val],
      attr: kind === "crit" ? "FOR" : "",
      total: kind === "crit" ? 24 : val + 2,
      bpd: kind === "crit" ? 4 : 2,
      fb: 0,
      isCrit: val === 20,
      isCritFail: val === 1,
      isSecret: kind === "secret",
    });
  }, [rollChannel]);

  const isCanvas = tab === "mestre" || tab === "tela";
  const isAnotherMasterActive = members.some(m => m.role === "mestre" && m.username !== user.username);

  if (showCE) return (
    <div style={{ background: "#0f172a", minHeight: "100vh", padding: "20px" }}>
      <button onClick={() => { setShowCE(false); setEditChar(null); }} style={{ background: "transparent", color: "#64748b", border: "none", cursor: "pointer", marginBottom: "16px", fontSize: "14px" }}>← Voltar</button>
      <CharEditor char={editChar} owner={user.username} onSave={saveChar} onCancel={() => { setShowCE(false); setEditChar(null); }} />
    </div>
  );

  return (
    <div style={{ background: "#0f172a", minHeight: "100vh", color: "#e2e8f0", fontFamily: "'Segoe UI',sans-serif", display: "flex", flexDirection: "column" }}>
      <div style={{ background: "#1e293b", borderBottom: "2px solid #f59e0b", padding: "8px 14px", display: "flex", alignItems: "center", gap: "10px" }}>
        <span style={{ fontSize: "20px" }}>🎲</span>
        <span style={{ color: "#f59e0b", fontSize: "16px", fontWeight: "bold", fontFamily: "Georgia", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "130px" }}>{lobby.name}</span>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "8px" }}>
          {user.isAdmin && (
            <span style={{ background: "rgba(168,85,247,0.2)", border: "1px solid rgba(168,85,247,0.45)", borderRadius: "20px", padding: "2px 7px", fontSize: "10px", color: "#c084fc", fontWeight: "bold" }}>🛡️ ADMIN</span>
          )}
          {isMestre
            ? <span style={{ background: "#422006", border: "1px solid #f59e0b", borderRadius: "20px", padding: "2px 8px", fontSize: "11px", color: "#f59e0b", fontWeight: "bold" }}>👑 Mestre</span>
            : isEsp
              ? <span style={{ background: "#0f172a", border: "1px solid #64748b", borderRadius: "20px", padding: "2px 8px", fontSize: "11px", color: "#94a3b8" }}>👁️ Espectador</span>
              : <span style={{ background: "#0f172a", border: "1px solid #3b82f6", borderRadius: "20px", padding: "2px 8px", fontSize: "11px", color: "#60a5fa" }}>⚔️ {activeChar?.name || user.username}</span>
          }
          <button onClick={onLeave} style={{ background: "transparent", color: "#64748b", border: "none", cursor: "pointer", fontSize: "12px" }}>Sair</button>
        </div>
      </div>

      <div style={{ display: "flex", background: "#1e293b", borderBottom: "1px solid #0f172a" }}>
        {TABS.map(([id, ico]) => (
          <button key={id} onClick={() => setTab(id)} style={{ flex: 1, padding: "9px 2px", background: "none", border: "none", borderBottom: tab === id ? "3px solid #f59e0b" : "3px solid transparent", color: tab === id ? "#f59e0b" : "#64748b", cursor: "pointer", fontSize: "11px", transition: "all .2s" }}>
            <div style={{ fontSize: "16px" }}>{ico}</div>
            <div style={{ fontWeight: tab === id ? "bold" : "normal" }}>{TLABELS[id]}</div>
          </button>
        ))}
      </div>

      <div style={{ flex: 1, overflowY: isCanvas ? "hidden" : "auto", padding: isCanvas ? "0" : "14px", display: isCanvas ? "flex" : "block", flexDirection: "column" }}>
        {tab === "dados" && (
          <DiceRoller
            activeChar={activeChar}
            lobbyId={lobby.id}
            isMestre={isMestre}
            username={user.username}
            onSendRoll={rollChannel.sendRoll}
          />
        )}
        {tab === "personagens" && (
          <CharacterList chars={chars} member={member} user={user} isMestre={isMestre} onDeleteChar={onDeleteChar} onEditChar={handleEditChar} />
        )}
        {isCanvas && (
          <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 110px)", position: "relative" }}>
            {user.isAdmin && (
              <AdminCanvasOverlay
                showTelemetry={adminFlags.canvasTelemetry}
                showSimulator={adminFlags.qaSimulator}
                zoom={cv.zoom}
                strokesCount={cv.linhas.length}
                tokensCount={cv.images.length}
                pingsCount={cv.pingsCount}
                membersCount={members.length}
                onSimulateRoll={handleSimulateRoll}
                onSimulatePing={cv.simulatePing}
              />
            )}
            <CanvasToolbar cv={cv} isMestre={isMestre} onTriggerFileUpload={triggerFileUpload} />
            <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={cv.loadImg} />
            <div
              ref={contRef}
              style={{ flex: 1, overflow: "hidden", background: "#0b0f19", position: "relative", touchAction: "none", cursor: cv.tool === "pan" ? "grab" : cv.tool === "select" ? "default" : "crosshair" }}
              onMouseDown={cv.onDown}
              onMouseMove={cv.onMove}
              onMouseUp={cv.onUp}
              onMouseLeave={cv.onUp}
              onTouchStart={cv.onDown}
              onTouchMove={cv.onMove}
              onTouchEnd={cv.onUp}
            >
              <canvas ref={bgRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
              <canvas ref={drawRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
              <canvas ref={fgRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
            </div>
          </div>
        )}
        {tab === "sessao" && (
          <SessionPanel lobby={lobby} member={member} user={user} chars={chars} members={members} isAnotherMasterActive={isAnotherMasterActive} onSwitchRole={handleSwitchRoleInsideGame} onLeave={onLeave} />
        )}
      </div>

      <GlobalRollLog
        rolls={rollChannel.rolls}
        hasNew={rollChannel.hasNew}
        onClear={rollChannel.clearRolls}
        onMarkRead={rollChannel.markRead}
        visible={isCanvas}
      />
    </div>
  );
}
