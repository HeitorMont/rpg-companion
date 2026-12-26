// src/components/GlobalRollLog.tsx
import { useState } from "react";
import type { RollBroadcast } from "../types";
import { useToast } from "../hooks/useToast";

interface GlobalRollLogProps {
  rolls: RollBroadcast[];
  hasNew: boolean;
  onClear: () => void;
  onMarkRead: () => void;
  onSendChat?: (rawText: string) => { ok: boolean; info?: string };
  canClear?: boolean;
  canChat?: boolean;
  isSpectator?: boolean;
  visible?: boolean;
  bottomOffset?: string;
}

export default function GlobalRollLog({
  rolls,
  hasNew,
  onClear,
  onMarkRead,
  onSendChat,
  canClear = false,
  canChat = true,
  isSpectator = false,
  visible = true,
  bottomOffset = "82px",
}: GlobalRollLogProps) {
  const { showToast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [chatText, setChatText] = useState("");

  const toggleOpen = () => {
    const next = !isOpen;
    setIsOpen(next);
    if (next) onMarkRead();
  };

  const submitChat = () => {
    if (!onSendChat || !chatText.trim()) return;
    const res = onSendChat(chatText);
    if (!res.ok && res.info) {
      showToast(res.info, "warning");
      return;
    }
    setChatText("");
  };

  if (!visible) return null;

  return (
    <div
      style={{
        position: "fixed",
        left: "16px",
        bottom: bottomOffset,
        zIndex: 60,
        display: "flex",
        flexDirection: "column-reverse",
        gap: "8px",
        pointerEvents: "none",
      }}
    >
      <button
        onClick={toggleOpen}
        style={{
          pointerEvents: "auto",
          background: "#1e3a5f",
          color: "#60a5fa",
          border: "1px solid #2563eb",
          borderRadius: "10px",
          padding: "8px 14px",
          cursor: "pointer",
          fontSize: "12px",
          fontWeight: "bold",
          boxShadow: "0 4px 14px rgba(0,0,0,0.45)",
          display: "flex",
          alignItems: "center",
          gap: "6px",
          width: "fit-content",
          position: "relative",
          userSelect: "none",
        }}
      >
        💬 {isOpen ? "Ocultar Chat & Dados" : `Chat & Dados${rolls.length ? ` (${rolls.length})` : ""}`}

        {!isOpen && hasNew && (
          <span
            style={{
              position: "absolute",
              top: "-3px",
              right: "-3px",
              background: "#ef4444",
              width: "10px",
              height: "10px",
              borderRadius: "50%",
              boxShadow: "0 0 8px #ef4444",
              animation: "pulseNotification 1.2s infinite",
            }}
          />
        )}
      </button>

      {isOpen && (
        <div
          style={{
            pointerEvents: "auto",
            width: "min(350px, calc(100vw - 32px))",
            background: "rgba(15, 23, 42, 0.97)",
            border: "1px solid #334155",
            borderRadius: "12px",
            boxShadow: "0 14px 28px rgba(0,0,0,0.65)",
            backdropFilter: "blur(10px)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            animation: "slideUpFade 0.2s ease-out",
          }}
        >
          <div style={{ background: "#0b1120", padding: "10px 14px", borderBottom: "1px solid #1f2937", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: "#f59e0b", fontSize: "11px", fontWeight: "bold", letterSpacing: "0.5px" }}>
              📜 CHAT & LOG DE ROLAGENS ({rolls.length})
            </span>
            {canClear && rolls.length > 0 && (
              <button
                onClick={onClear}
                title="Limpar histórico de rolagens da sala"
                style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "11px" }}
              >
                Limpar histórico
              </button>
            )}
          </div>

          <div style={{ padding: "10px", maxHeight: "300px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px" }}>
            {rolls.length === 0 ? (
              <div style={{ textAlign: "center", color: "#64748b", fontSize: "12px", padding: "16px 8px" }}>
                Use o chat abaixo para falar, rolar (<code>/r 2d6+3</code>) ou sussurrar (<code>/w mestre ...</code>).
              </div>
            ) : (
              rolls.map((r, idx) => {
                if (r.entryKind === "chat" || r.entryKind === "whisper") {
                  const isWhisper = r.entryKind === "whisper";
                  return (
                    <div
                      key={r.id || idx}
                      style={{
                        background: isWhisper ? "rgba(88, 28, 135, 0.28)" : "rgba(30, 41, 59, 0.45)",
                        border: isWhisper ? "1px solid #7c3aed" : "1px solid #1e293b",
                        borderLeft: isWhisper ? "4px solid #c084fc" : "4px solid #64748b",
                        borderRadius: "8px",
                        padding: "7px 11px",
                        display: "grid",
                        gap: "3px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#94a3b8" }}>
                        <strong style={{ color: isWhisper ? "#e9d5ff" : "#f8fafc" }}>{r.charName}</strong>
                        {isWhisper && (
                          <span style={{ color: "#c084fc", fontWeight: "bold", fontSize: "10px" }}>
                            🤫 SUSSURRO → {r.whisperTo}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "13px", color: "#e2e8f0", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                        {r.message}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={r.id || idx}
                    style={{
                      background: r.isSecret ? "rgba(88, 28, 135, 0.22)" : "rgba(30, 41, 59, 0.55)",
                      border: r.isSecret ? "1px solid #5b21b6" : "1px solid #1e293b",
                      borderLeft: r.isCrit ? "4px solid #fde047" : r.isCritFail ? "4px solid #ef4444" : r.isSecret ? "4px solid #a855f7" : "4px solid #3b82f6",
                      borderRadius: "8px",
                      padding: "8px 12px",
                      color: "#e2e8f0",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <div style={{ fontSize: "11px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.4px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <div>
                        <strong style={{ color: "#fff" }}>{r.charName}</strong>
                        {r.attr && <span style={{ fontSize: "10px", color: "#60a5fa", marginLeft: "4px" }}>• {r.attr}</span>}
                      </div>
                      <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                        {r.advMode === "advantage" && <span style={{ color: "#4ade80", fontWeight: "bold", fontSize: "10px" }}>▲ VANT</span>}
                        {r.advMode === "disadvantage" && <span style={{ color: "#fb923c", fontWeight: "bold", fontSize: "10px" }}>▼ DESV</span>}
                        {r.isSecret && <span style={{ color: "#c084fc", fontWeight: "bold", fontSize: "10px" }}>🕵️ SECRETA</span>}
                        {r.isCrit && <span style={{ color: "#fde047", fontWeight: "bold", fontSize: "10px" }}>⭐ CRÍTICO</span>}
                        {r.isCritFail && <span style={{ color: "#fca5a5", fontWeight: "bold", fontSize: "10px" }}>💀 FALHA</span>}
                      </div>
                    </div>

                    {r.skillName && (
                      <div style={{ fontSize: "11px", color: "#c084fc", fontWeight: "bold" }}>
                        ⚡ {r.skillName}
                      </div>
                    )}

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px", fontSize: "12px", fontFamily: "monospace" }}>
                        <span style={{ color: "#cbd5e1" }}>{r.dice}</span>
                        {r.res && r.res.length > 0 && (
                          <span style={{ color: "#64748b" }}>[{r.res.join(",")}]</span>
                        )}
                        {typeof r.droppedRoll === "number" && (
                          <span style={{ color: "#475569", textDecoration: "line-through", fontSize: "11px" }}>({r.droppedRoll})</span>
                        )}
                        {r.bpd ? <span style={{ color: r.bpd >= 0 ? "#4ade80" : "#fca5a5" }}>({r.bpd >= 0 ? "+" : ""}{r.bpd}/d)</span> : null}
                        {r.fb ? <span style={{ color: r.fb >= 0 ? "#a855f7" : "#fca5a5" }}>({r.fb >= 0 ? "+" : ""}{r.fb}F)</span> : null}
                      </div>

                      <div style={{ fontSize: "20px", fontWeight: "bold", color: r.isCrit ? "#fde047" : r.isCritFail ? "#fca5a5" : "#fff" }}>
                        {r.total}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {onSendChat && canChat ? (
            <div style={{ borderTop: "1px solid #1f2937", padding: "8px", background: "#0b1120", display: "flex", gap: "6px" }}>
              <input
                value={chatText}
                onChange={e => setChatText(e.target.value)}
                onKeyDown={e => e.key === "Enter" && submitChat()}
                placeholder={isSpectator ? "Falar no chat como espectador..." : "Falar, /r 2d6+3 ou /w mestre ..."}
                style={{ flex: 1, background: "#111827", border: "1px solid #334155", borderRadius: "8px", padding: "6px 10px", color: "#e2e8f0", fontSize: "12px" }}
              />
              <button
                type="button"
                onClick={submitChat}
                style={{ background: "#f59e0b", color: "#111", border: "none", borderRadius: "8px", padding: "6px 11px", fontWeight: "bold", fontSize: "12px", cursor: "pointer" }}
              >
                ➤
              </button>
            </div>
          ) : isSpectator ? (
            <div style={{ borderTop: "1px solid #1f2937", padding: "8px 12px", background: "#0b1120", color: "#64748b", fontSize: "11px", textAlign: "center" }}>
              👁️ Modo espectador — chat silenciado pelo Mestre
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
