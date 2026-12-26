// src/components/CharEditor.tsx
import { useState, useRef } from "react";
import type { ChangeEvent } from "react";
import type { AttrKey, Bonuses, Character, InventoryItem, ResourceName, Skill } from "../types";
import { I, CONDITIONS, getAttrBonus, getResourceMeta } from "../utils/constants";
import { RPG_SYSTEM_NAMES, getSystemPreset } from "../utils/rpgSystems";
import { supabase } from "../lib/supabase";
import { useToast } from "../hooks/useToast";

const fBon = (): Bonuses => ({ for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0, sob: 0, sor: 0, fe: 0, resourceName: "Vigor" });
const mkId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const fSkill = (): Skill => ({ id: mkId(), name: "", type: "ativa", description: "", cost: "", damage: "", cooldown: "" });
const fItem = (): InventoryItem => ({ id: mkId(), name: "", qty: 1, equipped: false, notes: "" });
const fChar = (own: string, defaultSystemName?: string): Character => {
  const preset = getSystemPreset(defaultSystemName);
  return {
    id: mkId(),
    owner: own,
    name: "",
    systemName: preset.name,
    classe: "",
    raca: "",
    nivel: 1,
    hp: 10,
    hpMax: 10,
    vigor: 0,
    vigorMax: 0,
    bonuses: {
      ...fBon(),
      resourceName: preset.defaultResource,
      ...(preset.hasDefense ? { ca: preset.defaultDefense } : {}),
      ...(preset.hasSpeed ? { speed: preset.defaultSpeed } : {}),
    },
    skills: [],
    notes: "",
    avatarUrl: "",
    inventory: [],
    gold: 0,
    conditions: [],
  };
};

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
      {!skills.length && <div style={{ textAlign: "center", color: "#374151", fontSize: "12px", padding: "8px" }}>Nenhuma habilidade.</div>}
    </div>
  );
}

function InventoryEditor({
  items = [],
  gold = 0,
  onChangeItems,
  onChangeGold,
}: {
  items: InventoryItem[];
  gold: number;
  onChangeItems: (list: InventoryItem[]) => void;
  onChangeGold: (g: number) => void;
}) {
  const add = () => onChangeItems([...items, fItem()]);
  const upd = (id: string, patch: Partial<InventoryItem>) =>
    onChangeItems(items.map(it => (it.id === id ? { ...it, ...patch } : it)));
  const del = (id: string) => onChangeItems(items.filter(it => it.id !== id));

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", gap: "8px", flexWrap: "wrap" }}>
        <label style={{ color: "#f59e0b", fontSize: "13px", fontWeight: "bold" }}>🎒 Inventário ({items.length})</label>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span style={{ fontSize: "12px", color: "#fbbf24", fontWeight: "bold" }}>🪙 Moedas:</span>
          <input
            type="number"
            min={0}
            value={gold}
            onChange={e => onChangeGold(Math.max(0, parseInt(e.target.value, 10) || 0))}
            style={{ ...SI, width: "76px", textAlign: "center", padding: "4px 6px" }}
          />
          <button type="button" onClick={add} style={{ background: "#1e3a5f", color: "#60a5fa", border: "1px solid #1e40af", borderRadius: "6px", padding: "4px 10px", cursor: "pointer", fontSize: "12px" }}>+ Item</button>
        </div>
      </div>

      {items.map(it => (
        <div key={it.id} style={{ background: "#111827", borderRadius: "8px", padding: "8px", marginBottom: "6px", border: "1px solid #1f2937", display: "grid", gridTemplateColumns: "auto 1fr 64px auto", gap: "6px", alignItems: "center" }}>
          <input
            type="checkbox"
            title="Item equipado"
            checked={Boolean(it.equipped)}
            onChange={e => upd(it.id, { equipped: e.target.checked })}
            style={{ accentColor: "#22c55e", width: "15px", height: "15px", cursor: "pointer" }}
          />
          <input
            style={SI}
            placeholder="Item (ex: Poção de Cura)"
            value={it.name}
            onChange={e => upd(it.id, { name: e.target.value })}
          />
          <input
            type="number"
            min={0}
            style={{ ...SI, textAlign: "center" }}
            value={it.qty}
            onChange={e => upd(it.id, { qty: Math.max(0, parseInt(e.target.value, 10) || 0) })}
            title="Quantidade"
          />
          <button type="button" onClick={() => del(it.id)} style={{ background: "transparent", color: "#ef4444", border: "none", cursor: "pointer", fontSize: "18px", padding: "0 4px" }}>×</button>
        </div>
      ))}
      {!items.length && <div style={{ textAlign: "center", color: "#374151", fontSize: "12px", padding: "8px" }}>Mochila vazia.</div>}
    </div>
  );
}

