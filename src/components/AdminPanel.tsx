// src/components/AdminPanel.tsx
import { useState, useEffect, useCallback } from "react";
import type { AdminFeatureFlags, Lobby, User } from "../types";
import { supabase } from "../lib/supabase";
import { loadAdminFlags, saveAdminFlags } from "../utils/adminFlags";
import { sanitize } from "../utils/security";

interface ProfileRow {
  id: string;
  username: string;
  is_admin: boolean;
  created_at: string;
}

interface DiagnosticCheck {
  name: string;
  ok: boolean;
  detail: string;
  ms: number;
}

interface AdminPanelProps {
  user: User;
  lobbies: Lobby[];
  totalOnline: number;
  onEnterLobby: (l: Lobby) => void;
  onDeleteLobby: (id: string) => Promise<void>;
  onRefreshLobbies: () => Promise<void>;
}

export default function AdminPanel({
  user,
  lobbies,
  totalOnline,
  onEnterLobby,
  onDeleteLobby,
  onRefreshLobbies,
}: AdminPanelProps) {
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticCheck[]>([]);
  const [runningDiag, setRunningDiag] = useState(false);
  const [cleanupMsg, setCleanupMsg] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [flags, setFlags] = useState<AdminFeatureFlags>(() => loadAdminFlags());

  const fetchProfiles = useCallback(async () => {
    setLoadingProfiles(true);
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, is_admin, created_at")
        .order("created_at", { ascending: false });
      if (!error && data) {
        setProfiles(data as ProfileRow[]);
      }
    } catch (err) {
      console.warn("Erro ao carregar perfis no AdminPanel:", err);
    }
    setLoadingProfiles(false);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, username, is_admin, created_at")
          .order("created_at", { ascending: false });
        if (active && !error && data) {
          setProfiles(data as ProfileRow[]);
        }
      } catch (err) {
        console.warn("Erro ao carregar perfis no AdminPanel:", err);
      }
    })();
    return () => { active = false; };
  }, []);

  const toggleFlag = (key: keyof AdminFeatureFlags) => {
    const next = { ...flags, [key]: !flags[key] };
    setFlags(next);
    saveAdminFlags(next);
  };

  const runDiagnostics = async () => {
    setRunningDiag(true);
    const results: DiagnosticCheck[] = [];

    const measure = async (name: string, fn: () => Promise<string>) => {
      const t0 = performance.now();
      try {
        const detail = await fn();
        results.push({ name, ok: true, detail, ms: Math.round(performance.now() - t0) });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        results.push({ name, ok: false, detail: msg, ms: Math.round(performance.now() - t0) });
      }
    };

    await measure("Supabase Auth (JWT)", async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) throw new Error(error?.message || "Sem usuário autenticado");
      return `UID ${data.user.id.slice(0, 8)}… válido`;
    });

    await measure("Perfil & Permissão Admin", async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("username, is_admin")
        .eq("id", user.id)
        .single();
      if (error) throw new Error(error.message);
      if (!data.is_admin) throw new Error("Conta sem flag is_admin no banco");
      return `@${data.username} (is_admin = true)`;
    });

    await measure("RLS Lobbies & Members", async () => {
      const [{ count: lobCount, error: e1 }, { count: memCount, error: e2 }] = await Promise.all([
        supabase.from("lobbies").select("*", { count: "exact", head: true }),
        supabase.from("members").select("*", { count: "exact", head: true }),
      ]);
      if (e1) throw new Error(e1.message);
      if (e2) throw new Error(e2.message);
      return `${lobCount ?? 0} mesa(s), ${memCount ?? 0} registro(s) de presença`;
    });

    await measure("RLS Characters (fichas próprias)", async () => {
      const { count, error } = await supabase
        .from("characters")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user.id);
      if (error) throw new Error(error.message);
      return `${count ?? 0} personagem(ns) carregável(is)`;
    });

    await measure("Storage (canvas_images)", async () => {
      const { data, error } = await supabase.storage.from("canvas_images").list("", { limit: 10 });
      if (error) throw new Error(error.message);
      return `Bucket acessível (${data?.length ?? 0} item(ns) na raiz)`;
    });

    setDiagnostics(results);
    setRunningDiag(false);
  };

  const cleanupStaleMembers = async () => {
    setCleanupMsg("");
    try {
      const cutoff = Date.now() - 40_000;
      const { error } = await supabase.from("members").delete().lt("ts", cutoff);
      if (error) throw error;
      await onRefreshLobbies();
      setCleanupMsg("✅ Presenças fantasmas (>40s) removidas.");
    } catch {
      setCleanupMsg("⚠️ Não foi possível limpar presenças antigas.");
    }
  };

  const clearLocalTestCache = () => {
    sessionStorage.clear();
    localStorage.removeItem("rpg_cur");
    localStorage.removeItem("rpg_last_lobby");
    setCleanupMsg("✅ Cache local de dados e sala anterior limpo.");
  };

  return (
    <div style={{ display: "grid", gap: "16px" }}>
      {/* Cabeçalho e resumo */}
      <div style={{ background: "linear-gradient(135deg, rgba(168,85,247,0.16), rgba(245,158,11,0.12))", border: "1px solid rgba(168,85,247,0.35)", borderRadius: "12px", padding: "14px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
          <div>
            <div style={{ fontSize: "11px", color: "#c084fc", fontWeight: "bold", letterSpacing: "0.8px" }}>PAINEL ADMINISTRATIVO & QA</div>
            <div style={{ fontSize: "14px", color: "#e2e8f0", marginTop: "2px" }}>Acesso exclusivo de diagnóstico, testes e moderação</div>
          </div>
          <button
            onClick={() => { void fetchProfiles(); void onRefreshLobbies(); }}
            style={{ background: "#111827", color: "#c084fc", border: "1px solid rgba(168,85,247,0.4)", borderRadius: "8px", padding: "6px 10px", cursor: "pointer", fontSize: "12px", fontWeight: "bold" }}
          >
            ↺ Atualizar
          </button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
          <div style={{ background: "#0f172a", borderRadius: "8px", padding: "10px", textAlign: "center" }}>
            <div style={{ fontSize: "20px", fontWeight: "bold", color: "#c084fc" }}>{profiles.length}</div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Contas</div>
          </div>
          <div style={{ background: "#0f172a", borderRadius: "8px", padding: "10px", textAlign: "center" }}>
            <div style={{ fontSize: "20px", fontWeight: "bold", color: "#f59e0b" }}>{lobbies.length}</div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Mesas</div>
          </div>
          <div style={{ background: "#0f172a", borderRadius: "8px", padding: "10px", textAlign: "center" }}>
            <div style={{ fontSize: "20px", fontWeight: "bold", color: "#22c55e" }}>{totalOnline}</div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Online agora</div>
          </div>
        </div>
      </div>

      {/* Auto-diagnóstico */}
      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "14px", display: "grid", gap: "10px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
          <span style={{ fontSize: "12px", fontWeight: "bold", color: "#f59e0b", letterSpacing: "0.5px" }}>🧪 AUTO-DIAGNÓSTICO (SMOKE TEST)</span>
          <button
            onClick={() => void runDiagnostics()}
            disabled={runningDiag}
            style={{ background: "#a855f7", color: "#fff", border: "none", borderRadius: "8px", padding: "6px 12px", fontSize: "12px", fontWeight: "bold", cursor: runningDiag ? "wait" : "pointer" }}
          >
            {runningDiag ? "Testando..." : "Rodar Diagnóstico"}
          </button>
        </div>

        {diagnostics.length === 0 ? (
          <div style={{ fontSize: "12px", color: "#64748b" }}>
            Clique em <strong>Rodar Diagnóstico</strong> para verificar Auth, RLS, tabelas e Storage em tempo real.
          </div>
        ) : (
          <div style={{ display: "grid", gap: "6px" }}>
            {diagnostics.map(d => (
              <div key={d.name} style={{ display: "flex", alignItems: "center", gap: "8px", background: "#0f172a", borderRadius: "8px", padding: "8px 10px", borderLeft: `3px solid ${d.ok ? "#22c55e" : "#ef4444"}` }}>
                <span>{d.ok ? "✅" : "❌"}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "12px", fontWeight: "bold", color: "#e2e8f0" }}>{d.name}</div>
                  <div style={{ fontSize: "11px", color: d.ok ? "#94a3b8" : "#f87171" }}>{d.detail}</div>
                </div>
                <span style={{ fontSize: "11px", color: "#64748b", fontFamily: "monospace" }}>{d.ms}ms</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Flags experimentais e ferramentas QA */}
      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "14px", display: "grid", gap: "10px" }}>
        <div style={{ fontSize: "12px", fontWeight: "bold", color: "#f59e0b", letterSpacing: "0.5px" }}>⚗️ FERRAMENTAS DE TESTE NA MESA</div>

        <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0f172a", padding: "10px 12px", borderRadius: "8px", cursor: "pointer" }}>
          <div>
            <div style={{ fontSize: "13px", fontWeight: "bold", color: "#e2e8f0" }}>HUD de Telemetria no Canvas</div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Mostra FPS, zoom, traços, tokens e pings no canto superior direito</div>
          </div>
          <input type="checkbox" checked={flags.canvasTelemetry} onChange={() => toggleFlag("canvasTelemetry")} style={{ width: "16px", height: "16px", accentColor: "#a855f7" }} />
        </label>

        <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0f172a", padding: "10px 12px", borderRadius: "8px", cursor: "pointer" }}>
          <div>
            <div style={{ fontSize: "13px", fontWeight: "bold", color: "#e2e8f0" }}>Simulador QA (Rolagens & Pings)</div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Botões na mesa para simular rolagens normais, críticas, secretas e pings</div>
          </div>
          <input type="checkbox" checked={flags.qaSimulator} onChange={() => toggleFlag("qaSimulator")} style={{ width: "16px", height: "16px", accentColor: "#a855f7" }} />
        </label>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button onClick={() => void cleanupStaleMembers()} style={{ flex: 1, background: "#111827", color: "#f59e0b", border: "1px solid #334155", borderRadius: "8px", padding: "8px 10px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>
            🧹 Limpar Presenças Fantasmas
          </button>
          <button onClick={clearLocalTestCache} style={{ flex: 1, background: "#111827", color: "#94a3b8", border: "1px solid #334155", borderRadius: "8px", padding: "8px 10px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>
            🗑️ Limpar Cache Local
          </button>
        </div>

        {cleanupMsg && <div style={{ fontSize: "12px", color: "#94a3b8" }}>{cleanupMsg}</div>}
      </div>

      {/* Moderação de Mesas */}
      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "14px", display: "grid", gap: "8px" }}>
        <div style={{ fontSize: "12px", fontWeight: "bold", color: "#f59e0b", letterSpacing: "0.5px" }}>🗺️ MODERAÇÃO DE MESAS ({lobbies.length})</div>
        {lobbies.length === 0 ? (
          <div style={{ fontSize: "12px", color: "#64748b", textAlign: "center", padding: "10px" }}>Nenhuma mesa criada no momento.</div>
        ) : (
          lobbies.map(l => (
            <div key={l.id} style={{ display: "flex", alignItems: "center", gap: "8px", background: "#0f172a", borderRadius: "8px", padding: "8px 10px" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "13px", fontWeight: "bold", color: "#e2e8f0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {l.isPublic ? "🔓" : "🔒"} {sanitize(l.name)}
                </div>
                <div style={{ fontSize: "11px", color: "#64748b" }}>por {sanitize(l.ownerId)}</div>
              </div>
              {confirmDeleteId === l.id ? (
                <>
                  <button
                    onClick={async () => {
                      setConfirmDeleteId(null);
                      await onDeleteLobby(l.id);
                    }}
                    style={{ background: "#ef4444", color: "#fff", border: "none", borderRadius: "6px", padding: "5px 9px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
                  >
                    Sim
                  </button>
                  <button
                    onClick={() => setConfirmDeleteId(null)}
                    style={{ background: "#334155", color: "#e2e8f0", border: "none", borderRadius: "6px", padding: "5px 9px", fontSize: "11px", cursor: "pointer" }}
                  >
                    Não
                  </button>
                </>
              ) : (
                <>
                  <button onClick={() => onEnterLobby(l)} style={{ background: "#1e3a5f", color: "#60a5fa", border: "none", borderRadius: "6px", padding: "5px 10px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}>
                    Entrar
                  </button>
                  <button onClick={() => setConfirmDeleteId(l.id)} title="Apagar mesa" style={{ background: "#1c0a0a", color: "#ef4444", border: "1px solid #ef444444", borderRadius: "6px", padding: "5px 8px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}>
                    🗑️
                  </button>
                </>
              )}
            </div>
          ))
        )}
      </div>

      {/* Lista de Contas */}
      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "14px", display: "grid", gap: "8px" }}>
        <div style={{ fontSize: "12px", fontWeight: "bold", color: "#f59e0b", letterSpacing: "0.5px" }}>
          👥 CONTAS REGISTRADAS ({profiles.length}){loadingProfiles ? " ..." : ""}
        </div>
        {profiles.map(p => (
          <div key={p.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0f172a", borderRadius: "8px", padding: "8px 10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "13px", fontWeight: "bold", color: "#e2e8f0" }}>@{sanitize(p.username)}</span>
              {p.is_admin && (
                <span style={{ fontSize: "10px", fontWeight: "bold", padding: "2px 6px", borderRadius: "10px", background: "rgba(168,85,247,0.2)", color: "#c084fc", border: "1px solid rgba(168,85,247,0.4)" }}>
                  🛡️ ADMIN
                </span>
              )}
            </div>
            <span style={{ fontSize: "11px", color: "#64748b" }}>
              {new Date(p.created_at).toLocaleDateString("pt-BR")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
