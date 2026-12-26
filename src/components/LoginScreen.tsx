// src/components/LoginScreen.tsx
import { useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import type { User } from "../types";
import { supabase } from "../lib/supabase";
import { I } from "../utils/constants";
import {
  usernameToAuthEmail,
  checkRateLimit,
  recordFailedAttempt,
  clearAttempts,
  remainingAttempts,
  formatLockout,
  validateUsername,
  validatePassword,
} from "../utils/security";

interface LoginScreenProps {
  onLogin: (user: User) => void;
}

type ScreenMode = "login" | "register" | "success";

const MAX_ATTEMPTS = 5;

export default function LoginScreen({ onLogin }: LoginScreenProps) {
  const [mode, setMode] = useState<ScreenMode>("login");
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [confirmP, setConfirmP] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [createdUser, setCreatedUser] = useState<User | null>(null);

  const checkCapsLock = (e: KeyboardEvent<HTMLInputElement> | MouseEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === "function") {
      setCapsLockOn(e.getModifierState("CapsLock"));
    }
  };

  const clearForm = () => {
    setU("");
    setP("");
    setConfirmP("");
    setErr("");
    setShowPw(false);
    setCreatedUser(null);
  };

  // ── Login via Supabase Auth ───────────────────────────────────────────────

  const handleLogin = async () => {
    setErr("");
    const username = u.trim().toLowerCase();
    if (!username || !p) {
      setErr("Preencha todos os campos.");
      return;
    }

    const blockedMs = checkRateLimit(username);
    if (blockedMs !== null) {
      setErr(`Muitas tentativas. Aguarde ${formatLockout(blockedMs)}.`);
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: usernameToAuthEmail(username),
        password: p,
      });

      if (error || !data.user) {
        recordFailedAttempt(username);
        const left = remainingAttempts(username);
        if (error?.message?.toLowerCase().includes("email not confirmed")) {
          setErr("Confirmação de e-mail ativa no Supabase. Desative 'Confirm email' no Dashboard.");
        } else {
          setErr(
            left > 0
              ? `Credenciais inválidas. ${left} tentativa(s) restante(s).`
              : "Conta bloqueada por 5 minutos após excesso de tentativas.",
          );
        }
        setLoading(false);
        return;
      }

      // Busca o nome de usuário, avatar e papel admin no perfil (ou garante fallback)
      const { data: profile } = await supabase
        .from("profiles")
        .select("username, is_admin, avatar_url")
        .eq("id", data.user.id)
        .maybeSingle();

      const resolvedUsername = profile?.username || username;
      if (!profile) {
        await supabase.from("profiles").upsert({ id: data.user.id, username: resolvedUsername });
      }

      clearAttempts(username);
      onLogin({
        id: data.user.id,
        username: resolvedUsername,
        isAdmin: Boolean(profile?.is_admin),
        avatarUrl: (profile?.avatar_url as string | undefined) || "",
      });
    } catch {
      setErr("Erro de conexão com o servidor.");
    }

    setLoading(false);
  };

  // ── Registro via Supabase Auth ────────────────────────────────────────────

  const handleRegister = async () => {
    setErr("");

    const username = u.trim().toLowerCase();

    const uvr = validateUsername(u);
    if (!uvr.ok) { setErr(uvr.message!); return; }

    const pvr = validatePassword(p);
    if (!pvr.ok) { setErr(pvr.message!); return; }

    if (p !== confirmP) { setErr("As senhas informadas não coincidem."); return; }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: usernameToAuthEmail(username),
        password: p,
        options: {
          data: { username },
        },
      });

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes("already registered") || msg.includes("already exists") || msg.includes("duplicate")) {
          setErr("Usuário já existe. Escolha outro nome.");
        } else if (msg.includes("password")) {
          setErr("A senha deve ter pelo menos 6 caracteres.");
        } else {
          setErr(`Erro ao criar conta: ${error.message}`);
        }
        setLoading(false);
        return;
      }

      // Supabase retorna identities vazio quando o e-mail já está registrado (anti-enumeração)
      if (data.user && data.user.identities && data.user.identities.length === 0) {
        setErr("Usuário já existe. Escolha outro nome.");
        setLoading(false);
        return;
      }

      if (data.session && data.user) {
        setCreatedUser({ id: data.user.id, username, isAdmin: false });
      } else {
        setCreatedUser(null);
      }

      setMode("success");
      setP("");
      setConfirmP("");
      setErr("");
    } catch {
      setErr("Erro ao criar a conta no servidor.");
    }

    setLoading(false);
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div style={{ minHeight: "100vh", background: "#0f172a", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
      <div style={{ width: "100%", maxWidth: "370px" }}>

        <div style={{ textAlign: "center", marginBottom: "28px" }}>
          <div style={{ fontSize: "56px", marginBottom: "8px" }}>🎲</div>
          <h1 style={{ color: "#f59e0b", fontFamily: "Georgia", fontSize: "28px", margin: 0 }}>RPG Companion</h1>
          <p style={{ color: "#64748b", margin: "8px 0 0", fontSize: "14px" }}>Mesa Digital para Mestres e Jogadores</p>
        </div>

        {/* JANELA 1: LOGIN */}
        {mode === "login" && (
          <div style={{ background: "#1e293b", borderRadius: "14px", padding: "24px", display: "grid", gap: "14px" }}>
            <h2 style={{ color: "#f59e0b", margin: "0 0 2px", fontSize: "18px", fontFamily: "Georgia" }}>Entrar na Sessão</h2>
            <div>
              <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold", display: "block", marginBottom: "5px" }}>USUÁRIO</label>
              <input
                style={{ ...I, fontSize: "15px", padding: "10px 12px" }}
                value={u}
                onChange={e => setU(e.target.value)}
                placeholder="Seu nome de usuário"
                autoComplete="username"
                maxLength={20}
              />
            </div>
            <div>
              <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold", display: "block", marginBottom: "5px" }}>SENHA</label>
              <div style={{ position: "relative" }}>
                <input
                  type={showPw ? "text" : "password"}
                  style={{ ...I, fontSize: "15px", padding: "10px 38px 10px 12px" }}
                  value={p}
                  onChange={e => setP(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  maxLength={72}
                  onMouseDown={checkCapsLock}
                  onKeyUp={checkCapsLock}
                  onKeyDown={e => {
                    checkCapsLock(e);
                    if (e.key === "Enter") void handleLogin();
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  title={showPw ? "Ocultar senha" : "Mostrar senha"}
                  style={{ position: "absolute", right: "8px", top: "50%", transform: "translateY(-50%)", background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "15px", padding: "2px 4px", lineHeight: 1 }}
                >
                  {showPw ? "🙈" : "👁️"}
                </button>
              </div>
              {capsLockOn && (
                <div style={{ color: "#fbbf24", fontSize: "11px", fontWeight: "bold", marginTop: "6px", padding: "5px 8px", background: "rgba(245, 158, 11, 0.12)", border: "1px solid rgba(245, 158, 11, 0.35)", borderRadius: "6px", display: "flex", alignItems: "center", gap: "5px" }}>
                  <span>⇪</span>
                  <span>Caps Lock ativado</span>
                </div>
              )}
            </div>

            {u.trim() && !err && (() => {
              const rem = remainingAttempts(u.trim().toLowerCase());
              return rem < MAX_ATTEMPTS && rem > 0 ? (
                <div style={{ color: "#f59e0b", fontSize: "12px", padding: "6px 10px", background: "#1c1200", borderRadius: "6px" }}>
                  ⚠️ {rem} tentativa(s) antes do bloqueio temporário.
                </div>
              ) : null;
            })()}

            {err && (
              <div style={{ color: "#f87171", fontSize: "13px", padding: "8px 10px", background: "#1c0a0a", borderRadius: "6px" }}>
                ⚠️ {err}
              </div>
            )}

            <button
              onClick={handleLogin}
              disabled={loading}
              style={{ background: "#f59e0b", color: "#111", border: "none", borderRadius: "8px", padding: "12px", fontSize: "15px", fontWeight: "bold", cursor: loading ? "wait" : "pointer", boxShadow: "0 4px 14px #f59e0b44" }}
            >
              {loading ? "Entrando..." : "Entrar"}
            </button>

            <div style={{ textAlign: "center", borderTop: "1px solid #334155", paddingTop: "14px", marginTop: "4px" }}>
              <button
                onClick={() => { setMode("register"); clearForm(); }}
                style={{ background: "transparent", color: "#60a5fa", border: "none", cursor: "pointer", fontSize: "14px", fontWeight: "bold" }}
              >
                Não tem uma conta? Forjar nova conta
              </button>
            </div>
          </div>
        )}

        {/* JANELA 2: REGISTRO */}
        {mode === "register" && (
          <div style={{ background: "#1e293b", borderRadius: "14px", padding: "24px", display: "grid", gap: "14px" }}>
            <h2 style={{ color: "#f59e0b", margin: "0 0 2px", fontSize: "18px", fontFamily: "Georgia" }}>Forjar Nova Conta</h2>
            <div>
              <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold", display: "block", marginBottom: "5px" }}>NOME DE USUÁRIO</label>
              <input
                style={{ ...I, fontSize: "15px", padding: "10px 12px" }}
                value={u}
                onChange={e => setU(e.target.value)}
                placeholder="3–20 caracteres, letras e números"
                autoComplete="username"
                maxLength={20}
              />
            </div>
            <div>
              <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold", display: "block", marginBottom: "5px" }}>SENHA MÁGICA</label>
              <div style={{ position: "relative" }}>
                <input
                  type={showPw ? "text" : "password"}
                  style={{ ...I, fontSize: "15px", padding: "10px 38px 10px 12px" }}
                  value={p}
                  onChange={e => setP(e.target.value)}
                  placeholder="Mínimo de 6 caracteres"
                  autoComplete="new-password"
                  maxLength={72}
                  onMouseDown={checkCapsLock}
                  onKeyUp={checkCapsLock}
                  onKeyDown={checkCapsLock}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  title={showPw ? "Ocultar senha" : "Mostrar senha"}
                  style={{ position: "absolute", right: "8px", top: "50%", transform: "translateY(-50%)", background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "15px", padding: "2px 4px", lineHeight: 1 }}
                >
                  {showPw ? "🙈" : "👁️"}
                </button>
              </div>
            </div>
            <div>
              <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold", display: "block", marginBottom: "5px" }}>CONFIRMAR SENHA</label>
              <input
                type={showPw ? "text" : "password"}
                style={{ ...I, fontSize: "15px", padding: "10px 12px" }}
                value={confirmP}
                onChange={e => setConfirmP(e.target.value)}
                placeholder="Repita a senha para validação"
                autoComplete="new-password"
                maxLength={72}
                onMouseDown={checkCapsLock}
                onKeyUp={checkCapsLock}
                onKeyDown={e => {
                  checkCapsLock(e);
                  if (e.key === "Enter") void handleRegister();
                }}
              />
              {capsLockOn && (
                <div style={{ color: "#fbbf24", fontSize: "11px", fontWeight: "bold", marginTop: "6px", padding: "5px 8px", background: "rgba(245, 158, 11, 0.12)", border: "1px solid rgba(245, 158, 11, 0.35)", borderRadius: "6px", display: "flex", alignItems: "center", gap: "5px" }}>
                  <span>⇪</span>
                  <span>Caps Lock ativado</span>
                </div>
              )}
            </div>

            {err && (
              <div style={{ color: "#f87171", fontSize: "13px", padding: "8px 10px", background: "#1c0a0a", borderRadius: "6px" }}>
                ⚠️ {err}
              </div>
            )}

            <button
              onClick={handleRegister}
              disabled={loading}
              style={{ background: "#22c55e", color: "#111", border: "none", borderRadius: "8px", padding: "12px", fontSize: "15px", fontWeight: "bold", cursor: loading ? "wait" : "pointer", boxShadow: "0 4px 14px #22c55e44" }}
            >
              {loading ? "Gravando no banco..." : "⚔️ Confirmar Criação"}
            </button>

            <button
              onClick={() => { setMode("login"); clearForm(); }}
              style={{ background: "transparent", color: "#64748b", border: "1px solid #374151", borderRadius: "8px", padding: "12px", fontSize: "14px", cursor: "pointer" }}
            >
              Cancelar e Voltar
            </button>
          </div>
        )}

        {/* JANELA 3: SUCESSO */}
        {mode === "success" && (
          <div style={{ background: "#1e293b", borderRadius: "14px", padding: "24px", display: "grid", gap: "14px", textAlign: "center" }}>
            <div style={{ fontSize: "48px" }}>✨</div>
            <h2 style={{ color: "#22c55e", margin: 0, fontSize: "20px", fontFamily: "Georgia" }}>Aventureiro Registrado!</h2>
            <p style={{ color: "#94a3b8", fontSize: "14px", margin: "4px 0 12px", lineHeight: "1.6" }}>
              As crônicas da taverna foram salvas na nuvem. O usuário{" "}
              <strong style={{ color: "#e2e8f0" }}>{createdUser?.username || u.trim().toLowerCase()}</strong> está pronto para iniciar sua jornada.
            </p>
            <button
              onClick={() => {
                if (createdUser) {
                  onLogin(createdUser);
                } else {
                  setMode("login");
                  clearForm();
                }
              }}
              style={{ background: "#f59e0b", color: "#111", border: "none", borderRadius: "8px", padding: "12px", fontSize: "15px", fontWeight: "bold", cursor: "pointer", boxShadow: "0 4px 14px #f59e0b44" }}
            >
              {createdUser ? "Entrar na Taverna →" : "Avançar para o Login →"}
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
