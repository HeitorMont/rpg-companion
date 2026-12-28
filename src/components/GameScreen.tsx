// src/components/GameScreen.tsx
import { useState, useEffect, useRef, useCallback, memo } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type {
  User,
  Lobby,
  Character,
  Member,
  CanvasTool,
  MemberRow,
  Role,
  SceneState,
  HandoutPayload,
  TimeOfDay,
  WeatherType,
} from "../types";
import { useCanvas } from "../hooks/useCanvas";
import { useRollChannel } from "../hooks/useRollChannel";
import { useCombatChannel } from "../hooks/useCombatChannel";
import { supabase } from "../lib/supabase";
import CharEditor from "./CharEditor";
import DiceRoller from "./DiceRoller";
import CharacterList from "./CharacterList";
import SessionPanel from "./SessionPanel";
import GlobalRollLog from "./GlobalRollLog";
import CombatTracker from "./CombatTracker";
import PartyPanel from "./PartyPanel";
import CampaignNotesPanel from "./CampaignNotesPanel";
import { ConfirmModal } from "./ToastContext";
import { useToast } from "../hooks/useToast";
import { PAL, TIMES_OF_DAY, WEATHERS } from "../utils/constants";
import { loadAdminFlags } from "../utils/adminFlags";
import { isSoundEnabled, setSoundEnabled } from "../utils/soundFx";

const DEFAULT_SCENE: SceneState = {
  timeOfDay: "dia",
  weather: "limpo",
  dayCount: 1,
  showBanner: false,
};

// Mira SVG de alto contraste (branca com contorno preto + ponto dourado) para nunca sumir em fundo escuro no Windows
const HIGH_CONTRAST_CROSSHAIR_CURSOR =
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M12 2v7M12 15v7M2 12h7M15 12h7' stroke='%23000000' stroke-width='4' stroke-linecap='round'/%3E%3Cpath d='M12 2v7M12 15v7M2 12h7M15 12h7' stroke='%23ffffff' stroke-width='2' stroke-linecap='round'/%3E%3Ccircle cx='12' cy='12' r='1.8' fill='%23f59e0b' stroke='%23000000' stroke-width='1'/%3E%3C/svg%3E") 12 12, default`;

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

/* ── Canvas Toolbar V3 ──────────────────────────────────────────────────────── */
interface CanvasToolbarProps {
  cv: ReturnType<typeof useCanvas>;
  isMestre: boolean;
  isEsp: boolean;
  lobbyName: string;
  members: Member[];
  onTriggerFileUpload: () => void;
  onRequestClear: () => void;
}

