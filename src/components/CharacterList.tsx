// src/components/CharacterList.tsx
import { useState, memo } from "react";
import type { Character, Member, User } from "../types";
import { CONDITIONS, bc, calcBarPct, getAttrBonus, getHpBarColor, getResourceMeta } from "../utils/constants";
import { getSystemPreset } from "../utils/rpgSystems";
import { exportCharacterJson } from "../utils/charTransfer";
import { useToast } from "../hooks/useToast";

interface CharacterListProps {
  chars: Character[];
  member: Member;
  user: User;
  isMestre: boolean;
  onDeleteChar: (id: string) => Promise<void> | void;
  onEditChar: (c: Character) => void;
}

const CharacterList = memo(function CharacterList({ chars, member, user, isMestre, onDeleteChar, onEditChar }: CharacterListProps) {
  const { showToast } = useToast();
  const [delC, setDelC] = useState<string | null>(null);

  return (
    <div style={{ maxWidth: "560px", margin: "0 auto" }}>
      <h2 style={{ color: "#f59e0b", margin: "0 0 14px", fontSize: "18px" }}>Personagens</h2>
      {chars.length === 0 && (
        <div style={{ textAlign: "center", padding: "40px", color: "#374151" }}>
          <div style={{ fontSize: "40px" }}>⚔️</div>
          <div>Nenhum personagem.</div>
        </div>
      )}
      {chars.map(c => {
        const preset = getSystemPreset(c.systemName);
        const resMeta = getResourceMeta(c.bonuses);
        const activeConds = CONDITIONS.filter(cond => (c.conditions ?? []).includes(cond.id));

        return (
          <div key={c.id} style={{ background: "#1e293b", border: `2px solid ${member.charId === c.id ? "#3b82f6" : "#334155"}`, borderRadius: "12px", padding: "14px", marginBottom: "10px" }}>
            {delC === c.id ? (
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ color: "#f87171", flex: 1 }}>Deletar <strong>{c.name}</strong>?</span>
                <button
                  onClick={async () => {
                    try { await onDeleteChar(c.id); setDelC(null); showToast("Personagem removido.", "info"); }
                    catch (err) { console.error("Falha ao deletar:", err); showToast("Não foi possível deletar. Tente novamente.", "error"); }
                  }}
                  style={{ background: "#ef4444", color: "#fff", border: "none", borderRadius: "6px", padding: "6px 12px", cursor: "pointer", fontWeight: "bold" }}
                >Sim</button>
                <button onClick={() => setDelC(null)} style={{ background: "#374151", color: "#e2e8f0", border: "none", borderRadius: "6px", padding: "6px 12px", cursor: "pointer" }}>Não</button>
              </div>
            ) : (
              <div style={{ display: "flex", gap: "10px" }}>
                {c.avatarUrl && (
                  <img src={c.avatarUrl} alt={c.name} style={{ width: "48px", height: "48px", borderRadius: "10px", objectFit: "cover", border: "1px solid #475569", flexShrink: 0 }} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px", flexWrap: "wrap" }}>
                    <span style={{ fontWeight: "bold", fontSize: "15px" }}>{c.name}</span>
                    <span style={{ background: "#0f172a", borderRadius: "10px", padding: "1px 8px", fontSize: "11px", color: "#f59e0b" }}>Nv.{c.nivel}</span>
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
                    {(c.gold ?? 0) > 0 && <span style={{ fontSize: "11px", color: "#fbbf24" }}>🪙 {c.gold}</span>}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "6px" }}>
                    <div>
                      <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "2px" }}>❤️ {c.hp}/{c.hpMax}</div>
                      <div style={{ background: "#0f172a", borderRadius: "4px", height: "5px" }}>
                        <div style={{ background: getHpBarColor(c.hp, c.hpMax), width: `${calcBarPct(c.hp, c.hpMax)}%`, height: "100%", borderRadius: "4px" }} />
                      </div>
                    </div>
                    {c.vigorMax > 0 && (
                      <div>
                        <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "2px" }}>
                          {resMeta.icon} {c.vigor}/{c.vigorMax}
                        </div>
                        <div style={{ background: "#0f172a", borderRadius: "4px", height: "5px" }}>
                          <div style={{ background: resMeta.color, width: `${calcBarPct(c.vigor, c.vigorMax)}%`, height: "100%", borderRadius: "4px" }} />
                        </div>
                      </div>
                    )}
                  </div>
                  {activeConds.length > 0 && (
                    <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginBottom: "6px" }}>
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
                </div>
                {!isMestre && c.owner === user.username && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: "38px" }}>
                    <button title="Editar" onClick={() => onEditChar(c)} style={{ background: "#111827", color: "#94a3b8", border: "1px solid #374151", borderRadius: "6px", padding: "5px 7px", cursor: "pointer", fontSize: "12px" }}>✏️</button>
                    <button title="Exportar JSON" onClick={() => { exportCharacterJson(c); showToast(`Ficha de ${c.name} exportada!`, "success"); }} style={{ background: "#111827", color: "#60a5fa", border: "1px solid #1e40af", borderRadius: "6px", padding: "5px 7px", cursor: "pointer", fontSize: "12px" }}>📤</button>
                    <button
                      title={member.charId === c.id ? "Troque de herói na aba Sessão antes de deletar o personagem ativo" : "Deletar"}
                      onClick={() => {
                        if (member.charId === c.id) {
                          showToast("Troque de herói na aba Sessão (ou saia da mesa) antes de deletar o personagem ativo.", "warning");
                          return;
                        }
                        setDelC(c.id);
                      }}
                      style={{ background: "#111827", color: member.charId === c.id ? "#64748b" : "#ef4444", border: `1px solid ${member.charId === c.id ? "#334155" : "#ef4444"}`, borderRadius: "6px", padding: "5px 7px", cursor: member.charId === c.id ? "not-allowed" : "pointer", fontSize: "12px", opacity: member.charId === c.id ? 0.5 : 1 }}
                    >🗑️</button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
});

export default CharacterList;
