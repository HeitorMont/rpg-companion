// src/components/CharEditor.tsx
import { useState } from "react";
import type { AttrKey, Bonuses, Character, ResourceName, Skill } from "../types";
import { I, ATTRS, getAttrBonus } from "../utils/constants";

const fBon = (): Bonuses => ({ for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0, sob: 0, sor: 0, fe: 0, resourceName: "Vigor" });
const mkId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const fSkill = (): Skill => ({ id: mkId(), name: "", type: "ativa", description: "", cost: "", damage: "", cooldown: "" });
const fChar = (own: string): Character => ({ id: mkId(), owner: own, name: "", classe: "", raca: "", nivel: 1, hp: 10, hpMax: 10, vigor: 0, vigorMax: 0, bonuses: fBon(), skills: [], notes: "" });

const SI = { ...I, padding: "6px 8px", fontSize: "13px" };

type StatFieldKey = "hp" | "hpMax" | "vigor" | "vigorMax";

function SkillEditor({ skills = [], onChange }: { skills: Skill[]; onChange: (s: Skill[]) => void }) {
  const add = () => onChange([...skills, fSkill()]);
  const upd = (id: string, k: keyof Skill, v: string) => onChange(skills.map(s => s.id === id ? { ...s, [k]: v } : s));
  const del = (id: string) => onChange(skills.filter(s => s.id !== id));

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
        <label style={{ color: "#f59e0b", fontSize: "13px", fontWeight: "bold" }}>⚡ Habilidades ({skills.length})</label>
        <button type="button" onClick={add} style={{ background: "#1e3a5f", color: "#60a5fa", border: "1px solid #1e40af", borderRadius: "6px", padding: "4px 10px", cursor: "pointer", fontSize: "12px" }}>+ Add</button>
      </div>
      {skills.map(s => (
        <div key={s.id} style={{ background: "#111827", borderRadius: "8px", padding: "10px", marginBottom: "8px", border: "1px solid #1f2937" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 90px auto", gap: "6px", marginBottom: "6px" }}>
            <input style={SI} placeholder="Nome" value={s.name} onChange={e => upd(s.id, "name", e.target.value)} />
            <select style={SI} value={s.type} onChange={e => upd(s.id, "type", e.target.value)}>
              {["passiva", "ativa", "ataque", "especial"].map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <button type="button" onClick={() => del(s.id)} style={{ background: "transparent", color: "#ef4444", border: "none", cursor: "pointer", fontSize: "18px", padding: "0 4px" }}>×</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "6px", marginBottom: "6px" }}>
            {([["cost", "Custo", "60 Vigor"], ["damage", "Dano", "2d6+2"], ["cooldown", "Recarga", "3 turnos"]] as const).map(([k, l, p]) => (
              <div key={k}>
                <div style={{ color: "#6b7280", fontSize: "10px", marginBottom: "2px" }}>{l.toUpperCase()}</div>
                <input style={SI} placeholder={p} value={s[k]} onChange={e => upd(s.id, k, e.target.value)} />
              </div>
            ))}
          </div>
          <textarea style={{ ...SI, minHeight: "48px", resize: "vertical" }} placeholder="Descrição..." value={s.description} onChange={e => upd(s.id, "description", e.target.value)} />
        </div>
      ))}
      {!skills.length && <div style={{ textAlign: "center", color: "#374151", fontSize: "12px", padding: "10px" }}>Nenhuma habilidade.</div>}
    </div>
  );
}

interface CharEditorProps {
  char: Character | null;
  owner: string;
  onSave: (c: Character) => void;
  onCancel: () => void;
}