const CanvasToolbar = memo(function CanvasToolbar({
  cv,
  isMestre,
  isEsp,
  lobbyName,
  members,
  onTriggerFileUpload,
  onRequestClear,
}: CanvasToolbarProps) {
  const [openPop, setOpenPop] = useState<"fog" | "token" | "library" | null>(null);
  const [hoveredTip, setHoveredTip] = useState<{ label: string; hint?: string; hintColor?: string; x: number; y: number } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const tipProps = (label: string, hint?: string, hintColor?: string) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      setHoveredTip({ label, hint, hintColor, x: r.left + r.width / 2, y: r.top - 10 });
    },
    onMouseLeave: () => setHoveredTip(null),
    "aria-label": label,
  });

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
        { id: "area", icon: "⭕", label: "Área de Magia (Raio)" },
      ]
    : isEsp
      ? [
          { id: "pan", icon: "✋", label: "Arrastar Mapa (Espectador)" },
        ]
      : [
          { id: "pan", icon: "✋", label: "Arrastar Mapa" },
          ...(cv.allowPlayerTokenMove ? [{ id: "select" as CanvasTool, icon: "🖱️", label: "Mover Meu Token" }] : []),
          { id: "ping", icon: "📍", label: "Sinalizar (Ping)" },
          { id: "ruler", icon: "📐", label: "Régua de Medição" },
          { id: "area", icon: "⭕", label: "Área de Magia (Raio)" },
        ];

  const hasSelection = cv.selImg.length > 0;
  const singleToken = cv.selImg.length === 1 ? cv.images.find(i => i.id === cv.selImg[0]) : null;
  const zoomPct = Math.round(cv.zoom * 100);
  const isFogTool = cv.tool === "fog_reveal" || cv.tool === "fog_hide";
  const playerMembers = members.filter(m => m.role === "jogador");

  return (
    <div ref={popRef}>
      {/* Barra de seleção + Editor rápido de Token */}
      {isMestre && hasSelection && (
        <div style={{ position: "absolute", bottom: "74px", left: "50%", transform: "translateX(-50%)", background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "6px 10px", display: "flex", alignItems: "center", gap: "6px", zIndex: 25, boxShadow: "0 4px 20px rgba(0,0,0,.55)", flexWrap: "wrap", maxWidth: "calc(100% - 24px)", justifyContent: "center" }}>
          <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "bold", paddingRight: "4px", borderRight: "1px solid #334155" }}>{cv.selImg.length} SEL</span>
          <button {...tipProps("Mover para camada da Frente (Tokens)")} onClick={() => cv.updateSelectedImages({ layer: "token" })} style={{ padding: "5px 9px", borderRadius: "8px", border: "1px solid #60a5fa33", background: "#1e3a5f", color: "#60a5fa", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}>⬆️ Frente</button>
          <button {...tipProps("Mover para camada do Fundo (Mapas)")} onClick={() => cv.updateSelectedImages({ layer: "map" })} style={{ padding: "5px 9px", borderRadius: "8px", border: "1px solid #f59e0b33", background: "#422006", color: "#f59e0b", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}>⬇️ Fundo</button>
          <div style={{ width: "1px", height: "20px", background: "#334155" }} />
          <button {...tipProps("Trazer 1 nível acima", "Mesma camada", "#cbd5e1")} onClick={() => cv.reorderSelectedImages("up")} style={{ padding: "5px 8px", borderRadius: "8px", border: "1px solid #475569", background: "#0f172a", color: "#e2e8f0", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}>▲ Acima</button>
          <button {...tipProps("Enviar 1 nível abaixo", "Mesma camada", "#cbd5e1")} onClick={() => cv.reorderSelectedImages("down")} style={{ padding: "5px 8px", borderRadius: "8px", border: "1px solid #475569", background: "#0f172a", color: "#e2e8f0", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}>▼ Abaixo</button>
          <button {...tipProps("Duplicar seleção", "Ctrl+D", "#4ade80")} onClick={cv.cloneSelectedImages} style={{ padding: "5px 9px", borderRadius: "8px", border: "1px solid #22c55e33", background: "#14532d", color: "#4ade80", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}>📋 Clonar</button>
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
              <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "bold" }}>❤️ HP:</span>
                <input
                  type="number"
                  placeholder="Atual"
                  value={singleToken.hp ?? ""}
                  onChange={e => cv.updateSelectedImages({ hp: e.target.value === "" ? undefined : parseInt(e.target.value, 10) })}
                  style={{ width: "62px", background: "#0f172a", border: "1px solid #334155", borderRadius: "6px", color: "#f8fafc", padding: "4px 6px", fontSize: "12px" }}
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
                  style={{ width: "62px", background: "#0f172a", border: "1px solid #334155", borderRadius: "6px", color: "#f8fafc", padding: "4px 6px", fontSize: "12px" }}
                />
                <select
                  title="Controlado pelo jogador"
                  value={singleToken.ownerUsername ?? ""}
                  onChange={e => cv.updateSelectedImages({ ownerUsername: e.target.value || undefined })}
                  style={{ marginLeft: "auto", background: "#0f172a", border: "1px solid #334155", borderRadius: "6px", color: "#cbd5e1", padding: "4px 6px", fontSize: "11px" }}
                >
                  <option value="">👤 Só Mestre move</option>
                  {playerMembers.map(m => (
                    <option key={m.username} value={m.username}>🏃 @{m.username}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Popover da Biblioteca da Sala */}
      {isMestre && openPop === "library" && (
        <div style={{ position: "absolute", bottom: "74px", left: "50%", transform: "translateX(-50%)", background: "#1e293b", border: "1px solid #475569", borderRadius: "12px", padding: "10px 12px", display: "grid", gap: "8px", zIndex: 30, boxShadow: "0 6px 24px rgba(0,0,0,.65)", width: "280px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: "12px", fontWeight: "bold", color: "#f59e0b" }}>📚 Biblioteca da Mesa</span>
            <button onClick={() => void cv.loadLibrary()} style={{ background: "transparent", border: "none", color: "#94a3b8", fontSize: "11px", cursor: "pointer" }}>↺</button>
          </div>
          {cv.libraryItems.length === 0 ? (
            <div style={{ fontSize: "12px", color: "#64748b", textAlign: "center", padding: "12px" }}>
              Nenhuma imagem enviada nesta sala ainda.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "6px", maxHeight: "180px", overflowY: "auto" }}>
              {cv.libraryItems.map(item => (
                <button
                  key={item.name}
                  title="Clique para adicionar ao mapa"
                  onClick={() => { cv.addImageFromUrl(item.url); setOpenPop(null); }}
                  style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "8px", padding: "3px", cursor: "pointer", height: "54px", overflow: "hidden" }}
                >
                  <img src={item.url} alt={item.name} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "5px" }} />
                </button>
              ))}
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
                <button onClick={() => cv.setTool("fog_reveal")} style={{ background: cv.tool === "fog_reveal" ? "#f59e0b" : "#0f172a", color: cv.tool === "fog_reveal" ? "#111" : "#cbd5e1", border: "1px solid #334155", borderRadius: "7px", padding: "6px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>👁️ Revelar</button>
                <button onClick={() => cv.setTool("fog_hide")} style={{ background: cv.tool === "fog_hide" ? "#a855f7" : "#0f172a", color: cv.tool === "fog_hide" ? "#fff" : "#cbd5e1", border: "1px solid #334155", borderRadius: "7px", padding: "6px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>🌑 Ocultar</button>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "10px", color: "#94a3b8", fontWeight: "bold" }}>RAIO</span>
                <input type="range" min="40" max="240" value={cv.fogBrush} onChange={e => cv.setFogBrush(+e.target.value)} style={{ flex: 1, cursor: "pointer" }} />
                <span style={{ fontSize: "11px", color: "#cbd5e1", minWidth: "28px" }}>{cv.fogBrush}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                <button onClick={cv.resetFog} style={{ background: "#1c0a0a", color: "#f87171", border: "1px solid #ef444444", borderRadius: "7px", padding: "6px 8px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}>
                  🌑 Cobrir Tudo
                </button>
                <button onClick={cv.revealAllFog} style={{ background: "rgba(34, 197, 94, 0.14)", color: "#4ade80", border: "1px solid rgba(34, 197, 94, 0.35)", borderRadius: "7px", padding: "6px 8px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}>
                  ☀️ Descobrir Tudo
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Slider automático de espessura ao selecionar Caneta ou Borracha */}
      {isMestre && !hasSelection && !openPop && (cv.tool === "pen" || cv.tool === "eraser") && (
        <div style={{ position: "absolute", bottom: "70px", left: "50%", transform: "translateX(-50%)", background: "rgba(30, 41, 59, 0.96)", border: "1px solid #334155", borderRadius: "12px", padding: "7px 13px", display: "flex", alignItems: "center", gap: "10px", zIndex: 25, boxShadow: "0 4px 20px rgba(0,0,0,.55)", minWidth: "215px", backdropFilter: "blur(8px)" }}>
          <span style={{ fontSize: "10px", color: cv.tool === "pen" ? "#f59e0b" : "#cbd5e1", fontWeight: "bold", letterSpacing: "0.4px", whiteSpace: "nowrap" }}>
            {cv.tool === "pen" ? "✏️ CANETA" : "⬜ BORRACHA"}
          </span>
          <input
            type="range"
            min="2"
            max="30"
            value={cv.tool === "pen" ? cv.brush : cv.eraserSize}
            onChange={e => (cv.tool === "pen" ? cv.setBrush(+e.target.value) : cv.setEraserSize(+e.target.value))}
            style={{ flex: 1, cursor: "pointer", accentColor: cv.tool === "pen" ? cv.color : "#94a3b8" }}
          />
          <div style={{ width: "22px", height: "22px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <div
              style={{
                width: `${Math.max(4, Math.min(20, (cv.tool === "pen" ? cv.brush : cv.eraserSize) * 0.65))}px`,
                height: `${Math.max(4, Math.min(20, (cv.tool === "pen" ? cv.brush : cv.eraserSize) * 0.65))}px`,
                borderRadius: "50%",
                background: cv.tool === "pen" ? cv.color : "#e2e8f0",
                border: cv.tool === "eraser" ? "1.5px solid #64748b" : "1px solid rgba(255,255,255,0.25)",
              }}
            />
          </div>
          <span style={{ fontSize: "11px", color: "#f8fafc", fontWeight: "bold", minWidth: "20px", textAlign: "right" }}>
            {cv.tool === "pen" ? cv.brush : cv.eraserSize}
          </span>
        </div>
      )}

      {/* Tooltip customizado de alto contraste para os ícones da barra */}
      {hoveredTip && (
        <div
          style={{
            position: "fixed",
            left: `${hoveredTip.x}px`,
            top: `${hoveredTip.y}px`,
            transform: "translate(-50%, -100%)",
            zIndex: 9999,
            pointerEvents: "none",
            background: "rgba(11, 17, 32, 0.96)",
            border: "1px solid rgba(245, 158, 11, 0.45)",
            borderRadius: "9px",
            padding: "6px 10px",
            boxShadow: "0 10px 24px rgba(0, 0, 0, 0.65)",
            backdropFilter: "blur(10px)",
            display: "flex",
            alignItems: "center",
            gap: "6px",
            whiteSpace: "nowrap",
            animation: "tooltipPop 0.12s ease-out forwards",
          }}
        >
          <span style={{ fontSize: "12px", fontWeight: "bold", color: "#f8fafc" }}>{hoveredTip.label}</span>
          {hoveredTip.hint && (
            <span
              style={{
                fontSize: "10px",
                fontWeight: "bold",
                color: hoveredTip.hintColor || "#fbbf24",
                background: "rgba(255, 255, 255, 0.07)",
                border: "1px solid rgba(148, 163, 184, 0.25)",
                borderRadius: "5px",
                padding: "1px 5px",
              }}
            >
              {hoveredTip.hint}
            </span>
          )}
          <div
            style={{
              position: "absolute",
              left: "50%",
              bottom: "-5px",
              width: "8px",
              height: "8px",
              background: "rgba(11, 17, 32, 0.96)",
              borderRight: "1px solid rgba(245, 158, 11, 0.45)",
              borderBottom: "1px solid rgba(245, 158, 11, 0.45)",
              transform: "translateX(-50%) rotate(45deg)",
            }}
          />
        </div>
      )}

      {/* Toolbar Principal */}
      <div
        onScroll={() => setHoveredTip(null)}
        style={{ position: "absolute", bottom: "14px", left: "50%", transform: "translateX(-50%)", background: "rgba(30, 41, 59, 0.96)", border: "1px solid #334155", borderRadius: "16px", padding: "6px 8px", display: "flex", alignItems: "center", gap: "3px", zIndex: 20, boxShadow: "0 6px 28px rgba(0,0,0,.6)", maxWidth: "calc(100% - 20px)", overflowX: "auto", backdropFilter: "blur(8px)" }}
      >
        {tools.map(t => (
          <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "3px", flexShrink: 0 }}>
            <button
              {...tipProps(t.label, cv.tool === t.id ? "ATIVA" : undefined, "#fbbf24")}
              onClick={() => { cv.setTool(t.id); if (t.id !== "select") cv.setSelImg([]); setOpenPop(null); setHoveredTip(null); }}
              style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: cv.tool === t.id ? "#f59e0b" : "transparent", color: cv.tool === t.id ? "#111" : "#94a3b8", cursor: "pointer", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
            >
              {t.icon}
            </button>
            {isMestre && t.id === "eraser" && (
              <button
                {...tipProps("Desfazer traço", "Ctrl+Z", "#93c5fd")}
                onClick={cv.undoLastStroke}
                disabled={!cv.canUndo}
                style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: "transparent", color: cv.canUndo ? "#cbd5e1" : "#334155", cursor: cv.canUndo ? "pointer" : "not-allowed", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
              >
                ↩️
              </button>
            )}
          </div>
        ))}

        <div style={{ width: "1px", height: "24px", background: "#334155", margin: "0 2px", flexShrink: 0 }} />

        <button {...tipProps("Resetar câmera e zoom", "100%", "#cbd5e1")} onClick={cv.resetCamera} style={{ height: "30px", padding: "0 7px", borderRadius: "8px", border: "1px solid #334155", background: "#0f172a", color: "#cbd5e1", cursor: "pointer", fontSize: "11px", fontWeight: "bold", flexShrink: 0 }}>
          {zoomPct}%
        </button>

        <button {...tipProps("Exportar mapa em PNG", "Foto", "#93c5fd")} onClick={() => cv.exportCanvasPng(lobbyName)} style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: "transparent", color: "#94a3b8", cursor: "pointer", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          📸
        </button>

        {isMestre && (
          <>
            <div style={{ width: "1px", height: "24px", background: "#334155", margin: "0 2px", flexShrink: 0 }} />

            <div {...tipProps("Cor do Traço", cv.color.toUpperCase(), cv.color)} onClick={() => setOpenPop(null)} style={{ width: "36px", height: "36px", borderRadius: "10px", background: "transparent", color: "#94a3b8", cursor: "pointer", position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <span style={{ fontSize: "15px", pointerEvents: "none" }}>🎨</span>
              <div style={{ width: "16px", height: "4px", background: cv.color, borderRadius: "2px", marginTop: "2px", pointerEvents: "none" }} />
              <input type="color" value={cv.color} onChange={e => { cv.setColor(e.target.value); cv.setTool("pen"); }} style={{ position: "absolute", opacity: 0, width: "100%", height: "100%", cursor: "pointer", top: 0, left: 0 }} />
            </div>

            <button {...tipProps("Grade Tática", cv.showGrid ? "VISÍVEL" : "OCULTA", cv.showGrid ? "#60a5fa" : "#94a3b8")} onClick={() => { cv.setShowGrid(!cv.showGrid); setHoveredTip(null); }} style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: cv.showGrid ? "#3b82f6" : "transparent", color: cv.showGrid ? "#fff" : "#94a3b8", cursor: "pointer", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>▦</button>
            <button {...tipProps("Imã da Grade (Snap)", cv.snapToGrid ? "ATIVADO" : "DESATIVADO", cv.snapToGrid ? "#4ade80" : "#94a3b8")} onClick={() => { cv.setSnapToGrid(!cv.snapToGrid); setHoveredTip(null); }} style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: cv.snapToGrid ? "#22c55e" : "transparent", color: cv.snapToGrid ? "#111" : "#94a3b8", cursor: "pointer", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🧲</button>
            <button {...tipProps("Mapa de Fundo", cv.mapLocked ? "TRAVADO" : "LIVRE", cv.mapLocked ? "#fbbf24" : "#94a3b8")} onClick={() => { cv.setMapLocked(!cv.mapLocked); setHoveredTip(null); }} style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: cv.mapLocked ? "#f59e0b" : "transparent", color: cv.mapLocked ? "#111" : "#94a3b8", cursor: "pointer", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{cv.mapLocked ? "🔒" : "🔓"}</button>
            <button {...tipProps("Tokens dos Jogadores", cv.allowPlayerTokenMove ? "PODEM MOVER" : "BLOQUEADOS", cv.allowPlayerTokenMove ? "#60a5fa" : "#94a3b8")} onClick={() => { cv.setAllowPlayerTokenMove(!cv.allowPlayerTokenMove); setHoveredTip(null); }} style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: cv.allowPlayerTokenMove ? "rgba(59,130,246,0.28)" : "transparent", color: cv.allowPlayerTokenMove ? "#60a5fa" : "#64748b", cursor: "pointer", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🏃</button>
            <button {...tipProps("Névoa de Guerra", cv.fogEnabled ? "ATIVA" : "DESATIVADA", cv.fogEnabled ? "#c084fc" : "#94a3b8")} onClick={() => { setOpenPop(openPop === "fog" ? null : "fog"); setHoveredTip(null); }} style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: cv.fogEnabled || isFogTool ? "#7c3aed" : "transparent", color: cv.fogEnabled || isFogTool ? "#fff" : "#94a3b8", cursor: "pointer", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🌫️</button>
            <button {...tipProps("Biblioteca da Sala", "Reutilizar", "#cbd5e1")} onClick={() => { const next = openPop === "library" ? null : "library"; setOpenPop(next); setHoveredTip(null); if (next === "library") void cv.loadLibrary(); }} style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: openPop === "library" ? "#374151" : "transparent", color: "#94a3b8", cursor: "pointer", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>📚</button>
            <button {...tipProps("Inserir Imagem / Token", "Ctrl+V", "#93c5fd")} onClick={() => { setHoveredTip(null); onTriggerFileUpload(); }} style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: "transparent", color: "#94a3b8", cursor: "pointer", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🖼️</button>
            <button {...tipProps("Limpar Canvas", "Apagar tudo", "#f87171")} onClick={() => { setHoveredTip(null); onRequestClear(); }} style={{ width: "36px", height: "36px", borderRadius: "10px", border: "none", background: "transparent", color: "#ef4444", cursor: "pointer", fontSize: "15px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🗑️</button>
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
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [scene, setScene] = useState<SceneState>(DEFAULT_SCENE);
  const [allowSpectatorChat, setAllowSpectatorChat] = useState<boolean>(Boolean(lobby.allowSpectatorChat));
  const [showNpcHp, setShowNpcHp] = useState<boolean>(Boolean(lobby.showNpcHp));
  const [activeHandout, setActiveHandout] = useState<HandoutPayload | null>(null);

  const sceneChanRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const listener = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  // Sincroniza Relógio/Clima da Cena + Handouts em tela cheia
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [{ data }, { data: lobCfg }] = await Promise.all([
          supabase
            .from("lobby_scene")
            .select("time_of_day, weather, day_count, show_banner")
            .eq("lobby_id", lobby.id)
            .maybeSingle(),
          supabase
            .from("lobbies")
            .select("allow_spectator_chat, show_npc_hp")
            .eq("id", lobby.id)
            .maybeSingle(),
        ]);
        if (!active) return;
        if (lobCfg) {
          if (lobCfg.allow_spectator_chat !== undefined) {
            setAllowSpectatorChat(Boolean(lobCfg.allow_spectator_chat));
          }
          if (lobCfg.show_npc_hp !== undefined) {
            setShowNpcHp(Boolean(lobCfg.show_npc_hp));
          }
        }
        if (!data) return;
        setScene({
          timeOfDay: (data.time_of_day as TimeOfDay) || "dia",
          weather: (data.weather as WeatherType) || "limpo",
          dayCount: (data.day_count as number) || 1,
          showBanner: Boolean(data.show_banner),
        });
      } catch (err) {
        console.warn("Erro ao carregar cena da mesa:", err);
      }
    })();

    const canal = supabase.channel(`mesa_scene_${lobby.id}`, {
      config: { broadcast: { self: true } },
    });

    canal.on("broadcast", { event: "scene_update" }, (msg) => {
      const next = msg.payload as SceneState | undefined;
      if (next) setScene(next);
    });

    canal.on("broadcast", { event: "handout_show" }, (msg) => {
      const payload = msg.payload as HandoutPayload | undefined;
      if (payload?.imageUrl) setActiveHandout(payload);
    });

    canal.on("broadcast", { event: "spectator_chat_update" }, (msg) => {
      const payload = msg.payload as { allowed?: boolean } | undefined;
      if (payload?.allowed !== undefined) {
        setAllowSpectatorChat(Boolean(payload.allowed));
      }
    });

    canal.on("broadcast", { event: "npc_hp_visibility_update" }, (msg) => {
      const payload = msg.payload as { visible?: boolean } | undefined;
      if (payload?.visible !== undefined) {
        setShowNpcHp(Boolean(payload.visible));
      }
    });

    canal.on("broadcast", { event: "lobby_deleted" }, () => {
      showToast("Esta mesa foi encerrada pelo dono.", "warning");
      onLeave();
    });

    canal.subscribe((status) => {
      if (status === "SUBSCRIBED") sceneChanRef.current = canal;
    });

    return () => {
      active = false;
      sceneChanRef.current = null;
      void supabase.removeChannel(canal);
    };
  }, [lobby.id, onLeave, showToast]);

  const handleUpdateScene = useCallback((next: SceneState) => {
    setScene(next);
    if (sceneChanRef.current) {
      void sceneChanRef.current.send({ type: "broadcast", event: "scene_update", payload: next });
    }
    void supabase
      .from("lobby_scene")
      .upsert({
        lobby_id: lobby.id,
        time_of_day: next.timeOfDay,
        weather: next.weather,
        day_count: next.dayCount,
        show_banner: next.showBanner,
        ts: Date.now(),
      })
      .then(({ error }) => {
        if (error) console.warn("Erro ao salvar cena:", error);
      });
  }, [lobby.id]);

  const handleShowHandout = useCallback((payload: HandoutPayload) => {
    setActiveHandout(payload);
    if (sceneChanRef.current) {
      void sceneChanRef.current.send({ type: "broadcast", event: "handout_show", payload });
    }
  }, []);

  const handleToggleSpectatorChat = useCallback((allowed: boolean) => {
    setAllowSpectatorChat(allowed);
    if (sceneChanRef.current) {
      void sceneChanRef.current.send({ type: "broadcast", event: "spectator_chat_update", payload: { allowed } });
    }
    void supabase
      .from("lobbies")
      .update({ allow_spectator_chat: allowed })
      .eq("id", lobby.id)
      .then(({ error }) => {
        if (error) {
          showToast("Erro ao salvar permissão de chat.", "error");
        } else {
          showToast(allowed ? "Chat de espectadores liberado." : "Chat de espectadores silenciado.", "info");
        }
      });
  }, [lobby.id, showToast]);

  const handleToggleNpcHp = useCallback((visible: boolean) => {
    setShowNpcHp(visible);
    if (sceneChanRef.current) {
      void sceneChanRef.current.send({ type: "broadcast", event: "npc_hp_visibility_update", payload: { visible } });
    }
    void supabase
      .from("lobbies")
      .update({ show_npc_hp: visible })
      .eq("id", lobby.id)
      .then(({ error }) => {
        if (error) {
          showToast("Erro ao salvar visibilidade de vida dos NPCs.", "error");
        } else {
          showToast(visible ? "❤️ Vida de NPCs visível no Mapa e no Combate." : "🕵️ Vida de NPCs ocultada dos jogadores.", "info");
        }
      });
  }, [lobby.id, showToast]);

  const SIDE_TABS: ReadonlyArray<[string, string, string]> = isMestre
    ? [["dados", "🎲", "Dados"], ["combate", "⚔️", "Combate"], ["grupo", "📜", "Grupo"], ["diario", "📖", "Diário"], ["sessao", "👥", "Sessão"]]
    : isEsp
      ? [["combate", "⚔️", "Combate"], ["diario", "📖", "Diário"], ["sessao", "👥", "Sessão"]]
      : [["dados", "🎲", "Dados"], ["combate", "⚔️", "Combate"], ["personagens", "🛡️", "Chars"], ["diario", "📖", "Diário"], ["sessao", "👥", "Sessão"]];

  const MOBILE_TABS: ReadonlyArray<[string, string, string]> = isMestre
    ? [["dados", "🎲", "Dados"], ["mestre", "🗺️", "Mapa"], ["combate", "⚔️", "Combate"], ["grupo", "📜", "Grupo"], ["diario", "📖", "Diário"], ["sessao", "👥", "Sessão"]]
    : isEsp
      ? [["tela", "🗺️", "Mapa"], ["combate", "⚔️", "Combate"], ["diario", "📖", "Diário"], ["sessao", "👥", "Sessão"]]
      : [["dados", "🎲", "Dados"], ["tela", "🗺️", "Mapa"], ["combate", "⚔️", "Combate"], ["personagens", "🛡️", "Chars"], ["diario", "📖", "Diário"], ["sessao", "👥", "Sessão"]];

  const [tab, setTab] = useState<string>(isEsp ? (isDesktop ? "combate" : "tela") : "dados");
  const [members, setMembers] = useState<Member[]>([]);
  const [editChar, setEditChar] = useState<Character | null>(null);
  const [showCE, setShowCE] = useState(false);
  const [adminFlags] = useState(() => loadAdminFlags());

  const effectiveSideTab = SIDE_TABS.some(([id]) => id === tab) ? tab : SIDE_TABS[0][0];
  const isCanvasVisible = isDesktop || tab === "mestre" || tab === "tela";

  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef<HTMLCanvasElement | null>(null);
  const fgRef = useRef<HTMLCanvasElement | null>(null);
  const contRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cursorRingRef = useRef<HTMLDivElement | null>(null);

  const cv = useCanvas(lobby.id, isMestre, isEsp, showNpcHp, user.username, isCanvasVisible, { bgRef, drawRef, fgRef, contRef }, showToast);
  const { setColor } = cv;
  const rollChannel = useRollChannel(lobby.id, user.id, user.username, isMestre, activeChar?.name);
  const combatChannel = useCombatChannel(lobby.id, isMestre, user.username, showToast);

  const cvColorRef = useRef(cv.color);
  useEffect(() => { cvColorRef.current = cv.color; }, [cv.color]);
  const corDefinida = useRef(false);

  // Heartbeat de presença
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
        const { error: pingErr } = await supabase.from("members").upsert({
          lobby_id: lobby.id,
          user_id: user.id,
          username: user.username,
          role: member.role,
          char_id: member.charId || null,
          ts: Date.now(),
          color: isMestre ? cvColorRef.current : corParaEnviar,
        });
        if (pingErr) {
          // Verifica se a mesa foi encerrada enquanto o usuário estava dentro
          const { data: existsLob } = await supabase.from("lobbies").select("id").eq("id", lobby.id).maybeSingle();
          if (!existsLob) {
            showToast("Esta mesa foi encerrada pelo dono.", "warning");
            onLeave();
          }
        }
      } catch (err) {
        console.warn("Falha no heartbeat de presença:", err);
      }
    };
    void pingOnline();
    const iv = setInterval(() => { void pingOnline(); }, 20000);
    return () => clearInterval(iv);
  }, [lobby.id, member, user.id, user.username, isMestre, setColor, onLeave, showToast]);

  // Participantes ativos (Realtime + expiração automática de quem fechou a aba)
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
    const pruneIv = setInterval(() => {
      setMembers(prev => prev.filter(m => Date.now() - m.ts < 40000));
    }, 15000);
    return () => {
      active = false;
      clearInterval(pruneIv);
      void supabase.removeChannel(canal);
    };
  }, [lobby.id]);

  const handleSwitchRoleInsideGame = useCallback(async (newRole: Role, chosenCharId: string | null) => {
    if (newRole === "mestre" && lobby.ownerUserId !== user.id && !user.isAdmin) {
      showToast("Apenas o dono da mesa ou Admin pode assumir como Mestre.", "warning");
      return;
    }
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
  }, [lobby.id, lobby.ownerUserId, user.id, user.isAdmin, user.username, onUpdateMember, showToast]);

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

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?lobby=${encodeURIComponent(lobby.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Link de convite copiado!", "success");
    } catch {
      showToast(`Convite: ${url}`, "info");
    }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    showToast(next ? "🔊 Efeitos sonoros ativados" : "🔇 Efeitos sonoros silenciados", "info");
  };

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
  const timeMeta = TIMES_OF_DAY.find(t => t.id === scene.timeOfDay) ?? TIMES_OF_DAY[1];
  const weatherMeta = WEATHERS.find(w => w.id === scene.weather) ?? WEATHERS[0];
  const speakerName = activeChar ? activeChar.name : (isMestre ? "Mestre" : user.username);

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
          combat={combatChannel.combat}
          onPersistCombat={combatChannel.persistCombat}
          onSendPlayerInit={combatChannel.sendPlayerInit}
          isMestre={isMestre}
          isEsp={isEsp}
          showNpcHp={showNpcHp}
          username={user.username}
          activeChar={activeChar}
          members={members}
          onSendRoll={rollChannel.sendRoll}
        />
      )}
      {activeTabId === "grupo" && isMestre && (
        <PartyPanel members={members} onSpawnCharToken={cv.spawnTokenFromCharacter} />
      )}
      {activeTabId === "personagens" && (
        <CharacterList chars={chars} member={member} user={user} isMestre={isMestre} onDeleteChar={onDeleteChar} onEditChar={handleEditChar} />
      )}
      {activeTabId === "diario" && (
        <CampaignNotesPanel
          lobbyId={lobby.id}
          username={user.username}
          isMestre={isMestre}
          isEsp={isEsp}
          scene={scene}
          onUpdateScene={handleUpdateScene}
          onShowHandout={handleShowHandout}
        />
      )}
      {activeTabId === "sessao" && (
        <SessionPanel
          lobby={lobby}
          member={member}
          user={user}
          chars={chars}
          members={members}
          isAnotherMasterActive={isAnotherMasterActive}
          allowSpectatorChat={allowSpectatorChat}
          showNpcHp={showNpcHp}
          onToggleSpectatorChat={isMestre ? handleToggleSpectatorChat : undefined}
          onToggleNpcHp={isMestre ? handleToggleNpcHp : undefined}
          onSwitchRole={handleSwitchRoleInsideGame}
          onLeave={onLeave}
        />
      )}
    </>
  );

  const canvasCursor =
    cv.tool === "pan"
      ? "grab"
      : cv.tool === "select"
        ? (cv.resizeCursor || "default")
        : HIGH_CONTRAST_CROSSHAIR_CURSOR;

  const isBrushTool =
    isMestre && (cv.tool === "pen" || cv.tool === "eraser" || cv.tool === "fog_reveal" || cv.tool === "fog_hide");

  const brushRingDiameter =
    cv.tool === "pen"
      ? Math.max(6, cv.brush * cv.zoom)
      : cv.tool === "eraser"
        ? Math.max(10, cv.eraserSize * 3 * cv.zoom)
        : Math.max(16, cv.fogBrush * 2 * cv.zoom);

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (cursorRingRef.current && contRef.current) {
      if (isBrushTool) {
        const rect = contRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        cursorRingRef.current.style.opacity = "1";
        cursorRingRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
      } else {
        cursorRingRef.current.style.opacity = "0";
      }
    }
    cv.onMove(e);
  };

  const handleCanvasMouseLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    if (cursorRingRef.current) {
      cursorRingRef.current.style.opacity = "0";
    }
    cv.onUp(e);
  };

  if (showCE) return (
    <div style={{ background: "#0f172a", minHeight: "100vh", padding: "20px" }}>
      <button onClick={() => { setShowCE(false); setEditChar(null); }} style={{ background: "transparent", color: "#94a3b8", border: "none", cursor: "pointer", marginBottom: "16px", fontSize: "14px" }}>← Voltar</button>
      <CharEditor char={editChar} owner={user.username} onSave={saveChar} onCancel={() => { setShowCE(false); setEditChar(null); }} />
    </div>
  );

  return (
    <div style={{ background: "#0f172a", height: "100vh", color: "#e2e8f0", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Header Principal */}
      <div style={{ background: "#1e293b", borderBottom: "2px solid #f59e0b", padding: "8px 14px", display: "flex", alignItems: "center", gap: "8px", flexShrink: 0, flexWrap: "wrap" }}>
        <span style={{ fontSize: "20px" }}>🎲</span>
        <span style={{ color: "#f59e0b", fontSize: "16px", fontWeight: "bold", fontFamily: "var(--font-display)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "180px" }}>{lobby.name}</span>

        {scene.showBanner && (
          <span style={{ background: "rgba(15, 23, 42, 0.85)", border: "1px solid #334155", borderRadius: "20px", padding: "2px 10px", fontSize: "11px", color: "#cbd5e1", display: "inline-flex", alignItems: "center", gap: "5px" }}>
            <span>{timeMeta.icon} {timeMeta.label}</span>
            <span style={{ color: "#475569" }}>·</span>
            <span>{weatherMeta.icon} {weatherMeta.label}</span>
            <span style={{ color: "#475569" }}>·</span>
            <span style={{ color: "#f59e0b", fontWeight: "bold" }}>Dia {scene.dayCount}</span>
          </span>
        )}

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "6px" }}>
          {(lobby.isPublic || isMestre || lobby.ownerUserId === user.id || user.isAdmin) && (
            <button onClick={() => void handleCopyInvite()} title="Copiar link de convite direto para esta sala" style={{ background: "#0f172a", color: "#60a5fa", border: "1px solid #1e40af", borderRadius: "7px", padding: "4px 8px", cursor: "pointer", fontSize: "11px", fontWeight: "bold" }}>
              🔗 Convite
            </button>
          )}
          <button onClick={toggleSound} title={soundOn ? "Silenciar efeitos sonoros" : "Ativar efeitos sonoros"} style={{ background: "#0f172a", color: soundOn ? "#f59e0b" : "#64748b", border: "1px solid #334155", borderRadius: "7px", padding: "4px 7px", cursor: "pointer", fontSize: "12px" }}>
            {soundOn ? "🔊" : "🔇"}
          </button>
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
            <button onClick={() => setSidebarOpen(v => !v)} title={sidebarOpen ? "Recolher painel lateral" : "Abrir painel lateral"} style={{ background: "#0f172a", color: "#cbd5e1", border: "1px solid #334155", borderRadius: "7px", padding: "4px 9px", cursor: "pointer", fontSize: "11px", fontWeight: "bold" }}>
              {sidebarOpen ? "Painel ▶" : "◀ Painel"}
            </button>
          )}
          <button onClick={onLeave} style={{ background: "transparent", color: "#94a3b8", border: "1px solid #334155", borderRadius: "7px", padding: "4px 9px", cursor: "pointer", fontSize: "12px" }}>Sair</button>
        </div>
      </div>

      {/* Abas no Mobile */}
      {!isDesktop && (
        <div style={{ display: "flex", background: "#1e293b", borderBottom: "1px solid #0f172a", flexShrink: 0, overflowX: "auto" }}>
          {MOBILE_TABS.map(([id, ico, label]) => (
            <button key={id} onClick={() => setTab(id)} style={{ flex: 1, minWidth: "58px", padding: "8px 2px", background: "none", border: "none", borderBottom: tab === id ? "3px solid #f59e0b" : "3px solid transparent", color: tab === id ? "#f59e0b" : "#64748b", cursor: "pointer", fontSize: "10px" }}>
              <div style={{ fontSize: "15px" }}>{ico}</div>
              <div style={{ fontWeight: tab === id ? "bold" : "normal" }}>{label}</div>
            </button>
          ))}
        </div>
      )}

      {/* Área Principal */}
      <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>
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
              isEsp={isEsp}
              lobbyName={lobby.name}
              members={members}
              onTriggerFileUpload={triggerFileUpload}
              onRequestClear={() => setConfirmClearOpen(true)}
            />
            <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={cv.loadImg} />
            <div
              ref={contRef}
              style={{ flex: 1, overflow: "hidden", background: "#0b0f19", position: "relative", touchAction: "none", cursor: canvasCursor }}
              onMouseDown={cv.onDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={cv.onUp}
              onMouseLeave={handleCanvasMouseLeave}
              onTouchStart={cv.onDown}
              onTouchMove={cv.onMove}
              onTouchEnd={cv.onUp}
            >
              <canvas ref={bgRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
              <canvas ref={drawRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
              <canvas ref={fgRef} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
              {isBrushTool && (
                <div
                  ref={cursorRingRef}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: `${brushRingDiameter}px`,
                    height: `${brushRingDiameter}px`,
                    borderRadius: "50%",
                    border: cv.tool === "pen"
                      ? `2px solid ${cv.color}`
                      : cv.tool === "eraser"
                        ? "2px dashed #f8fafc"
                        : "2px dashed #c084fc",
                    boxShadow: "0 0 0 1px rgba(0,0,0,0.85), inset 0 0 0 1px rgba(0,0,0,0.5)",
                    background: cv.tool === "eraser" ? "rgba(248, 250, 252, 0.08)" : "transparent",
                    pointerEvents: "none",
                    opacity: 0,
                    zIndex: 15,
                    willChange: "transform",
                  }}
                />
              )}
            </div>
          </div>
        )}

        {isDesktop && sidebarOpen && (
          <aside style={{ width: "390px", flexShrink: 0, background: "#0f172a", borderLeft: "1px solid #334155", display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div style={{ display: "flex", background: "#1e293b", borderBottom: "1px solid #334155", flexShrink: 0 }}>
              {SIDE_TABS.map(([id, ico, label]) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  style={{
                    flex: 1,
                    padding: "9px 2px",
                    background: "none",
                    border: "none",
                    borderBottom: effectiveSideTab === id ? "3px solid #f59e0b" : "3px solid transparent",
                    color: effectiveSideTab === id ? "#f59e0b" : "#94a3b8",
                    cursor: "pointer",
                    fontSize: "10px",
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

        {!isDesktop && !isCanvasVisible && (
          <div style={{ flex: 1, overflowY: "auto", padding: "14px", paddingBottom: "84px" }}>
            {renderPanelContent(tab)}
          </div>
        )}
      </div>

      {/* Chat & Log de Rolagens acessível em qualquer aba */}
      <GlobalRollLog
        rolls={rollChannel.rolls}
        hasNew={rollChannel.hasNew}
        onClear={rollChannel.clearRolls}
        onMarkRead={rollChannel.markRead}
        onSendChat={raw => rollChannel.sendChatCommand(raw, speakerName, { spectatorOnly: isEsp })}
        canClear={isMestre}
        canChat={!isEsp || allowSpectatorChat}
        isSpectator={isEsp}
        visible={true}
        bottomOffset={isCanvasVisible ? "78px" : "18px"}
      />

      {/* Modal de Handout em Tela Cheia */}
      {activeHandout && (
        <div
          onClick={() => setActiveHandout(null)}
          style={{ position: "fixed", inset: 0, zIndex: 9980, background: "rgba(2, 6, 23, 0.88)", backdropFilter: "blur(6px)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "24px", animation: "modalIn 0.2s ease-out" }}
        >
          <div onClick={e => e.stopPropagation()} style={{ maxWidth: "820px", maxHeight: "88vh", background: "#1e293b", border: "2px solid #f59e0b", borderRadius: "16px", overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 24px 60px rgba(0,0,0,0.8)" }}>
            <div style={{ padding: "12px 16px", background: "#0f172a", borderBottom: "1px solid #334155", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
              <div>
                <div style={{ color: "#f59e0b", fontFamily: "var(--font-display)", fontWeight: "bold", fontSize: "17px" }}>📜 {activeHandout.title}</div>
                <div style={{ fontSize: "11px", color: "#64748b" }}>Enviado por {activeHandout.sender}</div>
              </div>
              <button onClick={() => setActiveHandout(null)} style={{ background: "#334155", color: "#f8fafc", border: "none", borderRadius: "8px", padding: "6px 12px", fontWeight: "bold", cursor: "pointer", fontSize: "12px" }}>✕ Fechar</button>
            </div>
            <div style={{ padding: "14px", overflow: "auto", display: "flex", justifyContent: "center", background: "#0b1120" }}>
              <img src={activeHandout.imageUrl} alt={activeHandout.title} style={{ maxWidth: "100%", maxHeight: "72vh", borderRadius: "8px", objectFit: "contain" }} />
            </div>
          </div>
        </div>
      )}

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
