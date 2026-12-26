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
import CombatTracker from "./CombatTracker";
import PartyPanel from "./PartyPanel";
import { ConfirmModal } from "./ToastContext";
import { useToast } from "../hooks/useToast";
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
  onRequestClear: () => void;
}

const CanvasToolbar = memo(function CanvasToolbar({
  cv,
  isMestre,
  onTriggerFileUpload,
  onRequestClear,
}: CanvasToolbarProps) {
  const [openPop, setOpenPop] = useState<"size" | "fog" | "token" | null>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setOpenPop(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const tools: ReadonlyArray<{ id: CanvasTool; icon: string; label: string }> = isMestre
    ? [
        { id: "pan", icon: "✋", label: "Arrastar Mapa" },
        { id: "select", icon: "🖱️", label: "Selecionar / Mover" },
        { id: "pen", icon: "✏️", label: "Caneta" },
        { id: "eraser", icon: "⬜", label: "Borracha" },
        { id: "ruler", icon: "📐", label: "Régua de Medição" },
      ]
    : [
        { id: "pan", icon: "✋", label: "Arrastar Mapa" },
        { id: "ping", icon: "📍", label: "Sinalizar (Ping)" },
        { id: "ruler", icon: "📐", label: "Régua de Medição" },
      ];

  const hasSelection = cv.selImg.length > 0;
  const singleToken = cv.selImg.length === 1 ? cv.images.find(i => i.id === cv.selImg[0]) : null;
  const zoomPct = Math.round(cv.zoom * 100);
  const isFogTool = cv.tool === "fog_reveal" || cv.tool === "fog_hide";

  return (
    <div ref={popRef}>
      {/* Barra de seleção + Editor rápido de Token */}
      {isMestre && hasSelection && (
        <div style={{ position: "absolute", bottom: "74px", left: "50%", transform: "translateX(-50%)", background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "6px 10px", display: "flex", alignItems: "center", gap: "6px", zIndex: 25, boxShadow: "0 4px 20px rgba(0,0,0,.55)", flexWrap: "wrap", maxWidth: "calc(100% - 24px)", justifyContent: "center" }}>
          <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "bold", paddingRight: "4px", borderRight: "1px solid #334155" }}>{cv.selImg.length} SEL</span>
          <button onClick={() => cv.updateSelectedImages({ layer: "token" })} style={{ padding: "5px 9px", borderRadius: "8px", border: "1px solid #60a5fa33", background: "#1e3a5f", color: "#60a5fa", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}>⬆️ Frente</button>
          <button onClick={() => cv.updateSelectedImages({ layer: "map" })} style={{ padding: "5px 9px", borderRadius: "8px", border: "1px solid #f59e0b33", background: "#422006", color: "#f59e0b", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}>⬇️ Fundo</button>
          {singleToken && singleToken.layer !== "map" && (
            <button
              onClick={() => setOpenPop(openPop === "token" ? null : "token")}
              style={{ padding: "5px 9px", borderRadius: "8px", border: "1px solid #a855f744", background: openPop === "token" ? "#581c87" : "#2e1065", color: "#e9d5ff", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}
            >
              🏷️ Token
            </button>
          )}
          <button onClick={() => void cv.deleteSelectedImages()} style={{ padding: "5px 9px", borderRadius: "8px", border: "1px solid #ef444433", background: "#1c0a0a", color: "#ef4444", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}>🗑️ Excluir</button>

          {openPop === "token" && singleToken && (
            <div style={{ width: "100%", borderTop: "1px solid #334155", paddingTop: "8px", marginTop: "4px", display: "grid", gap: "6px" }}>
              <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                <input
                  value={singleToken.label ?? ""}
                  onChange={e => cv.updateSelectedImages({ label: e.target.value })}
                  placeholder="Nome do Token (ex: Goblin 1)"
                  style={{ flex: 1, background: "#0f172a", border: "1px solid #334155", borderRadius: "6px", color: "#f8fafc", padding: "5px 8px", fontSize: "12px" }}
                />
                <input
                  type="color"
                  title="Cor da borda do token"
                  value={singleToken.borderColor || "#3b82f6"}
                  onChange={e => cv.updateSelectedImages({ borderColor: e.target.value })}
                  style={{ width: "30px", height: "28px", border: "none", background: "transparent", cursor: "pointer" }}
                />
              </div>
              <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                <span style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "bold" }}>❤️ HP:</span>
                <input
                  type="number"
                  placeholder="Atual"
                  value={singleToken.hp ?? ""}
                  onChange={e => cv.updateSelectedImages({ hp: e.target.value === "" ? undefined : parseInt(e.target.value, 10) })}
                  style={{ width: "68px", background: "#0f172a", border: "1px solid #334155", borderRadius: "6px", color: "#f8fafc", padding: "4px 6px", fontSize: "12px" }}
                />
                <span style={{ color: "#64748b" }}>/</span>
                <input
                  type="number"
                  placeholder="Máx"
                  value={singleToken.hpMax ?? ""}
                  onChange={e => {
                    const max = e.target.value === "" ? undefined : parseInt(e.target.value, 10);
                    cv.updateSelectedImages({ hpMax: max, hp: singleToken.hp ?? max });
                  }}
                  style={{ width: "68px", background: "#0f172a", border: "1px solid #334155", borderRadius: "6px", color: "#f8fafc", padding: "4px 6px", fontSize: "12px" }}
                />
                <span style={{ fontSize: "10px", color: "#64748b", marginLeft: "auto" }}>Segure Shift p/ esticar livre</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Popover da Névoa de Guerra */}
      {isMestre && openPop === "fog" && (
        <div style={{ position: "absolute", bottom: "74px", left: "50%", transform: "translateX(-50%)", background: "#1e293b", border: "1px solid #475569", borderRadius: "12px", padding: "10px 12px", display: "grid", gap: "8px", zIndex: 30, boxShadow: "0 6px 24px rgba(0,0,0,.65)", minWidth: "250px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: "12px", fontWeight: "bold", color: "#e2e8f0" }}>🌫️ Névoa de Guerra</span>
            <button
              onClick={() => {
                const next = !cv.fogEnabled;
                cv.setFogEnabled(next);
                if (next && !isFogTool) cv.setTool("fog_reveal");
                if (!next && isFogTool) cv.setTool("select");
              }}
              style={{ background: cv.fogEnabled ? "#22c55e" : "#334155", color: cv.fogEnabled ? "#111" : "#cbd5e1", border: "none", borderRadius: "12px", padding: "3px 10px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
            >
              {cv.fogEnabled ? "ATIVA" : "DESATIVADA"}
            </button>
          </div>
          {cv.fogEnabled && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                <button
                  onClick={() => cv.setTool("fog_reveal")}
                  style={{ background: cv.tool === "fog_reveal" ? "#f59e0b" : "#0f172a", color: cv.tool === "fog_reveal" ? "#111" : "#cbd5e1", border: "1px solid #334155", borderRadius: "7px", padding: "6px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}
                >
                  👁️ Revelar
                </button>
                <button
                  onClick={() => cv.setTool("fog_hide")}
                  style={{ background: cv.tool === "fog_hide" ? "#a855f7" : "#0f172a", color: cv.tool === "fog_hide" ? "#fff" : "#cbd5e1", border: "1px solid #334155", borderRadius: "7px", padding: "6px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}
                >
                  🌑 Ocultar
                </button>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "10px", color: "#94a3b8", fontWeight: "bold" }}>RAIO</span>
                <input type="range" min="40" max="240" value={cv.fogBrush} onChange={e => cv.setFogBrush(+e.target.value)} style={{ flex: 1, cursor: "pointer" }} />
                <span style={{ fontSize: "11px", color: "#cbd5e1", minWidth: "28px" }}>{cv.fogBrush}</span>
              </div>
              <button
                onClick={cv.resetFog}
                style={{ background: "#1c0a0a", color: "#f87171", border: "1px solid #ef444444", borderRadius: "7px", padding: "5px 8px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
              >
                🌑 Cobrir Mapa Inteiro Novamente
              </button>
            </>
          )}
        </div>
      )}

      {/* Popover de tamanho do traço */}
      {isMestre && openPop === "size" && (
        <div style={{ position: "absolute", bottom: "74px", left: "50%", transform: "translateX(-50%)", background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "10px 14px", display: "flex", alignItems: "center", gap: "10px", zIndex: 30, boxShadow: "0 4px 20px rgba(0,0,0,.6)", minWidth: "180px" }}>
          <span style={{ fontSize: "10px", color: "#94a3b8", fontWeight: "bold" }}>TRAÇO</span>
          <input type="range" min="2" max="30" value={cv.brush} onChange={e => cv.setBrush(+e.target.value)} style={{ flex: 1, cursor: "pointer" }} />
          <span style={{ fontSize: "11px", color: "#f8fafc", minWidth: "18px", textAlign: "center" }}>{cv.brush}</span>
        </div>
      )}

      {/* Toolbar Principal */}
      <div style={{ position: "absolute", bottom: "14px", left: "50%", transform: "translateX(-50%)", background: "rgba(30, 41, 59, 0.96)", border: "1px solid #334155", borderRadius: "16px", padding: "6px 8px", display: "flex", alignItems: "center", gap: "3px", zIndex: 20, boxShadow: "0 6px 28px rgba(0,0,0,.6)", maxWidth: "calc(100% - 20px)", overflowX: "auto", backdropFilter: "blur(8px)" }}>
        {tools.map(t => (
          <button
            key={t.id}
            title={t.label}
            onClick={() => { cv.setTool(t.id); if (t.id !== "select") cv.setSelImg([]); setOpenPop(null); }}
            style={{ width: "38px", height: "38px", borderRadius: "10px", border: "none", background: cv.tool === t.id ? "#f59e0b" : "transparent", color: cv.tool === t.id ? "#111" : "#94a3b8", cursor: "pointer", fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            {t.icon}
          </button>
        ))}

        <div style={{ width: "1px", height: "24px", background: "#334155", margin: "0 2px", flexShrink: 0 }} />

        <button
          title="Resetar câmera e zoom (100%)"
          onClick={cv.resetCamera}
          style={{ height: "32px", padding: "0 7px", borderRadius: "8px", border: "1px solid #334155", background: "#0f172a", color: "#cbd5e1", cursor: "pointer", fontSize: "11px", fontWeight: "bold", flexShrink: 0 }}
        >
          {zoomPct}%
        </button>

        {isMestre && (
          <>
            <div style={{ width: "1px", height: "24px", background: "#334155", margin: "0 2px", flexShrink: 0 }} />

            <div title="Cor do Traço" onClick={() => setOpenPop(null)} style={{ width: "38px", height: "38px", borderRadius: "10px", background: "transparent", color: "#94a3b8", cursor: "pointer", position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <span style={{ fontSize: "16px", pointerEvents: "none" }}>🎨</span>
              <div style={{ width: "16px", height: "4px", background: cv.color, borderRadius: "2px", marginTop: "2px", pointerEvents: "none" }} />
              <input type="color" value={cv.color} onChange={e => { cv.setColor(e.target.value); cv.setTool("pen"); }} style={{ position: "absolute", opacity: 0, width: "100%", height: "100%", cursor: "pointer", top: 0, left: 0 }} />
            </div>

            {(cv.tool === "pen" || cv.tool === "eraser") && (
              <button title="Tamanho do Traço" onClick={() => setOpenPop(openPop === "size" ? null : "size")} style={{ width: "38px", height: "38px", borderRadius: "10px", border: "none", background: openPop === "size" ? "#374151" : "transparent", color: "#94a3b8", cursor: "pointer", fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                📏
              </button>
            )}

            <button
              title="Desfazer último traço (Ctrl+Z)"
              onClick={cv.undoLastStroke}
              disabled={!cv.canUndo}
              style={{ width: "38px", height: "38px", borderRadius: "10px", border: "none", background: "transparent", color: cv.canUndo ? "#cbd5e1" : "#334155", cursor: cv.canUndo ? "pointer" : "not-allowed", fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
            >
              ↩️
            </button>
            <button title="Alternar Grade Tática" onClick={() => cv.setShowGrid(!cv.showGrid)} style={{ width: "38px", height: "38px", borderRadius: "10px", border: "none", background: cv.showGrid ? "#3b82f6" : "transparent", color: cv.showGrid ? "#fff" : "#94a3b8", cursor: "pointer", fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>▦</button>
            <button title="Imã da Grade (Snap)" onClick={() => cv.setSnapToGrid(!cv.snapToGrid)} style={{ width: "38px", height: "38px", borderRadius: "10px", border: "none", background: cv.snapToGrid ? "#22c55e" : "transparent", color: cv.snapToGrid ? "#111" : "#94a3b8", cursor: "pointer", fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🧲</button>
            <button title={cv.mapLocked ? "Mapa de Fundo Travado" : "Travar Mapa de Fundo"} onClick={() => cv.setMapLocked(!cv.mapLocked)} style={{ width: "38px", height: "38px", borderRadius: "10px", border: "none", background: cv.mapLocked ? "#f59e0b" : "transparent", color: cv.mapLocked ? "#111" : "#94a3b8", cursor: "pointer", fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              {cv.mapLocked ? "🔒" : "🔓"}
            </button>
            <button title="Névoa de Guerra" onClick={() => setOpenPop(openPop === "fog" ? null : "fog")} style={{ width: "38px", height: "38px", borderRadius: "10px", border: "none", background: cv.fogEnabled || isFogTool ? "#7c3aed" : "transparent", color: cv.fogEnabled || isFogTool ? "#fff" : "#94a3b8", cursor: "pointer", fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🌫️</button>
            <button title="Inserir Imagem / Token" onClick={onTriggerFileUpload} style={{ width: "38px", height: "38px", borderRadius: "10px", border: "none", background: "transparent", color: "#94a3b8", cursor: "pointer", fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🖼️</button>
            <button title="Limpar Canvas" onClick={onRequestClear} style={{ width: "38px", height: "38px", borderRadius: "10px", border: "none", background: "transparent", color: "#ef4444", cursor: "pointer", fontSize: "16px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🗑️</button>
          </>
        )}
      </div>
    </div>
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

export default function GameScreen({
  user,
  lobby,
  member,
  chars,
  onLeave,
  onSaveChar,
  onDeleteChar,
  onUpdateMember,
}: GameScreenProps) {
  const { showToast } = useToast();
  const isMestre = member.role === "mestre";
  const isEsp = member.role === "espectador";
  const activeChar = member.charId ? chars.find(c => c.id === member.charId) : null;

  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : false,
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const listener = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  // Abas do painel lateral no Desktop (mapa fica sempre aberto na esquerda!)
  const SIDE_TABS: ReadonlyArray<[string, string, string]> = isMestre
    ? [["dados", "🎲", "Dados"], ["combate", "⚔️", "Combate"], ["grupo", "📜", "Grupo"], ["sessao", "👥", "Sessão"]]
    : isEsp
      ? [["combate", "⚔️", "Combate"], ["sessao", "👥", "Sessão"]]
      : [["dados", "🎲", "Dados"], ["combate", "⚔️", "Combate"], ["personagens", "🛡️", "Chars"], ["sessao", "👥", "Sessão"]];

  // Abas no Mobile (inclui o Mapa como aba)
  const MOBILE_TABS: ReadonlyArray<[string, string, string]> = isMestre
    ? [["dados", "🎲", "Dados"], ["mestre", "🗺️", "Mapa"], ["combate", "⚔️", "Combate"], ["grupo", "📜", "Grupo"], ["sessao", "👥", "Sessão"]]
    : isEsp
      ? [["tela", "🗺️", "Mapa"], ["combate", "⚔️", "Combate"], ["sessao", "👥", "Sessão"]]
      : [["dados", "🎲", "Dados"], ["tela", "🗺️", "Mapa"], ["combate", "⚔️", "Combate"], ["personagens", "🛡️", "Chars"], ["sessao", "👥", "Sessão"]];

  const [tab, setTab] = useState<string>(isEsp ? (isDesktop ? "combate" : "tela") : "dados");
  const [members, setMembers] = useState<Member[]>([]);
  const [editChar, setEditChar] = useState<Character | null>(null);
  const [showCE, setShowCE] = useState(false);
  const [adminFlags] = useState(() => loadAdminFlags());

  // Se estiver no desktop com aba de mapa selecionada, mostra a primeira aba lateral válida
  const effectiveSideTab = SIDE_TABS.some(([id]) => id === tab) ? tab : SIDE_TABS[0][0];
  const isCanvasVisible = isDesktop || tab === "mestre" || tab === "tela";

  // Refs de DOM mantidos no componente
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef<HTMLCanvasElement | null>(null);
  const fgRef = useRef<HTMLCanvasElement | null>(null);
  const contRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const cv = useCanvas(lobby.id, isMestre, isCanvasVisible, { bgRef, drawRef, fgRef, contRef }, showToast);
  const { setColor } = cv;
  const rollChannel = useRollChannel(lobby.id, user.id, isMestre);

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
      showToast(`Papel alterado para ${newRole}.`, "success");
    } catch {
      showToast("Erro ao transmutar papel no servidor.", "error");
    }
  }, [lobby.id, user.id, user.username, onUpdateMember, showToast]);

  const saveChar = useCallback(async (c: Character) => {
    await onSaveChar(c);
    setShowCE(false);
    setEditChar(null);
  }, [onSaveChar]);

  const handleQuickUpdateChar = useCallback((updated: Character) => {
    void onSaveChar(updated);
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

  const isAnotherMasterActive = members.some(m => m.role === "mestre" && m.username !== user.username);

  const renderPanelContent = (activeTabId: string) => (
    <>
      {activeTabId === "dados" && (
        <DiceRoller
          activeChar={activeChar}
          lobbyId={lobby.id}
          isMestre={isMestre}
          username={user.username}
          onSendRoll={rollChannel.sendRoll}
          onQuickUpdateChar={handleQuickUpdateChar}
        />
      )}
      {activeTabId === "combate" && (
        <CombatTracker
          lobbyId={lobby.id}
          isMestre={isMestre}
          username={user.username}
          activeChar={activeChar}
          members={members}
          onSendRoll={rollChannel.sendRoll}
        />
      )}
      {activeTabId === "grupo" && isMestre && (
        <PartyPanel members={members} />
      )}
      {activeTabId === "personagens" && (
        <CharacterList chars={chars} member={member} user={user} isMestre={isMestre} onDeleteChar={onDeleteChar} onEditChar={handleEditChar} />
      )}
      {activeTabId === "sessao" && (
        <SessionPanel
          lobby={lobby}
          member={member}
          user={user}
          chars={chars}
          members={members}
          isAnotherMasterActive={isAnotherMasterActive}
          onSwitchRole={handleSwitchRoleInsideGame}
          onLeave={onLeave}
        />
      )}
    </>
  );

  const canvasCursor =
    cv.tool === "pan" ? "grab" : cv.tool === "select" ? "default" : "crosshair";

  if (showCE) return (
    <div style={{ background: "#0f172a", minHeight: "100vh", padding: "20px" }}>
      <button onClick={() => { setShowCE(false); setEditChar(null); }} style={{ background: "transparent", color: "#94a3b8", border: "none", cursor: "pointer", marginBottom: "16px", fontSize: "14px" }}>← Voltar</button>
      <CharEditor char={editChar} owner={user.username} onSave={saveChar} onCancel={() => { setShowCE(false); setEditChar(null); }} />
    </div>
  );

  return (
    <div style={{ background: "#0f172a", height: "100vh", color: "#e2e8f0", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Header Principal */}
      <div style={{ background: "#1e293b", borderBottom: "2px solid #f59e0b", padding: "8px 14px", display: "flex", alignItems: "center", gap: "10px", flexShrink: 0 }}>
        <span style={{ fontSize: "20px" }}>🎲</span>
        <span style={{ color: "#f59e0b", fontSize: "16px", fontWeight: "bold", fontFamily: "var(--font-display)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "220px" }}>{lobby.name}</span>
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
          {isDesktop && (
            <button
              onClick={() => setSidebarOpen(v => !v)}
              title={sidebarOpen ? "Recolher painel lateral" : "Abrir painel lateral"}
              style={{ background: "#0f172a", color: "#cbd5e1", border: "1px solid #334155", borderRadius: "7px", padding: "4px 9px", cursor: "pointer", fontSize: "11px", fontWeight: "bold" }}
            >
              {sidebarOpen ? "Painel ▶" : "◀ Painel"}
            </button>
          )}
          <button onClick={onLeave} style={{ background: "transparent", color: "#94a3b8", border: "1px solid #334155", borderRadius: "7px", padding: "4px 9px", cursor: "pointer", fontSize: "12px" }}>Sair</button>
        </div>
      </div>

      {/* Abas no Mobile */}
      {!isDesktop && (
        <div style={{ display: "flex", background: "#1e293b", borderBottom: "1px solid #0f172a", flexShrink: 0 }}>
          {MOBILE_TABS.map(([id, ico, label]) => (
            <button key={id} onClick={() => setTab(id)} style={{ flex: 1, padding: "8px 2px", background: "none", border: "none", borderBottom: tab === id ? "3px solid #f59e0b" : "3px solid transparent", color: tab === id ? "#f59e0b" : "#64748b", cursor: "pointer", fontSize: "10px" }}>
              <div style={{ fontSize: "15px" }}>{ico}</div>
              <div style={{ fontWeight: tab === id ? "bold" : "normal" }}>{label}</div>
            </button>
          ))}
        </div>
      )}

      {/* Área Principal: Split-Screen no Desktop | Abas no Mobile */}
      <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>
        {/* Palco do Canvas (sempre visível no desktop, ou na aba Mapa no mobile) */}
        {isCanvasVisible && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", position: "relative", minWidth: 0, minHeight: 0 }}>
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
            <CanvasToolbar
              cv={cv}
              isMestre={isMestre}
              onTriggerFileUpload={triggerFileUpload}
              onRequestClear={() => setConfirmClearOpen(true)}
            />
            <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={cv.loadImg} />
            <div
              ref={contRef}
              style={{ flex: 1, overflow: "hidden", background: "#0b0f19", position: "relative", touchAction: "none", cursor: canvasCursor }}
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

        {/* Painel Lateral no Desktop */}
        {isDesktop && sidebarOpen && (
          <aside style={{ width: "390px", flexShrink: 0, background: "#0f172a", borderLeft: "1px solid #334155", display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div style={{ display: "flex", background: "#1e293b", borderBottom: "1px solid #334155", flexShrink: 0 }}>
              {SIDE_TABS.map(([id, ico, label]) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  style={{
                    flex: 1,
                    padding: "9px 4px",
                    background: "none",
                    border: "none",
                    borderBottom: effectiveSideTab === id ? "3px solid #f59e0b" : "3px solid transparent",
                    color: effectiveSideTab === id ? "#f59e0b" : "#94a3b8",
                    cursor: "pointer",
                    fontSize: "11px",
                    fontWeight: effectiveSideTab === id ? "bold" : "normal",
                  }}
                >
                  <div style={{ fontSize: "15px" }}>{ico}</div>
                  <div>{label}</div>
                </button>
              ))}
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "14px" }}>
              {renderPanelContent(effectiveSideTab)}
            </div>
          </aside>
        )}

        {/* Conteúdo das abas não-canvas no Mobile */}
        {!isDesktop && !isCanvasVisible && (
          <div style={{ flex: 1, overflowY: "auto", padding: "14px", paddingBottom: "84px" }}>
            {renderPanelContent(tab)}
          </div>
        )}
      </div>

      {/* Log de Rolagens acessível em qualquer aba */}
      <GlobalRollLog
        rolls={rollChannel.rolls}
        hasNew={rollChannel.hasNew}
        onClear={rollChannel.clearRolls}
        onMarkRead={rollChannel.markRead}
        visible={true}
        bottomOffset={isCanvasVisible ? "78px" : "18px"}
      />

      {/* Modal de Confirmação ao Limpar Canvas */}
      <ConfirmModal
        open={confirmClearOpen}
        title="🗑️ Limpar todo o Canvas?"
        message="Isso apagará permanentemente todos os desenhos, mapas, tokens (inclusive do Storage) e a Névoa de Guerra desta mesa."
        confirmLabel="Sim, limpar tudo"
        danger
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          setConfirmClearOpen(false);
          void cv.clearCv();
        }}
      />
    </div>
  );
}
