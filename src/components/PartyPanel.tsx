// src/components/PartyPanel.tsx
import { useState, useEffect, useCallback, memo } from "react";
import type { Bonuses, Character, CharacterRow, Member } from "../types";
import { supabase } from "../lib/supabase";
import { CONDITIONS, bc, calcBarPct, getAttrBonus, getHpBarColor, getResourceMeta } from "../utils/constants";
import { getSystemPreset } from "../utils/rpgSystems";
import { SkillPanel } from "./DiceRoller";

const DEFAULT_BONUSES: Bonuses = {
  for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0, sob: 0, sor: 0, fe: 0, resourceName: "Vigor",
};

interface PartyPanelProps {
  members: Member[];
  onSpawnCharToken?: (char: Character) => void;
}

const mapRow = (c: CharacterRow): Character => ({
  id: c.id,
  owner: c.owner,
  name: c.name,
  systemName: c.system_name || "Sistema Próprio",
  classe: c.classe ?? "",
  raca: c.raca ?? "",
  nivel: c.nivel ?? 1,
  hp: c.hp ?? 10,
  hpMax: c.hp_max ?? 10,
  vigor: c.vigor ?? 0,
  vigorMax: c.vigor_max ?? 0,
  bonuses: { ...DEFAULT_BONUSES, ...(c.bonuses || {}) },
  skills: c.skills ?? [],
  notes: c.notes ?? "",
  avatarUrl: c.avatar_url ?? "",
  inventory: c.inventory ?? [],
  gold: c.gold ?? 0,
  conditions: c.conditions ?? [],
});