interface CharEditorProps {
  char: Character | null;
  owner: string;
  defaultSystemName?: string;
  onSave: (c: Character) => void;
  onCancel: () => void;
}

export default function CharEditor({ char, owner, defaultSystemName, onSave, onCancel }: CharEditorProps) {
  const { showToast } = useToast();
  const [c, setC] = useState<Character>(() => {
    const base = fChar(owner, char?.systemName || defaultSystemName);
    return {
      ...base,
      ...char,
      systemName: char?.systemName || base.systemName || "Sistema Próprio",
      bonuses: { ...base.bonuses, ...(char?.bonuses || {}) },
      skills: char?.skills ?? [],
      inventory: char?.inventory ?? [],
      gold: char?.gold ?? 0,
      conditions: char?.conditions ?? [],
      avatarUrl: char?.avatarUrl ?? "",
    };
  });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const preset = getSystemPreset(c.systemName);

  const setField = <K extends keyof Character>(k: K, v: Character[K]) => setC(p => ({ ...p, [k]: v }));

  const handleSystemChange = (nextSystem: string) => {
    const nextPreset = getSystemPreset(nextSystem);
    setC(prev => {
      const curRes = prev.bonuses.resourceName;
      const keepRes = curRes && nextPreset.resourceOptions.includes(curRes);
      return {
        ...prev,
        systemName: nextPreset.name,
        bonuses: {
          ...prev.bonuses,
          resourceName: keepRes ? curRes : nextPreset.defaultResource,
          ca: nextPreset.hasDefense ? (prev.bonuses.ca ?? nextPreset.defaultDefense) : prev.bonuses.ca,
          speed: nextPreset.hasSpeed ? (prev.bonuses.speed ?? nextPreset.defaultSpeed) : prev.bonuses.speed,
        },
      };
    });
  };

  const setResourceName = (resourceName: ResourceName) =>
    setC(p => ({ ...p, bonuses: { ...p.bonuses, resourceName } }));

  const setAttrBonus = (k: AttrKey, val: number) =>
    setC(p => ({ ...p, bonuses: { ...p.bonuses, [k]: val } }));

  const toggleCondition = (condId: string) => {
    const list = c.conditions ?? [];
    const next = list.includes(condId) ? list.filter(x => x !== condId) : [...list, condId];
    setField("conditions", next);
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setUploadingAvatar(true);
    try {
      const ext = file.name.split(".").pop() || "png";
      const filePath = `avatars/${c.id}_${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("canvas_images").upload(filePath, file, { upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from("canvas_images").getPublicUrl(filePath);
      setField("avatarUrl", data.publicUrl);
      showToast("Avatar atualizado!", "success");
    } catch {
      showToast("Não foi possível enviar o avatar.", "error");
    }
    setUploadingAvatar(false);
  };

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
    if (!Number.isNaN(parsed)) setField(key, parsed);
  };

  const handleNumBlur = (key: "nivel" | StatFieldKey, minVal: number) => {
    const raw = drafts[key];
    clearDraft(key);
    const parsed = raw !== undefined ? parseInt(raw, 10) : c[key];
    setField(key, Number.isNaN(parsed) || parsed < minVal ? minVal : parsed);
  };

  const handleAttrChange = (key: AttrKey, raw: string) => {
    setDrafts(prev => ({ ...prev, [`attr_${key}`]: raw }));
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed)) setAttrBonus(key, parsed);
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
      resourceName: c.bonuses.resourceName && preset.resourceOptions.includes(c.bonuses.resourceName)
        ? c.bonuses.resourceName
        : preset.defaultResource,
      ...(preset.hasDefense ? { ca: resolveInt("ca", c.bonuses.ca ?? preset.defaultDefense, 0) } : {}),
      ...(preset.hasSpeed ? { speed: (c.bonuses.speed ?? preset.defaultSpeed).trim().slice(0, 16) } : {}),
    };

    onSave({
      ...c,
      name: trimmedName,
      systemName: preset.name,
      classe: c.classe.trim(),
      raca: c.raca.trim(),
      nivel: resolveInt("nivel", c.nivel, 1),
      hp: resolveInt("hp", c.hp, 0),
      hpMax: resolveInt("hpMax", c.hpMax, 0),
      vigor: resolveInt("vigor", c.vigor, 0),
      vigorMax: resolveInt("vigorMax", c.vigorMax, 0),
      bonuses: sanitizedBonuses,
      inventory: (c.inventory ?? []).filter(i => i.name.trim()),
      gold: Math.max(0, c.gold ?? 0),
      conditions: c.conditions ?? [],
      avatarUrl: c.avatarUrl ?? "",
    });
  };

  const activeResourceMeta = getResourceMeta({ ...c.bonuses, resourceName: c.bonuses.resourceName ?? preset.defaultResource });

  return (
    <div style={{ background: "#1f2937", borderRadius: "12px", padding: "16px", maxWidth: "560px", margin: "0 auto", border: "1px solid #334155" }}>
      <h3 style={{ color: "#f59e0b", margin: "0 0 12px" }}>{char?.id ? "✏️ Editar" : "⚔️ Novo"} Personagem</h3>
      {err && (
        <div style={{ color: "#f87171", fontSize: "13px", padding: "8px 10px", background: "#1c0a0a", borderRadius: "6px", marginBottom: "10px" }}>
          ⚠️ {err}
        </div>
      )}

      <div style={{ display: "grid", gap: "12px" }}>
        {/* Seletor de Sistema / Preset da Ficha */}
        <div style={{ background: "#111827", border: `1px solid ${preset.accentColor}44`, borderRadius: "10px", padding: "10px 12px", display: "grid", gap: "6px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
            <label style={{ color: preset.accentColor, fontSize: "11px", fontWeight: "bold", letterSpacing: "0.5px" }}>🎲 SISTEMA / MODELO DA FICHA</label>
            <span style={{ fontSize: "10px", color: "#64748b" }}>
              {preset.attrs.length} atributos · teste rápido 1d{preset.quickRollDie}
            </span>
          </div>
          <select style={{ ...I, fontSize: "13px", padding: "7px 10px" }} value={preset.name} onChange={e => handleSystemChange(e.target.value)}>
            {RPG_SYSTEM_NAMES.map(name => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </div>

        {/* Avatar + Nome */}
        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          <div
            onClick={() => avatarInputRef.current?.click()}
            title="Clique para escolher foto/avatar do personagem"
            style={{
              width: "64px",
              height: "64px",
              borderRadius: "12px",
              background: "#111827",
              border: "2px dashed #475569",
              overflow: "hidden",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
              position: "relative",
            }}
          >
            {c.avatarUrl ? (
              <img src={c.avatarUrl} alt="Avatar" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              <span style={{ fontSize: "24px" }}>{uploadingAvatar ? "⏳" : "🧙"}</span>
            )}
          </div>
          <input ref={avatarInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={e => void handleAvatarUpload(e)} />

          <div style={{ flex: 1 }}>
            <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>NOME</label>
            <input style={I} value={c.name} onChange={e => { setField("name", e.target.value); if (err) setErr(""); }} placeholder="Nome do personagem" />
            <div style={{ fontSize: "11px", color: "#64748b", marginTop: "3px" }}>
              Clique no retrato ao lado para subir o avatar (também vira token no mapa!)
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 82px", gap: "8px" }}>
          {([
            ["classe", preset.classLabel, preset.classPlaceholder],
            ["raca", preset.raceLabel, preset.racePlaceholder],
          ] as const).map(([k, l, p]) => (
            <div key={k}>
              <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>{l}</label>
              <input style={I} value={c[k]} onChange={e => setField(k, e.target.value)} placeholder={p} />
            </div>
          ))}

          <div>
            <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>{preset.levelLabel}</label>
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

        {/* Defesa / CA e Deslocamento (apenas para sistemas que utilizam) */}
        {(preset.hasDefense || preset.hasSpeed) && (
          <div style={{ display: "grid", gridTemplateColumns: preset.hasDefense && preset.hasSpeed ? "1fr 1fr" : "1fr", gap: "8px" }}>
            {preset.hasDefense && (
              <div>
                <label style={{ color: "#60a5fa", fontSize: "11px", fontWeight: "bold" }}>🛡️ {preset.defenseLabel.toUpperCase()}</label>
                <input
                  style={I}
                  type="number"
                  min={0}
                  value={drafts.ca ?? String(c.bonuses.ca ?? preset.defaultDefense)}
                  onChange={e => {
                    const raw = e.target.value;
                    setDrafts(prev => ({ ...prev, ca: raw }));
                    const parsed = parseInt(raw, 10);
                    if (!Number.isNaN(parsed)) setC(p => ({ ...p, bonuses: { ...p.bonuses, ca: Math.max(0, parsed) } }));
                  }}
                  onBlur={() => {
                    const raw = drafts.ca;
                    clearDraft("ca");
                    const parsed = raw !== undefined ? parseInt(raw, 10) : (c.bonuses.ca ?? preset.defaultDefense);
                    setC(p => ({ ...p, bonuses: { ...p.bonuses, ca: Number.isNaN(parsed) || parsed < 0 ? 0 : parsed } }));
                  }}
                />
              </div>
            )}
            {preset.hasSpeed && (
              <div>
                <label style={{ color: "#34d399", fontSize: "11px", fontWeight: "bold" }}>🏃 {preset.speedLabel}</label>
                <input
                  style={I}
                  value={c.bonuses.speed ?? preset.defaultSpeed}
                  onChange={e => setC(p => ({ ...p, bonuses: { ...p.bonuses, speed: e.target.value } }))}
                  placeholder={preset.defaultSpeed || "9m"}
                  maxLength={16}
                />
              </div>
            )}
          </div>
        )}

        <div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px", flexWrap: "wrap" }}>
            <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>RECURSO:</label>
            {preset.resourceOptions.map(resName => {
              const meta = getResourceMeta({ ...c.bonuses, resourceName: resName });
              const active = activeResourceMeta.name === resName;
              return (
                <button
                  key={resName}
                  type="button"
                  onClick={() => setResourceName(resName)}
                  style={{
                    flex: 1,
                    minWidth: "84px",
                    background: active ? meta.color : "#111827",
                    color: active ? (resName === "Vigor" ? "#111" : "#fff") : "#64748b",
                    border: active ? "none" : "1px solid #334155",
                    borderRadius: "6px",
                    padding: "6px",
                    fontWeight: "bold",
                    cursor: "pointer",
                    fontSize: "12px",
                  }}
                >
                  {meta.icon} {resName}
                </button>
              );
            })}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "8px" }}>
            {([
              ["hp", "❤️ HP"],
              ["hpMax", "MÁXIMO"],
              ["vigor", `${activeResourceMeta.icon} ${activeResourceMeta.name.toUpperCase()}`],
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

        {/* Condições */}
        <div>
          <label style={{ color: "#f59e0b", fontSize: "12px", fontWeight: "bold", display: "block", marginBottom: "6px" }}>🩸 Condições / Status</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
            {CONDITIONS.map(cond => {
              const active = (c.conditions ?? []).includes(cond.id);
              return (
                <button
                  key={cond.id}
                  type="button"
                  onClick={() => toggleCondition(cond.id)}
                  style={{
                    background: active ? `${cond.color}25` : "#111827",
                    color: active ? cond.color : "#94a3b8",
                    border: `1px solid ${active ? cond.color : "#334155"}`,
                    borderRadius: "16px",
                    padding: "4px 9px",
                    fontSize: "11px",
                    fontWeight: active ? "bold" : "normal",
                    cursor: "pointer",
                  }}
                >
                  {cond.icon} {cond.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Atributos do Sistema */}
        <div>
          <label style={{ color: "#f59e0b", fontSize: "13px", fontWeight: "bold", display: "block", marginBottom: "6px" }}>
            🎯 Atributos ({preset.name})
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "6px" }}>
            {preset.attrs.map(a => {
              const currentVal = getAttrBonus(c.bonuses, a.key);
              const draftKey = `attr_${a.key}`;
              return (
                <div key={a.key} title={a.label} style={{ background: "#111827", borderRadius: "8px", padding: "6px 4px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
                  <div style={{ color: "#f59e0b", fontSize: "11px", fontWeight: "bold" }}>{a.short}</div>
                  <div style={{ display: "flex", alignItems: "center", background: "#1f2937", borderRadius: "6px", border: "1px solid #374151", overflow: "hidden", width: "100%", justifyContent: "space-between" }}>
                    <button type="button" onClick={() => { clearDraft(draftKey); setAttrBonus(a.key, currentVal - 1); }} style={{ background: "transparent", color: "#9ca3af", border: "none", cursor: "pointer", fontWeight: "bold", padding: "4px 8px", fontSize: "16px" }}>−</button>
                    <input type="number" style={{ ...I, background: "transparent", border: "none", textAlign: "center", padding: "4px 0", width: "32px", margin: 0, fontSize: "13px", fontWeight: "bold" }} value={drafts[draftKey] ?? String(currentVal)} onChange={e => handleAttrChange(a.key, e.target.value)} onBlur={() => handleAttrBlur(a.key)} />
                    <button type="button" onClick={() => { clearDraft(draftKey); setAttrBonus(a.key, currentVal + 1); }} style={{ background: "transparent", color: "#9ca3af", border: "none", cursor: "pointer", fontWeight: "bold", padding: "4px 8px", fontSize: "16px" }}>+</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <SkillEditor skills={c.skills} onChange={sk => setField("skills", sk)} />

        <InventoryEditor
          items={c.inventory ?? []}
          gold={c.gold ?? 0}
          onChangeItems={inv => setField("inventory", inv)}
          onChangeGold={g => setField("gold", g)}
        />

        <div>
          <label style={{ color: "#9ca3af", fontSize: "11px", fontWeight: "bold" }}>ANOTAÇÕES</label>
          <textarea style={{ ...I, minHeight: "56px", resize: "vertical" }} value={c.notes} onChange={e => setField("notes", e.target.value)} placeholder="História, aliados, segredos..." />
        </div>

        <div style={{ display: "flex", gap: "8px" }}>
          <button type="button" onClick={handleSave} style={{ flex: 1, background: "#f59e0b", color: "#111", border: "none", borderRadius: "8px", padding: "10px", fontWeight: "bold", cursor: "pointer", fontSize: "15px" }}>💾 Salvar</button>
          <button type="button" onClick={onCancel} style={{ flex: 1, background: "#374151", color: "#e5e7eb", border: "none", borderRadius: "8px", padding: "10px", cursor: "pointer" }}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}