export default function CharEditor({ char, owner, onSave, onCancel }: CharEditorProps) {
  const [c, setC] = useState<Character>(() => ({
    ...fChar(owner),
    ...char,
    bonuses: { ...fBon(), ...(char?.bonuses || {}) },
    skills: char?.skills ?? [],
  }));
  // Mantém rascunhos de texto para campos numéricos para permitir apagar tudo sem sujar o estado tipado
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");

  const setField = <K extends keyof Character>(k: K, v: Character[K]) => setC(p => ({ ...p, [k]: v }));

  const setResourceName = (resourceName: ResourceName) =>
    setC(p => ({ ...p, bonuses: { ...p.bonuses, resourceName } }));

  const setAttrBonus = (k: AttrKey, val: number) =>
    setC(p => ({ ...p, bonuses: { ...p.bonuses, [k]: val } }));

  const clearDraft = (key: string) =>
    setDrafts(prev => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const handleNumChange = (key: "nivel" | StatFieldKey, raw: string) => {
    setDrafts(prev => ({ ...prev, [key]: raw }));
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed)) {
      setField(key, parsed);
    }
  };

  const handleNumBlur = (key: "nivel" | StatFieldKey, minVal: number) => {
    const raw = drafts[key];
    clearDraft(key);
    const parsed = raw !== undefined ? parseInt(raw, 10) : c[key];
    const safe = Number.isNaN(parsed) || parsed < minVal ? minVal : parsed;
    setField(key, safe);
  };

  const handleAttrChange = (key: AttrKey, raw: string) => {
    setDrafts(prev => ({ ...prev, [`attr_${key}`]: raw }));
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed)) {
      setAttrBonus(key, parsed);
    }
  };

  const handleAttrBlur = (key: AttrKey) => {
    const draftKey = `attr_${key}`;
    const raw = drafts[draftKey];
    clearDraft(draftKey);
    const parsed = raw !== undefined ? parseInt(raw, 10) : getAttrBonus(c.bonuses, key);
    setAttrBonus(key, Number.isNaN(parsed) ? 0 : parsed);
  };

  const handleSave = () => {
    const trimmedName = c.name.trim();
    if (!trimmedName) {
      setErr("Digite o nome do personagem antes de salvar.");
      return;
    }
    setErr("");

    const resolveInt = (key: string, current: number, minVal?: number): number => {
      const raw = drafts[key];
      const parsed = raw !== undefined ? parseInt(raw, 10) : current;
      const num = Number.isNaN(parsed) ? (minVal ?? 0) : parsed;
      return minVal !== undefined ? Math.max(minVal, num) : num;
    };

    const sanitizedBonuses: Bonuses = {
      for: resolveInt("attr_for", getAttrBonus(c.bonuses, "for")),
      des: resolveInt("attr_des", getAttrBonus(c.bonuses, "des")),
      con: resolveInt("attr_con", getAttrBonus(c.bonuses, "con")),
      int: resolveInt("attr_int", getAttrBonus(c.bonuses, "int")),
      sab: resolveInt("attr_sab", getAttrBonus(c.bonuses, "sab")),
      car: resolveInt("attr_car", getAttrBonus(c.bonuses, "car")),
      sob: resolveInt("attr_sob", getAttrBonus(c.bonuses, "sob")),
      sor: resolveInt("attr_sor", getAttrBonus(c.bonuses, "sor")),
      fe: resolveInt("attr_fe", getAttrBonus(c.bonuses, "fe")),
      resourceName: c.bonuses.resourceName === "Mana" ? "Mana" : "Vigor",
    };

    onSave({
      ...c,
      name: trimmedName,
      classe: c.classe.trim(),
      raca: c.raca.trim(),
      nivel: resolveInt("nivel", c.nivel, 1),
      hp: resolveInt("hp", c.hp, 0),
      hpMax: resolveInt("hpMax", c.hpMax, 0),
      vigor: resolveInt("vigor", c.vigor, 0),
      vigorMax: resolveInt("vigorMax", c.vigorMax, 0),
      bonuses: sanitizedBonuses,
    });
  };

  const isMana = c.bonuses.resourceName === "Mana";

  return (
    <div style={{ background: "#1f2937", borderRadius: "12px", padding: "16px", maxWidth: "540px", margin: "0 auto" }}>
      <h3 style={{ color: "#f59e0b", margin: "0 0 12px", fontFamily: "Georgia" }}>{char?.id ? "✏️ Editar" : "⚔️ Novo"} Personagem</h3>
      {err && (
        <div style={{ color: "#f87171", fontSize: "13px", padding: "8px 10px", background: "#1c0a0a", borderRadius: "6px", marginBottom: "10px" }}>
          ⚠️ {err}
        </div>
      )}
      <div style={{ display: "grid", gap: "10px" }}>
        <div>
          <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>NOME</label>
          <input style={I} value={c.name} onChange={e => { setField("name", e.target.value); if (err) setErr(""); }} placeholder="Nome do personagem" />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 70px", gap: "8px" }}>
          {([["classe", "CLASSE", "Guerreiro"], ["raca", "RAÇA", "Humano"]] as const).map(([k, l, p]) => (
            <div key={k}>
              <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>{l}</label>
              <input style={I} value={c[k]} onChange={e => setField(k, e.target.value)} placeholder={p} />
            </div>
          ))}

          <div>
            <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>NÍVEL</label>
            <input
              style={I}
              type="number"
              min={1}
              value={drafts.nivel ?? String(c.nivel)}
              onChange={e => handleNumChange("nivel", e.target.value)}
              onBlur={() => handleNumBlur("nivel", 1)}
            />
          </div>
        </div>
        <div>
          <div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "8px" }}>
            <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>ENERGIA:</label>
            <button type="button" onClick={() => setResourceName("Vigor")} style={{ flex: 1, background: isMana ? "#111827" : "#f59e0b", color: isMana ? "#64748b" : "#111", border: isMana ? "1px solid #334155" : "none", borderRadius: "6px", padding: "6px", fontWeight: "bold", cursor: "pointer", fontSize: "12px", transition: ".2s" }}>⚡ Vigor</button>
            <button type="button" onClick={() => setResourceName("Mana")} style={{ flex: 1, background: isMana ? "#3b82f6" : "#111827", color: isMana ? "#fff" : "#64748b", border: !isMana ? "1px solid #334155" : "none", borderRadius: "6px", padding: "6px", fontWeight: "bold", cursor: "pointer", fontSize: "12px", transition: ".2s" }}>💧 Mana</button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "8px" }}>
            {([
              ["hp", "❤️ HP"],
              ["hpMax", "MÁXIMO"],
              ["vigor", isMana ? "💧 MANA" : "⚡ VIGOR"],
              ["vigorMax", "MÁXIMO"],
            ] as ReadonlyArray<[StatFieldKey, string]>).map(([k, l]) => (
              <div key={k}>
                <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>{l}</label>
                <input
                  style={I}
                  type="number"
                  min={0}
                  value={drafts[k] ?? String(c[k])}
                  onChange={e => handleNumChange(k, e.target.value)}
                  onBlur={() => handleNumBlur(k, 0)}
                />
              </div>
            ))}
          </div>
        </div>

        <div>
          <label style={{ color: "#f59e0b", fontSize: "13px", fontWeight: "bold", display: "block", marginBottom: "6px" }}>🎯 Bônus de Atributos</label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "6px" }}>
            {ATTRS.map(a => {
              const currentVal = getAttrBonus(c.bonuses, a.key);
              const draftKey = `attr_${a.key}`;
              return (
                <div key={a.key} style={{ background: "#111827", borderRadius: "8px", padding: "6px 4px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
                  <div style={{ color: "#f59e0b", fontSize: "11px", fontWeight: "bold" }}>{a.short}</div>

                  <div style={{ display: "flex", alignItems: "center", background: "#1f2937", borderRadius: "6px", border: "1px solid #374151", overflow: "hidden", width: "100%", justifyContent: "space-between" }}>
                    <button
                      type="button"
                      onClick={() => { clearDraft(draftKey); setAttrBonus(a.key, currentVal - 1); }}
                      style={{ background: "transparent", color: "#9ca3af", border: "none", cursor: "pointer", fontWeight: "bold", padding: "4px 8px", fontSize: "16px", userSelect: "none" }}
                    >
                      −
                    </button>

                    <input
                      type="number"
                      style={{ ...I, background: "transparent", border: "none", textAlign: "center", padding: "4px 0", width: "32px", margin: 0, fontSize: "13px", fontWeight: "bold" }}
                      value={drafts[draftKey] ?? String(currentVal)}
                      onChange={e => handleAttrChange(a.key, e.target.value)}
                      onBlur={() => handleAttrBlur(a.key)}
                    />

                    <button
                      type="button"
                      onClick={() => { clearDraft(draftKey); setAttrBonus(a.key, currentVal + 1); }}
                      style={{ background: "transparent", color: "#9ca3af", border: "none", cursor: "pointer", fontWeight: "bold", padding: "4px 8px", fontSize: "16px", userSelect: "none" }}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <SkillEditor skills={c.skills} onChange={sk => setField("skills", sk)} />
        <div>
          <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>ANOTAÇÕES</label>
          <textarea style={{ ...I, minHeight: "56px", resize: "vertical" }} value={c.notes} onChange={e => setField("notes", e.target.value)} placeholder="Inventário, história..." />
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <button type="button" onClick={handleSave} style={{ flex: 1, background: "#f59e0b", color: "#111", border: "none", borderRadius: "8px", padding: "10px", fontWeight: "bold", cursor: "pointer", fontSize: "15px" }}>💾 Salvar</button>
          <button type="button" onClick={onCancel} style={{ flex: 1, background: "#374151", color: "#e5e7eb", border: "none", borderRadius: "8px", padding: "10px", cursor: "pointer" }}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}
