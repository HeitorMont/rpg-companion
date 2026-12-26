// src/components/AccountPanel.tsx
import { useState, useRef } from "react";
import type { ChangeEvent, KeyboardEvent, MouseEvent } from "react";
import type { User } from "../types";
import { supabase } from "../lib/supabase";
import { I } from "../utils/constants";
import { validatePassword } from "../utils/security";
import { isSoundEnabled, setSoundEnabled, playRollSound } from "../utils/soundFx";
import { useToast } from "../hooks/useToast";

interface AccountPanelProps {
  user: User;
  charsCount: number;
  myLobbiesCount: number;
  onUpdateUser: (next: User) => void;
  onLogout: () => void;
}

export default function AccountPanel({
  user,
  charsCount,
  myLobbiesCount,
  onUpdateUser,
  onLogout,
}: AccountPanelProps) {
  const { showToast } = useToast();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [savingPw, setSavingPw] = useState(false);

  const checkCapsLock = (e: KeyboardEvent<HTMLInputElement> | MouseEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === "function") {
      setCapsLockOn(e.getModifierState("CapsLock"));
    }
  };
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const avatarFileRef = useRef<HTMLInputElement | null>(null);

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setUploadingAvatar(true);
    try {
      const ext = file.name.split(".").pop() || "png";
      const filePath = `profiles/${user.id}_${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("canvas_images").upload(filePath, file, { upsert: true });
      if (upErr) throw upErr;

      const { data } = supabase.storage.from("canvas_images").getPublicUrl(filePath);
      const { error: dbErr } = await supabase
        .from("profiles")
        .update({ avatar_url: data.publicUrl })
        .eq("id", user.id);
      if (dbErr) throw dbErr;

      onUpdateUser({ ...user, avatarUrl: data.publicUrl });
      showToast("Foto de perfil atualizada!", "success");
    } catch {
      showToast("Não foi possível atualizar a foto de perfil.", "error");
    }
    setUploadingAvatar(false);
  };

  const handleChangePassword = async () => {
    const check = validatePassword(newPassword);
    if (!check.ok) {
      showToast(check.message || "Senha inválida.", "warning");
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast("As senhas não coincidem.", "warning");
      return;
    }

    setSavingPw(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      showToast("Senha alterada com sucesso!", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao atualizar a senha.";
      showToast(msg, "error");
    }
    setSavingPw(false);
  };

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) playRollSound();
    showToast(next ? "🔊 Efeitos sonoros ativados" : "🔇 Efeitos sonoros desativados", "info");
  };

  const handleClearCache = () => {
    sessionStorage.clear();
    localStorage.removeItem("rpg_cur");
    localStorage.removeItem("rpg_last_lobby");
    showToast("Cache local de sessão/dados limpo!", "success");
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "16px", alignItems: "start" }}>
      {/* Card de Perfil */}
      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "18px", display: "grid", gap: "14px" }}>
        <h3 style={{ color: "#f59e0b", margin: 0, fontSize: "16px" }}>🧙‍♂️ Meu Perfil</h3>

        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            onClick={() => avatarFileRef.current?.click()}
            title="Clique para trocar sua foto de perfil"
            style={{ width: "68px", height: "68px", borderRadius: "16px", background: "#0f172a", border: "2px dashed #475569", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}
          >
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt={user.username} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              <span style={{ fontSize: "28px" }}>{uploadingAvatar ? "⏳" : "🧙‍♂️"}</span>
            )}
          </div>
          <input ref={avatarFileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={e => void handleAvatarUpload(e)} />

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "18px", fontWeight: "bold", color: "#f8fafc" }}>@{user.username}</span>
              {user.isAdmin && (
                <span style={{ fontSize: "10px", fontWeight: "bold", padding: "2px 7px", borderRadius: "10px", background: "rgba(168,85,247,0.2)", color: "#c084fc", border: "1px solid rgba(168,85,247,0.45)" }}>
                  🛡️ ADMIN
                </span>
              )}
            </div>
            <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "3px" }}>
              {user.isAdmin ? "Administrador & QA" : "Aventureiro autenticado"}
            </div>
            <button
              type="button"
              onClick={() => avatarFileRef.current?.click()}
              disabled={uploadingAvatar}
              style={{ marginTop: "6px", background: "#0f172a", color: "#60a5fa", border: "1px solid #1e40af", borderRadius: "7px", padding: "4px 10px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
            >
              {uploadingAvatar ? "Enviando..." : "📷 Alterar foto"}
            </button>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
          <div style={{ background: "#0f172a", borderRadius: "10px", padding: "10px", textAlign: "center" }}>
            <div style={{ fontSize: "20px", fontWeight: "bold", color: "#f59e0b" }}>{myLobbiesCount}</div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Mesas criadas</div>
          </div>
          <div style={{ background: "#0f172a", borderRadius: "10px", padding: "10px", textAlign: "center" }}>
            <div style={{ fontSize: "20px", fontWeight: "bold", color: "#60a5fa" }}>{charsCount}</div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Heróis na Armaria</div>
          </div>
        </div>

        {/* Preferências */}
        <div style={{ borderTop: "1px solid #334155", paddingTop: "12px", display: "grid", gap: "8px" }}>
          <div style={{ fontSize: "11px", fontWeight: "bold", color: "#94a3b8", letterSpacing: "0.5px" }}>PREFERÊNCIAS</div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0f172a", padding: "10px 12px", borderRadius: "9px" }}>
            <div>
              <div style={{ fontSize: "13px", fontWeight: "bold", color: "#e2e8f0" }}>{soundOn ? "🔊" : "🔇"} Efeitos Sonoros</div>
              <div style={{ fontSize: "11px", color: "#64748b" }}>Dados, críticos, pings e aviso de turno</div>
            </div>
            <button type="button" onClick={handleToggleSound} style={{ background: soundOn ? "#22c55e" : "#334155", color: soundOn ? "#111" : "#cbd5e1", border: "none", borderRadius: "14px", padding: "4px 12px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}>
              {soundOn ? "ATIVADO" : "MUDO"}
            </button>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" onClick={handleClearCache} style={{ flex: 1, background: "#0f172a", color: "#cbd5e1", border: "1px solid #334155", borderRadius: "8px", padding: "8px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>
              🧹 Limpar Cache Local
            </button>
            <button type="button" onClick={onLogout} style={{ background: "#1c0a0a", color: "#f87171", border: "1px solid #ef444455", borderRadius: "8px", padding: "8px 14px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>
              🚪 Sair da Conta
            </button>
          </div>
        </div>
      </div>

      {/* Card de Segurança / Trocar Senha */}
      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "18px", display: "grid", gap: "12px" }}>
        <h3 style={{ color: "#f59e0b", margin: 0, fontSize: "16px" }}>🔐 Segurança & Senha</h3>
        <p style={{ fontSize: "12px", color: "#94a3b8", margin: 0, lineHeight: 1.5 }}>
          Sua autenticação usa <strong>Supabase Auth</strong> com criptografia no servidor e sessões assinadas (JWT). Você pode trocar sua senha a qualquer momento abaixo:
        </p>

        <div>
          <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold", display: "block", marginBottom: "5px" }}>NOVA SENHA</label>
          <input
            type="password"
            style={I}
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
            placeholder="Mínimo de 6 caracteres"
            autoComplete="new-password"
            maxLength={72}
            onMouseDown={checkCapsLock}
            onKeyUp={checkCapsLock}
            onKeyDown={checkCapsLock}
          />
        </div>

        <div>
          <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold", display: "block", marginBottom: "5px" }}>CONFIRMAR NOVA SENHA</label>
          <input
            type="password"
            style={I}
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
            placeholder="Repita a nova senha"
            autoComplete="new-password"
            maxLength={72}
            onMouseDown={checkCapsLock}
            onKeyUp={checkCapsLock}
            onKeyDown={e => {
              checkCapsLock(e);
              if (e.key === "Enter") void handleChangePassword();
            }}
          />
          {capsLockOn && (
            <div style={{ color: "#fbbf24", fontSize: "11px", fontWeight: "bold", marginTop: "6px", padding: "5px 8px", background: "rgba(245, 158, 11, 0.12)", border: "1px solid rgba(245, 158, 11, 0.35)", borderRadius: "6px", display: "flex", alignItems: "center", gap: "5px" }}>
              <span>⇪</span>
              <span>Caps Lock ativado</span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleChangePassword()}
          disabled={savingPw}
          style={{ background: "#f59e0b", color: "#111", border: "none", borderRadius: "8px", padding: "10px", fontSize: "14px", fontWeight: "bold", cursor: savingPw ? "wait" : "pointer" }}
        >
          {savingPw ? "Atualizando..." : "🔐 Atualizar Senha"}
        </button>
      </div>
    </div>
  );
}
