// src/components/CombatTracker.tsx
import { useState, useEffect, useRef, useCallback, memo } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { Character, Combatant, CombatState, Member, RollBroadcast } from "../types";
import { supabase } from "../lib/supabase";
import { I, CONDITIONS, getAttrBonus, getHpBarColor, calcBarPct } from "../utils/constants";
import { useToast } from "../hooks/useToast";
import { playTurnSound } from "../utils/soundFx";

const mkId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

const EMPTY_COMBAT: CombatState = {
  entries: [],
  turnIndex: 0,
  round: 1,
  active: false,
};

interface CombatTrackerProps {
  lobbyId: string;
  isMestre: boolean;
  isEsp?: boolean;
  username: string;
  activeChar: Character | null | undefined;
  members: Member[];
  onSendRoll: (payload: RollBroadcast) => void;
}

const sortEntries = (entries: Combatant[]): Combatant[] =>
  [...entries].sort((a, b) => b.init - a.init || a.name.localeCompare(b.name, "pt-BR"));

const CombatTracker = memo(function CombatTracker({
  lobbyId,
  isMestre,
  isEsp = false,
  username,
  activeChar,
  members,
  onSendRoll,
}: CombatTrackerProps) {
  const { showToast } = useToast();
  const [combat, setCombat] = useState<CombatState>(EMPTY_COMBAT);
  const [newName, setNewName] = useState("");
  const [newInit, setNewInit] = useState("10");
  const [newIsNpc, setNewIsNpc] = useState(true);
  const [newHp, setNewHp] = useState("20");

  const channelRef = useRef<RealtimeChannel | null>(null);
  const combatRef = useRef<CombatState>(EMPTY_COMBAT);

  useEffect(() => {
    combatRef.current = combat;
  }, [combat]);

  const persistCombat = useCallback((next: CombatState) => {
    setCombat(next);
    combatRef.current = next;
    if (channelRef.current) {
      void channelRef.current.send({ type: "broadcast", event: "combat_sync", payload: next });
    }
    void supabase
      .from("combat_state")
      .upsert({
        lobby_id: lobbyId,
        entries: next.entries,
        turn_index: next.turnIndex,
        round: next.round,
        active: next.active,
        ts: Date.now(),
      })
      .then(({ error }) => {
        if (error) console.error("Erro ao salvar combate:", error);
      });
  }, [lobbyId]);

  // Hidrata estado inicial do banco
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data } = await supabase
          .from("combat_state")
          .select("entries, turn_index, round, active")
          .eq("lobby_id", lobbyId)
          .maybeSingle();
        if (!alive || !data) return;
        setCombat({
          entries: (data.entries as Combatant[] | null) ?? [],
          turnIndex: data.turn_index ?? 0,
          round: data.round ?? 1,
          active: Boolean(data.active),
        });
      } catch (err) {
        console.warn("Erro ao carregar estado de combate:", err);
      }
    })();
    return () => { alive = false; };
  }, [lobbyId]);

  // Sincronização em tempo real + iniciativa enviada por jogadores
  useEffect(() => {
    const canal = supabase.channel(`mesa_combat_${lobbyId}`);

    canal.on("broadcast", { event: "combat_sync" }, (msg) => {
      const next = msg.payload as CombatState | undefined;
      if (!next) return;
      if (next.active && next.entries[next.turnIndex]?.ownerUsername === username) {
        playTurnSound();
      }
      setCombat(next);
    });

    if (isMestre) {
      canal.on("broadcast", { event: "player_init" }, (msg) => {
        const incoming = msg.payload as { name: string; init: number; ownerUsername: string; charId?: string | null } | undefined;
        if (!incoming) return;
        const cur = combatRef.current;
        const existing = cur.entries.find(e => e.ownerUsername === incoming.ownerUsername && !e.isNpc);
        const updatedEntries = existing
          ? cur.entries.map(e => (e.id === existing.id ? { ...e, name: incoming.name, init: incoming.init } : e))
          : [...cur.entries, { id: mkId(), name: incoming.name, init: incoming.init, isNpc: false, ownerUsername: incoming.ownerUsername, charId: incoming.charId }];
        persistCombat({ ...cur, entries: sortEntries(updatedEntries) });
      });
    }

    canal.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        channelRef.current = canal;
      }
    });

    return () => {
      channelRef.current = null;
      void supabase.removeChannel(canal);
    };
  }, [lobbyId, isMestre, persistCombat, username]);

  const handleAddCombatant = () => {
    const name = newName.trim();
    if (!name) return;
    const init = parseInt(newInit, 10) || 0;
    const hpVal = parseInt(newHp, 10) || 0;
    const entry: Combatant = {
      id: mkId(),
      name,
      init,
      isNpc: newIsNpc,
      ...(newIsNpc && hpVal > 0 ? { hp: hpVal, hpMax: hpVal } : {}),
    };
    const nextEntries = sortEntries([...combat.entries, entry]);
    persistCombat({ ...combat, entries: nextEntries });
    setNewName("");
  };

  const handleImportParty = async () => {
    const playerMembers = members.filter(m => m.role === "jogador");
    if (playerMembers.length === 0) {
      showToast("Nenhum jogador conectado para importar.", "warning");
      return;
    }

    const charIds = playerMembers.map(m => m.charId).filter((id): id is string => Boolean(id));
    const charMap = new Map<string, Character>();
    if (charIds.length > 0) {
      const { data } = await supabase.from("characters").select("*").in("id", charIds);
      if (data) {
        for (const row of data) {
          charMap.set(row.id as string, {
            id: row.id as string,
            owner: row.owner as string,
            name: row.name as string,
            classe: (row.classe as string) ?? "",
            raca: (row.raca as string) ?? "",
            nivel: (row.nivel as number) ?? 1,
            hp: (row.hp as number) ?? 10,
            hpMax: (row.hp_max as number) ?? 10,
            vigor: (row.vigor as number) ?? 0,
            vigorMax: (row.vigor_max as number) ?? 0,
            bonuses: row.bonuses,
            skills: row.skills ?? [],
            notes: (row.notes as string) ?? "",
          });
        }
      }
    }

    const updated = [...combat.entries];
    let added = 0;
    for (const m of playerMembers) {
      if (updated.some(e => e.ownerUsername === m.username && !e.isNpc)) continue;
      const ch = m.charId ? charMap.get(m.charId) : undefined;
      const des = ch ? getAttrBonus(ch.bonuses, "des") : 0;
      const roll = Math.floor(Math.random() * 20) + 1 + des;
      updated.push({
        id: mkId(),
        name: ch?.name || m.username,
        init: roll,
        isNpc: false,
        ownerUsername: m.username,
        charId: m.charId,
      });
      added++;
    }

    if (added === 0) {
      showToast("Todos os jogadores online já estão na iniciativa.", "info");
      return;
    }

    persistCombat({ ...combat, entries: sortEntries(updated) });
    showToast(`${added} jogador(es) importado(s) para a iniciativa!`, "success");
  };

  const handlePlayerRollInitiative = () => {
    const des = activeChar ? getAttrBonus(activeChar.bonuses, "des") : 0;
    const d20 = Math.floor(Math.random() * 20) + 1;
    const total = d20 + des;
    const charName = activeChar?.name || username;

    onSendRoll({
      id: Date.now(),
      charName,
      dice: "1d20",
      res: [d20],
      attr: "DES",
      skillName: "Iniciativa",
      total,
      bpd: des,
      fb: 0,
      isCrit: d20 === 20,
      isCritFail: d20 === 1,
      isSecret: false,
    });

    if (channelRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: "player_init",
        payload: { name: charName, init: total, ownerUsername: username, charId: activeChar?.id ?? null },
      });
    }

    showToast(`🎲 Iniciativa de ${charName}: ${total} (d20=${d20}${des >= 0 ? `+${des}` : des})`, "success");
  };

  const nextTurn = () => {
    if (combat.entries.length === 0) return;
    if (!combat.active) {
      persistCombat({ ...combat, active: true, turnIndex: 0, round: 1 });
      return;
    }
    const nextIdx = (combat.turnIndex + 1) % combat.entries.length;
    const nextRound = nextIdx === 0 ? combat.round + 1 : combat.round;
    persistCombat({ ...combat, turnIndex: nextIdx, round: nextRound });
  };

  const prevTurn = () => {
    if (combat.entries.length === 0 || !combat.active) return;
    const prevIdx = combat.turnIndex === 0 ? combat.entries.length - 1 : combat.turnIndex - 1;
    const prevRound = combat.turnIndex === 0 ? Math.max(1, combat.round - 1) : combat.round;
    persistCombat({ ...combat, turnIndex: prevIdx, round: prevRound });
  };

  const updateNpcHp = (id: string, delta: number) => {
    const nextEntries = combat.entries.map(e => {
      if (e.id !== id || typeof e.hp !== "number" || typeof e.hpMax !== "number") return e;
      return { ...e, hp: Math.max(0, Math.min(e.hpMax, e.hp + delta)) };
    });
    persistCombat({ ...combat, entries: nextEntries });
  };

  const removeEntry = (id: string) => {
    const nextEntries = combat.entries.filter(e => e.id !== id);
    const safeIdx = nextEntries.length === 0 ? 0 : Math.min(combat.turnIndex, nextEntries.length - 1);
    persistCombat({
      ...combat,
      entries: nextEntries,
      turnIndex: safeIdx,
      active: nextEntries.length > 0 ? combat.active : false,
    });
  };

  const toggleCombatantCondition = (entryId: string, condId: string) => {
    const nextEntries = combat.entries.map(e => {
      if (e.id !== entryId) return e;
      const list = e.conditions ?? [];
      const next = list.includes(condId) ? list.filter(x => x !== condId) : [...list, condId];
      return { ...e, conditions: next };
    });
    persistCombat({ ...combat, entries: nextEntries });
  };

  const resetCombat = () => {
    persistCombat(EMPTY_COMBAT);
    showToast("Combate encerrado e iniciativa limpa.", "info");
  };

  return (
    <div style={{ maxWidth: "480px", margin: "0 auto", display: "grid", gap: "12px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
        <div>
          <h2 style={{ color: "#f59e0b", margin: 0, fontSize: "18px" }}>⚔️ Iniciativa & Turnos</h2>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
            {combat.active ? `Combate ativo · Rodada ${combat.round}` : "Aguardando início do combate"}
          </div>
        </div>
        {!isMestre && !isEsp && (
          <button
            type="button"
            onClick={handlePlayerRollInitiative}
            style={{ background: "#f59e0b", color: "#111", border: "none", borderRadius: "8px", padding: "8px 12px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}
          >
            🎲 Rolar Iniciativa
          </button>
        )}
      </div>

      {/* Controles do Mestre */}
      {isMestre && (
        <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "12px", display: "grid", gap: "10px" }}>
          <div style={{ display: "flex", gap: "6px" }}>
            <button type="button" onClick={prevTurn} disabled={!combat.active || combat.entries.length === 0} style={{ background: "#0f172a", color: "#94a3b8", border: "1px solid #334155", borderRadius: "8px", padding: "8px 10px", fontSize: "12px", fontWeight: "bold", cursor: combat.active ? "pointer" : "not-allowed", opacity: combat.active ? 1 : 0.45 }}>
              ← Anterior
            </button>
            <button type="button" onClick={nextTurn} disabled={combat.entries.length === 0} style={{ flex: 1, background: combat.entries.length ? "#f59e0b" : "#334155", color: combat.entries.length ? "#111" : "#64748b", border: "none", borderRadius: "8px", padding: "8px 12px", fontSize: "13px", fontWeight: "bold", cursor: combat.entries.length ? "pointer" : "not-allowed" }}>
              {combat.active ? "Próximo Turno →" : "▶️ Iniciar Combate"}
            </button>
            <button type="button" onClick={resetCombat} disabled={combat.entries.length === 0} title="Encerrar e limpar combate" style={{ background: "#1c0a0a", color: "#f87171", border: "1px solid #ef444444", borderRadius: "8px", padding: "8px 10px", fontSize: "12px", fontWeight: "bold", cursor: combat.entries.length ? "pointer" : "not-allowed", opacity: combat.entries.length ? 1 : 0.45 }}>
              🗑️
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 68px", gap: "6px" }}>
            <input
              style={{ ...I, fontSize: "13px", padding: "7px 10px" }}
              value={newName}
              onChange={e => setNewName(e.target.value)}
              placeholder="Nome (ex: Goblin Arqueiro)"
              onKeyDown={e => e.key === "Enter" && handleAddCombatant()}
            />
            <input
              type="number"
              style={{ ...I, fontSize: "13px", padding: "7px 8px", textAlign: "center" }}
              value={newInit}
              onChange={e => setNewInit(e.target.value)}
              placeholder="Inic."
              title="Valor de Iniciativa"
            />
          </div>

          <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "12px", color: "#cbd5e1", cursor: "pointer" }}>
              <input type="checkbox" checked={newIsNpc} onChange={e => setNewIsNpc(e.target.checked)} style={{ accentColor: "#ef4444" }} />
              NPC/Monstro
            </label>
            {newIsNpc && (
              <input
                type="number"
                style={{ ...I, width: "76px", fontSize: "12px", padding: "5px 8px" }}
                value={newHp}
                onChange={e => setNewHp(e.target.value)}
                placeholder="HP"
                title="HP Secreto do NPC (só Mestre vê)"
              />
            )}
            <button type="button" onClick={handleAddCombatant} style={{ marginLeft: "auto", background: "#22c55e", color: "#111", border: "none", borderRadius: "7px", padding: "6px 12px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>
              ➕ Adicionar
            </button>
            <button type="button" onClick={() => void handleImportParty()} style={{ background: "#1e3a5f", color: "#60a5fa", border: "1px solid #1e40af", borderRadius: "7px", padding: "6px 10px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}>
              👥 Importar Grupo
            </button>
          </div>
        </div>
      )}

      {/* Lista de Ordem de Iniciativa */}
      <div style={{ display: "grid", gap: "8px" }}>
        {combat.entries.length === 0 ? (
          <div style={{ textAlign: "center", padding: "32px 16px", background: "#1e293b", borderRadius: "12px", border: "1px dashed #334155", color: "#64748b", fontSize: "13px" }}>
            <div style={{ fontSize: "30px", marginBottom: "6px" }}>⚔️</div>
            Nenhum combatente na ordem ainda.
          </div>
        ) : (
          combat.entries.map((entry, idx) => {
            const isCurrent = combat.active && idx === combat.turnIndex;
            const showNpcHp = isMestre && entry.isNpc && typeof entry.hp === "number" && typeof entry.hpMax === "number" && entry.hpMax > 0;

            return (
              <div
                key={entry.id}
                style={{
                  background: isCurrent ? "rgba(245,158,11,0.14)" : "#1e293b",
                  border: `1.5px solid ${isCurrent ? "#f59e0b" : "#334155"}`,
                  borderRadius: "10px",
                  padding: "10px 12px",
                  boxShadow: isCurrent ? "0 0 16px rgba(245,158,11,0.22)" : "none",
                  display: "grid",
                  gap: "6px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <div style={{ minWidth: "34px", height: "34px", borderRadius: "8px", background: isCurrent ? "#f59e0b" : "#0f172a", color: isCurrent ? "#111" : "#f59e0b", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "bold", fontSize: "14px" }}>
                    {entry.init}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <span style={{ fontWeight: "bold", fontSize: "14px", color: "#f8fafc" }}>
                        {entry.isNpc ? "👹" : "⚔️"} {entry.name}
                      </span>
                      {isCurrent && (
                        <span style={{ fontSize: "10px", fontWeight: "bold", padding: "2px 7px", borderRadius: "10px", background: "#f59e0b", color: "#111" }}>
                          TURNO ATUAL
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "11px", color: "#64748b" }}>
                      {entry.isNpc ? "NPC / Inimigo" : `Jogador (${entry.ownerUsername || "mesa"})`}
                    </div>
                  </div>
                  {isMestre && (
                    <button type="button" onClick={() => removeEntry(entry.id)} style={{ background: "transparent", border: "none", color: "#64748b", cursor: "pointer", fontSize: "15px" }}>
                      ✕
                    </button>
                  )}
                </div>

                {showNpcHp && (
                  <div style={{ background: "#0f172a", borderRadius: "8px", padding: "6px 8px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" }}>
                      <span style={{ fontSize: "11px", color: "#f87171", fontWeight: "bold" }}>
                        🕵️ HP Secreto: {entry.hp}/{entry.hpMax}
                      </span>
                      <div style={{ display: "flex", gap: "3px" }}>
                        {[-5, -1, 1, 5].map(d => (
                          <button key={d} type="button" onClick={() => updateNpcHp(entry.id, d)} style={{ background: "#1e293b", border: "1px solid #334155", color: d < 0 ? "#f87171" : "#4ade80", borderRadius: "4px", padding: "1px 6px", fontSize: "10px", fontWeight: "bold", cursor: "pointer" }}>
                            {d > 0 ? `+${d}` : d}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div style={{ background: "#1e293b", borderRadius: "4px", height: "5px" }}>
                      <div style={{ background: getHpBarColor(entry.hp!, entry.hpMax!), width: `${calcBarPct(entry.hp!, entry.hpMax!)}%`, height: "100%", borderRadius: "4px" }} />
                    </div>
                  </div>
                )}

                {/* Condições do combatente */}
                {(isMestre || (entry.conditions && entry.conditions.length > 0)) && (
                  <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", alignItems: "center" }}>
                    {CONDITIONS.filter(cond => isMestre || (entry.conditions ?? []).includes(cond.id)).map(cond => {
                      const active = (entry.conditions ?? []).includes(cond.id);
                      if (!isMestre && !active) return null;
                      return (
                        <button
                          key={cond.id}
                          type="button"
                          disabled={!isMestre}
                          title={cond.label}
                          onClick={() => isMestre && toggleCombatantCondition(entry.id, cond.id)}
                          style={{
                            background: active ? `${cond.color}26` : "#0f172a",
                            color: active ? cond.color : "#475569",
                            border: `1px solid ${active ? cond.color : "#1e293b"}`,
                            borderRadius: "10px",
                            padding: "1px 6px",
                            fontSize: "10px",
                            fontWeight: active ? "bold" : "normal",
                            cursor: isMestre ? "pointer" : "default",
                          }}
                        >
                          {cond.icon}{active ? ` ${cond.label}` : ""}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});

export default CombatTracker;
