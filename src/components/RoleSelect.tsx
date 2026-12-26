// src/components/RoleSelect.tsx
import { useState, useEffect } from "react";
import type { User, Lobby, Character, Member, Role, MemberRow } from "../types";
import { supabase } from "../lib/supabase"; 
import { I } from "../utils/constants";

interface RoleSelectProps {
  user: User; lobby: Lobby; chars: Character[];
  onJoin: (m: Member) => void; onCreateChar: () => void; onBack: () => void;
}

export default function RoleSelect({ user, lobby, chars, onJoin, onCreateChar, onBack }: RoleSelectProps) {
  const isLobbyOwner = lobby.ownerUserId === user.id;
  const canBeMestre = isLobbyOwner || user.isAdmin;
  const [role, setRole] = useState<Role>("jogador");
  const [selCharId, setSelCharId] = useState(chars[0]?.id || "");
  const effectiveCharId = selCharId && chars.some(c => c.id === selCharId) ? selCharId : (chars[0]?.id || "");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [masterActive, setMasterActive] = useState(false); // 🔮 Sentinela de Mestre Online

  // 🔮 Monitora se já existe mestre ativo no plano online antes de deixar entrar
  useEffect(() => {
    const checkActiveMaster = async () => {
      try {
        const { data } = await supabase
          .from("members")
          .select("*")
          .eq("lobby_id", lobby.id)
          .eq("role", "mestre");

        if (data && data.length > 0) {
          // Filtra se o mestre deu sinal de vida nos últimos 40s e não sou eu mesmo
          const active = (data as MemberRow[]).some((m) => (Date.now() - m.ts < 40000) && m.username !== user.username);
          setMasterActive(active);
          setRole(active || !canBeMestre ? "jogador" : (isLobbyOwner ? "mestre" : "jogador"));
        } else {
          setRole(canBeMestre && isLobbyOwner ? "mestre" : "jogador");
        }
      } catch {
        setRole(canBeMestre && isLobbyOwner ? "mestre" : "jogador");
      }
    };
    checkActiveMaster();
  }, [lobby.id, isLobbyOwner, canBeMestre, user.username]);

  const handleConfirm = async () => {
    setErr("");
    if (role === "mestre" && !canBeMestre) {
      setErr("Apenas o dono da mesa ou um Administrador pode assumir o papel de Mestre.");
      return;
    }
    if (role === "mestre" && masterActive) {
      setErr("O Trono do Mestre já está ocupado nesta sessão.");
      return;
    }
    if (role === "jogador" && !effectiveCharId) {
      setErr("Você precisa selecionar ou forjar um personagem para jogar.");
      return;
    }
    setLoading(true);

    try {
      const timestamp = Date.now();
      
      const memberData = {
        lobby_id: lobby.id,
        user_id: user.id,
        username: user.username,
        role: role,
        char_id: role === "jogador" ? effectiveCharId : null,
        ts: timestamp
      };

      const { error } = await supabase
        .from("members")
        .upsert(memberData);

      if (error) throw error;

      const localMember: Member = {
        lobbyId: lobby.id,
        username: user.username,
        role: role,
        charId: role === "jogador" ? effectiveCharId : null,
        ts: timestamp
      };
      
      await window.storage.set("rpg_cur", JSON.stringify(localMember));

      // 🛡️ CORREÇÃO INJETADA AQUI: Salva a estrutura do Lobby para sobreviver ao F5!
      await window.storage.set(`rpg_lob:${lobby.id}`, JSON.stringify(lobby));

      onJoin(localMember);
    } catch {
      setErr("Erro ao registrar presença no salão da mesa.");
    }
    setLoading(false);
  };

  return (
    <div style={{ minHeight: "100vh", background: "#0f172a", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px", fontFamily: "'Segoe UI',sans-serif" }}>
      <div style={{ width: "100%", maxWidth: "420px", background: "#1e293b", borderRadius: "14px", padding: "24px", display: "grid", gap: "16px" }}>
        
        <div>
          <button onClick={onBack} style={{ background: "transparent", color: "#64748b", border: "none", cursor: "pointer", fontSize: "14px", padding: 0 }}>← Mudar de Mesa</button>
          <h2 style={{ color: "#f59e0b", margin: "8px 0 2px", fontFamily: "Georgia", fontSize: "24px" }}>Escolha seu Papel</h2>
          <p style={{ color: "#94a3b8", margin: 0, fontSize: "14px" }}>Mesa ativa: <strong style={{ color: "#e2e8f0" }}>{lobby.name}</strong></p>
        </div>

        {err && <div style={{ color: "#f87171", fontSize: "13px", padding: "10px", background: "#1c0a0a", borderRadius: "6px" }}>⚠️ {err}</div>}

        <div>
          <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold", display: "block", marginBottom: "6px" }}>PAPEL NA MESA</label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
            <button
              onClick={() => canBeMestre && !masterActive && setRole("mestre")}
              disabled={!canBeMestre || masterActive}
              title={!canBeMestre ? "Apenas o dono da mesa ou Admin pode ser Mestre" : masterActive ? "Já há um Mestre ativo" : "Entrar como Mestre"}
              style={{ padding: "10px 4px", borderRadius: "8px", border: "none", background: role === "mestre" ? "#f59e0b" : "#111827", color: role === "mestre" ? "#111" : (!canBeMestre || masterActive) ? "#374151" : "#64748b", fontWeight: "bold", cursor: (!canBeMestre || masterActive) ? "not-allowed" : "pointer", fontSize: "12px", transition: "all .15s", opacity: (!canBeMestre || masterActive) ? 0.4 : 1 }}
            >
              👑 Mestre
            </button>
            <button onClick={() => setRole("jogador")} style={{ padding: "10px 4px", borderRadius: "8px", border: "none", background: role === "jogador" ? "#3b82f6" : "#111827", color: role === "jogador" ? "#fff" : "#64748b", fontWeight: "bold", cursor: "pointer", fontSize: "12px", transition: "all .15s" }}>
              ⚔️ Jogador
            </button>
            <button onClick={() => setRole("espectador")} style={{ padding: "10px 4px", borderRadius: "8px", border: "none", background: role === "espectador" ? "#a855f7" : "#111827", color: role === "espectador" ? "#fff" : "#64748b", fontWeight: "bold", cursor: "pointer", fontSize: "12px", transition: "all .15s" }}>
              👁️ Assistir
            </button>
          </div>
          {!canBeMestre && (
            <div style={{ color: "#94a3b8", fontSize: "11px", marginTop: "6px", fontStyle: "italic" }}>
              *Apenas o criador da mesa ({lobby.ownerId}) ou um Administrador pode assumir como Mestre.
            </div>
          )}
          {canBeMestre && masterActive && (
            <div style={{ color: "#ef4444", fontSize: "11px", marginTop: "6px", fontStyle: "italic" }}>
              *Já existe um Mestre comandando esta mesa atualmente.
            </div>
          )}
        </div>

        {role === "mestre" && !isLobbyOwner && user.isAdmin && (
          <div style={{ background: "rgba(168,85,247,0.16)", border: "1px solid rgba(168,85,247,0.45)", borderRadius: "8px", padding: "10px", fontSize: "12px", color: "#e9d5ff", lineHeight: "1.5" }}>
            🛡️ <strong>Permissão de Administrador:</strong> Você está assumindo como Mestre em uma mesa criada por <strong>{lobby.ownerId}</strong>.
          </div>
        )}

        {role === "jogador" && (
          <div style={{ display: "grid", gap: "8px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>SELECIONAR HERÓI</label>
              <button onClick={onCreateChar} style={{ background: "transparent", color: "#22c55e", border: "none", cursor: "pointer", fontSize: "12px", fontWeight: "bold", padding: 0 }}>➕ Novo Herói</button>
            </div>
            
            {chars.length === 0 ? (
              <div style={{ background: "#111827", border: "1px dashed #374151", borderRadius: "8px", padding: "16px", textAlign: "center" }}>
                <div style={{ fontSize: "13px", color: "#64748b", marginBottom: "8px" }}>Você não possui nenhum personagem para jogar.</div>
                <button onClick={onCreateChar} style={{ background: "#22c55e", color: "#111", border: "none", borderRadius: "6px", padding: "6px 12px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>Forjar Primeiro Herói</button>
              </div>
            ) : (
              <select style={I} value={effectiveCharId} onChange={e => setSelCharId(e.target.value)}>
                {chars.map(c => (
                  <option key={c.id} value={c.id} style={{ background: "#111827" }}>
                    {c.name} (Nv. {c.nivel} - {c.classe || "Sem Classe"})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {role === "espectador" && (
          <p style={{ color: "#64748b", fontSize: "12px", margin: 0, textAlign: "center", fontStyle: "italic" }}>
            Você entrará no plano etéreo. Poderá assistir aos mapas, tokens e rolagens de dados, mas sem interagir diretamente na lona de jogo.
          </p>
        )}

        <button onClick={handleConfirm} disabled={loading || (role === "jogador" && chars.length === 0)} style={{ background: role === "mestre" ? "#f59e0b" : role === "jogador" ? "#3b82f6" : "#a855f7", color: role === "mestre" ? "#111" : "#fff", border: "none", borderRadius: "8px", padding: "12px", fontSize: "15px", fontWeight: "bold", cursor: (loading || (role === "jogador" && chars.length === 0)) ? "not-allowed" : "pointer", marginTop: "8px", transition: "all .2s" }}>
          {loading ? "Abrindo fenda dimensional..." : "⚔️ Confirmar Entrada"}
        </button>

      </div>
    </div>
  );
}