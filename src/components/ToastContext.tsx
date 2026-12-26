// src/components/ToastContext.tsx
import { useState, useCallback, useEffect } from "react";
import type { ReactNode } from "react";
import { ToastContext } from "../hooks/useToast";
import type { ToastVariant } from "../hooks/useToast";

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

const VARIANT_STYLES: Record<ToastVariant, { bg: string; border: string; color: string; icon: string }> = {
  info: { bg: "rgba(30, 58, 95, 0.96)", border: "#3b82f6", color: "#dbeafe", icon: "ℹ️" },
  success: { bg: "rgba(20, 83, 45, 0.96)", border: "#22c55e", color: "#dcfce7", icon: "✅" },
  warning: { bg: "rgba(66, 32, 6, 0.96)", border: "#f59e0b", color: "#fef3c7", icon: "⚠️" },
  error: { bg: "rgba(69, 10, 10, 0.96)", border: "#ef4444", color: "#fee2e2", icon: "❌" },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, variant: ToastVariant = "info") => {
    const id = Date.now() + Math.floor(Math.random() * 10000);
    setToasts(prev => [...prev.slice(-3), { id, message, variant }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3600);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toasts.length > 0 && (
        <div
          style={{
            position: "fixed",
            bottom: "18px",
            right: "18px",
            zIndex: 9999,
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            maxWidth: "340px",
            pointerEvents: "none",
          }}
        >
          {toasts.map(t => {
            const st = VARIANT_STYLES[t.variant];
            return (
              <div
                key={t.id}
                onClick={() => setToasts(prev => prev.filter(x => x.id !== t.id))}
                style={{
                  pointerEvents: "auto",
                  background: st.bg,
                  border: `1px solid ${st.border}`,
                  color: st.color,
                  borderRadius: "10px",
                  padding: "10px 14px",
                  fontSize: "13px",
                  fontWeight: 500,
                  boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  cursor: "pointer",
                  animation: "toastIn 0.2s ease-out",
                }}
              >
                <span>{st.icon}</span>
                <span style={{ lineHeight: 1.4 }}>{t.message}</span>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirmar",
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      onClick={onCancel}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9990,
        background: "rgba(2, 6, 23, 0.78)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "380px",
          background: "#1e293b",
          border: `1px solid ${danger ? "#ef444466" : "#f59e0b66"}`,
          borderRadius: "14px",
          padding: "20px",
          boxShadow: "0 20px 40px rgba(0,0,0,0.65)",
          animation: "modalIn 0.16s ease-out",
          display: "grid",
          gap: "12px",
        }}
      >
        <h3 style={{ color: danger ? "#f87171" : "#f59e0b", margin: 0, fontSize: "18px" }}>{title}</h3>
        <p style={{ color: "#cbd5e1", fontSize: "14px", lineHeight: 1.55, margin: 0 }}>{message}</p>
        <div style={{ display: "flex", gap: "8px", marginTop: "6px" }}>
          <button
            type="button"
            onClick={onCancel}
            style={{ flex: 1, background: "#334155", color: "#e2e8f0", border: "none", borderRadius: "8px", padding: "10px", fontWeight: "bold", cursor: "pointer", fontSize: "13px" }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            style={{ flex: 1, background: danger ? "#ef4444" : "#f59e0b", color: danger ? "#fff" : "#111", border: "none", borderRadius: "8px", padding: "10px", fontWeight: "bold", cursor: "pointer", fontSize: "13px" }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