const PartyPanel = memo(function PartyPanel({ members, onSpawnCharToken }: PartyPanelProps) {
  const [partyChars, setPartyChars] = useState<Character[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const playerCharIds = members
    .filter(m => m.role === "jogador" && m.charId)
    .map(m => m.charId as string);
  const idsKey = [...new Set(playerCharIds)].sort().join(",");

  const fetchParty = useCallback(async () => {
    const ids = idsKey ? idsKey.split(",") : [];
    if (ids.length === 0) {
      setPartyChars([]);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.from("characters").select("*").in("id", ids);
      if (!error && data) {
        setPartyChars((data as CharacterRow[]).map(mapRow));
      }
    } catch (err) {
      console.warn("Erro ao carregar fichas do grupo:", err);
    }
    setLoading(false);
  }, [idsKey]);

  useEffect(() => {
    let active = true;
    const ids = idsKey ? idsKey.split(",") : [];
    if (ids.length === 0) return;

    (async () => {
      try {
        const { data, error } = await supabase.from("characters").select("*").in("id", ids);
        if (!active || error || !data) return;
        setPartyChars((data as CharacterRow[]).map(mapRow));
      } catch (err) {
        console.warn("Erro ao carregar fichas do grupo:", err);
      }
    })();
    const iv = setInterval(() => { void fetchParty(); }, 10_000);
    return () => { active = false; clearInterval(iv); };
  }, [idsKey, fetchParty]);

  const displayedChars = idsKey ? partyChars : [];

  return (
    <div style={{ maxWidth: "480px", margin: "0 auto", display: "grid", gap: "12px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h2 style={{ color: "#f59e0b", margin: 0, fontSize: "18px" }}>📜 Fichas do Grupo</h2>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
            Jogadores conectados nesta mesa ({displayedChars.length})
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchParty()}
          style={{ background: "#1e293b", color: "#f59e0b", border: "1px solid #334155", borderRadius: "8px", padding: "6px 10px", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }}
        >
          {loading ? "..." : "↺ Atualizar"}
        </button>
      </div>

      {displayedChars.length === 0 ? (
        <div style={{ textAlign: "center", padding: "32px 16px", background: "#1e293b", borderRadius: "12px", border: "1px dashed #334155", color: "#64748b", fontSize: "13px" }}>
          <div style={{ fontSize: "32px", marginBottom: "6px" }}>🛡️</div>
          Nenhum jogador com ficha ativa conectado nesta sala ainda.
        </div>
      ) : (
        displayedChars.map(c => {
          const preset = getSystemPreset(c.systemName);
          const resMeta = getResourceMeta(c.bonuses);
          const isExp = expandedId === c.id;
          const activeConds = CONDITIONS.filter(cond => (c.conditions ?? []).includes(cond.id));

          return (
            <div key={c.id} style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "12px", display: "grid", gap: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                  {c.avatarUrl && (
                    <img src={c.avatarUrl} alt={c.name} style={{ width: "40px", height: "40px", borderRadius: "9px", objectFit: "cover", border: "1px solid #475569", flexShrink: 0 }} />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <span style={{ fontWeight: "bold", fontSize: "15px", color: "#f8fafc" }}>{c.name}</span>
                      <span style={{ background: "#0f172a", borderRadius: "10px", padding: "1px 7px", fontSize: "11px", color: "#f59e0b" }}>Nv.{c.nivel}</span>
                      {c.systemName && c.systemName !== "Sistema Próprio" && (
                        <span style={{ background: `${preset.accentColor}20`, border: `1px solid ${preset.accentColor}44`, borderRadius: "10px", padding: "1px 6px", fontSize: "10px", color: preset.accentColor, fontWeight: "bold" }}>
                          {preset.shortBadge}
                        </span>
                      )}
                      {c.classe && <span style={{ fontSize: "12px", color: "#94a3b8" }}>{c.classe}</span>}
                      {preset.hasDefense && typeof c.bonuses.ca === "number" && (
                        <span style={{ fontSize: "10px", color: "#93c5fd", fontWeight: "bold" }}>🛡️ {preset.defenseLabel} {c.bonuses.ca}</span>
                      )}
                      {preset.hasSpeed && c.bonuses.speed && (
                        <span style={{ fontSize: "10px", color: "#6ee7b7", fontWeight: "bold" }}>🏃 {c.bonuses.speed}</span>
                      )}
                    </div>
                    <div style={{ fontSize: "11px", color: "#64748b" }}>
                      @{c.owner}{c.raca ? ` · ${c.raca}` : ""}{(c.gold ?? 0) > 0 ? ` · 🪙 ${c.gold}` : ""}
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                  {onSpawnCharToken && c.avatarUrl && (
                    <button
                      type="button"
                      title="Jogar avatar como token controlável no mapa"
                      onClick={() => onSpawnCharToken(c)}
                      style={{ background: "#1e3a5f", color: "#60a5fa", border: "1px solid #2563eb", borderRadius: "7px", padding: "4px 8px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
                    >
                      ♟️ Mapa
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExp ? null : c.id)}
                    style={{ background: "#0f172a", color: "#94a3b8", border: "1px solid #334155", borderRadius: "7px", padding: "4px 8px", fontSize: "11px", cursor: "pointer" }}
                  >
                    {isExp ? "▲" : "▼"}
                  </button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: c.vigorMax > 0 ? "1fr 1fr" : "1fr", gap: "8px" }}>
                <div>
                  <div style={{ fontSize: "11px", color: "#cbd5e1", marginBottom: "3px" }}>❤️ {c.hp}/{c.hpMax}</div>
                  <div style={{ background: "#0f172a", borderRadius: "4px", height: "6px" }}>
                    <div style={{ background: getHpBarColor(c.hp, c.hpMax), width: `${calcBarPct(c.hp, c.hpMax)}%`, height: "100%", borderRadius: "4px" }} />
                  </div>
                </div>
                {c.vigorMax > 0 && (
                  <div>
                    <div style={{ fontSize: "11px", color: "#cbd5e1", marginBottom: "3px" }}>{resMeta.icon} {c.vigor}/{c.vigorMax}</div>
                    <div style={{ background: "#0f172a", borderRadius: "4px", height: "6px" }}>
                      <div style={{ background: resMeta.color, width: `${calcBarPct(c.vigor, c.vigorMax)}%`, height: "100%", borderRadius: "4px" }} />
                    </div>
                  </div>
                )}
              </div>

              {activeConds.length > 0 && (
                <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                  {activeConds.map(cond => (
                    <span key={cond.id} style={{ fontSize: "10px", padding: "1px 6px", borderRadius: "10px", background: `${cond.color}22`, color: cond.color, border: `1px solid ${cond.color}55`, fontWeight: "bold" }}>
                      {cond.icon} {cond.label}
                    </span>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", gap: "3px", flexWrap: "wrap" }}>
                {preset.attrs.map(a => {
                  const val = getAttrBonus(c.bonuses, a.key);
                  return (
                    <span key={a.key} style={{ background: "#0f172a", borderRadius: "4px", padding: "2px 5px", fontSize: "10px", color: bc(val) }}>
                      {a.short}: {preset.quickRollDie === 100 ? val : `${val >= 0 ? "+" : ""}${val}`}
                    </span>
                  );
                })}
              </div>

              {isExp && (
                <div style={{ borderTop: "1px solid #334155", paddingTop: "8px", display: "grid", gap: "8px" }}>
                  <SkillPanel char={c} />
                  {(c.inventory?.length ?? 0) > 0 && (
                    <div style={{ background: "#0f172a", borderRadius: "8px", padding: "8px 10px", fontSize: "12px", color: "#cbd5e1" }}>
                      <div style={{ fontSize: "10px", fontWeight: "bold", color: "#f59e0b", marginBottom: "4px" }}>🎒 INVENTÁRIO ({c.inventory?.length})</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                        {c.inventory?.map(it => (
                          <span key={it.id} style={{ background: "#1e293b", border: `1px solid ${it.equipped ? "#22c55e66" : "#334155"}`, borderRadius: "6px", padding: "2px 7px", fontSize: "11px" }}>
                            {it.equipped ? "✓ " : ""}{it.name} ×{it.qty}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {c.notes && (
                    <div style={{ background: "#0f172a", borderRadius: "8px", padding: "8px 10px", fontSize: "12px", color: "#94a3b8", whiteSpace: "pre-line" }}>
                      <div style={{ fontSize: "10px", fontWeight: "bold", color: "#64748b", marginBottom: "4px" }}>ANOTAÇÕES</div>
                      {c.notes}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
});

export default PartyPanel;
