// src/components/DiceRoller.tsx
import { useState, useEffect, useRef, memo } from "react";
import type { AdvMode, AttrKey, Character, RollBroadcast, RollRecord, Skill } from "../types";
import { DICE, CONDITIONS, TC, TI, bc, calcBarPct, getAttrBonus, getHpBarColor, getResourceMeta } from "../utils/constants";
import { getSystemPreset } from "../utils/rpgSystems";
import { parseDiceFormula, parseResourceCost, rollParsedFormula } from "../utils/diceFormula";
import { playCritFailSound, playCritSound, playRollSound } from "../utils/soundFx";
import { useToast } from "../hooks/useToast";

interface SkillPanelProps {
  char: Character | null | undefined;
  onUseSkill?: (skill: Skill) => void;
}

export const SkillPanel = memo(function SkillPanel({ char, onUseSkill }: SkillPanelProps) {
  const [exp, setExp] = useState<string | null>(null);
  if (!char?.skills?.length) {
    return (
      <div style={{ textAlign: "center", color: "#374151", padding: "24px" }}>
        <div style={{ fontSize: "34px", marginBottom: "6px" }}>⚡</div>
        Nenhuma habilidade.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      {char.skills.map(s => {
        const hasFormula = Boolean(parseDiceFormula(s.damage || ""));
        const numericCost = parseResourceCost(s.cost || "");
        const canTrigger = Boolean(onUseSkill && (hasFormula || numericCost));

        return (
          <div key={s.id} style={{ background: "#1e293b", border: `1px solid ${exp === s.id ? (TC[s.type] || "#f59e0b") : "#334155"}`, borderRadius: "10px", padding: "10px 12px" }}>
            <div onClick={() => setExp(exp === s.id ? null : s.id)} style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
              <span style={{ fontSize: "16px" }}>{TI[s.type] || "⚡"}</span>
              <span style={{ fontWeight: "bold", flex: 1, fontSize: "13px" }}>{s.name || "Sem nome"}</span>
              <span style={{ background: "#0f172a", borderRadius: "10px", padding: "2px 7px", fontSize: "10px", color: TC[s.type] || "#f59e0b", fontWeight: "bold" }}>{(s.type || "").toUpperCase()}</span>
              <span style={{ color: "#64748b", fontSize: "11px" }}>{exp === s.id ? "▲" : "▼"}</span>
            </div>
            {(s.damage || s.cost || s.cooldown || canTrigger) && (
              <div style={{ display: "flex", gap: "8px", marginTop: "6px", flexWrap: "wrap", alignItems: "center" }}>
                {s.damage && <span style={{ fontSize: "12px", color: "#ef4444" }}>⚔️ {s.damage}</span>}
                {s.cost && <span style={{ fontSize: "12px", color: "#3b82f6" }}>💧 {s.cost}</span>}
                {s.cooldown && <span style={{ fontSize: "12px", color: "#94a3b8" }}>⏱️ {s.cooldown}</span>}
                {canTrigger && onUseSkill && (
                  <button
                    type="button"
                    onClick={() => onUseSkill(s)}
                    style={{ marginLeft: "auto", background: "rgba(245,158,11,0.16)", color: "#fbbf24", border: "1px solid rgba(245,158,11,0.45)", borderRadius: "6px", padding: "3px 9px", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }}
                  >
                    🎲 {hasFormula ? "Rolar" : "Usar"}
                  </button>
                )}
              </div>
            )}
            {exp === s.id && s.description && (
              <div style={{ marginTop: "8px", padding: "8px 10px", background: "#0f172a", borderRadius: "8px", fontSize: "12px", color: "#94a3b8", lineHeight: "1.6", borderLeft: `3px solid ${TC[s.type] || "#f59e0b"}`, whiteSpace: "pre-line" }}>
                {s.description}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
});

interface DiceRollerProps {
  activeChar: Character | null | undefined;
  lobbyId: string;
  isMestre: boolean;
  username: string;
  onSendRoll: (payload: RollBroadcast) => void;
  onQuickUpdateChar?: (updated: Character) => void;
}

const readStoredInt = (key: string, fallback: number): number => {
  const saved = sessionStorage.getItem(key);
  const parsed = saved ? parseInt(saved, 10) : NaN;
  return Number.isNaN(parsed) ? fallback : parsed;
};

const readStoredHist = (key: string): RollRecord[] => {
  try {
    const saved = sessionStorage.getItem(key);
    return saved ? (JSON.parse(saved) as RollRecord[]) : [];
  } catch {
    return [];
  }
};

const DiceRoller = memo(function DiceRoller({
  activeChar,
  lobbyId,
  isMestre,
  username,
  onSendRoll,
  onQuickUpdateChar,
}: DiceRollerProps) {
  const { showToast } = useToast();
  const [num, setNum] = useState(() => readStoredInt(`dice_num_${lobbyId}`, 1));
  const [dt, setDt] = useState(() => readStoredInt(`dice_dt_${lobbyId}`, 20));
  const [mb, setMb] = useState(() => readStoredInt(`dice_mb_${lobbyId}`, 0));
  const [fb, setFb] = useState(() => readStoredInt(`dice_fb_${lobbyId}`, 0));
  const [hist, setHist] = useState<RollRecord[]>(() => readStoredHist(`dice_hist_${lobbyId}`));

  const [advMode, setAdvMode] = useState<AdvMode>("normal");
  const [isSecret, setIsSecret] = useState(isMestre);
  const [atk, setAtk] = useState<"none" | AttrKey>("none");
  const [rolling, setRolling] = useState(false);
  const [dispN, setDispN] = useState<number | null>(null);
  const [dispRes, setDispRes] = useState<number[] | null>(null);
  const [lastR, setLastR] = useState<RollRecord | null>(null);
  const [showSkills, setShowSkills] = useState(true);
  const [showInventory, setShowInventory] = useState(false);

  const rollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (rollIntervalRef.current) {
        clearInterval(rollIntervalRef.current);
      }
    };
  }, []);

  useEffect(() => { sessionStorage.setItem(`dice_num_${lobbyId}`, num.toString()); }, [num, lobbyId]);
  useEffect(() => { sessionStorage.setItem(`dice_dt_${lobbyId}`, dt.toString()); }, [dt, lobbyId]);
  useEffect(() => { sessionStorage.setItem(`dice_mb_${lobbyId}`, mb.toString()); }, [mb, lobbyId]);
  useEffect(() => { sessionStorage.setItem(`dice_fb_${lobbyId}`, fb.toString()); }, [fb, lobbyId]);
  useEffect(() => { sessionStorage.setItem(`dice_hist_${lobbyId}`, JSON.stringify(hist)); }, [hist, lobbyId]);

  const canUseAdv = num === 1 && dt === 20;
  const effectiveAdv: AdvMode = canUseAdv ? advMode : "normal";

  const adjustStat = (field: "hp" | "vigor", delta: number) => {
    if (!activeChar || !onQuickUpdateChar) return;
    const maxVal = field === "hp" ? activeChar.hpMax : activeChar.vigorMax;
    const nextVal = Math.max(0, maxVal > 0 ? Math.min(maxVal, activeChar[field] + delta) : activeChar[field] + delta);
    if (nextVal === activeChar[field]) return;
    onQuickUpdateChar({ ...activeChar, [field]: nextVal });
  };

  const toggleCondition = (condId: string) => {
    if (!activeChar || !onQuickUpdateChar) return;
    const list = activeChar.conditions ?? [];
    const next = list.includes(condId) ? list.filter(x => x !== condId) : [...list, condId];
    onQuickUpdateChar({ ...activeChar, conditions: next });
  };

  const adjustItemQty = (itemId: string, delta: number) => {
    if (!activeChar || !onQuickUpdateChar) return;
    const nextInv = (activeChar.inventory ?? []).map(it =>
      it.id === itemId ? { ...it, qty: Math.max(0, it.qty + delta) } : it,
    );
    onQuickUpdateChar({ ...activeChar, inventory: nextInv });
  };

  const handleUseSkill = (skill: Skill) => {
    if (!activeChar) return;
    const parsed = parseDiceFormula(skill.damage || "");
    const costNum = parseResourceCost(skill.cost || "");
    const resMeta = getResourceMeta(activeChar.bonuses);

    if (costNum && activeChar.vigorMax > 0 && onQuickUpdateChar) {
      if (activeChar.vigor < costNum) {
        showToast(`${resMeta.name} insuficiente (${activeChar.vigor}/${costNum}) para ${skill.name}.`, "warning");
      } else {
        onQuickUpdateChar({ ...activeChar, vigor: Math.max(0, activeChar.vigor - costNum) });
      }
    }

    if (parsed) {
      const result = rollParsedFormula(parsed);
      const id = Date.now();
      const record: RollRecord = {
        id,
        label: result.label,
        res: result.rolls,
        mb: 0,
        ab: 0,
        fb: result.flatBonus,
        bpd: 0,
        tb: 0,
        num: result.rolls.length,
        total: result.total,
        attrL: null,
        skillName: skill.name || "Habilidade",
        isCrit: result.isCrit,
        isFail: result.isFail,
        time: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      };

      setLastR(record);
      setDispN(result.total);
      setDispRes(result.rolls);
      setHist(p => [record, ...p.slice(0, 14)]);

      onSendRoll({
        id,
        charName: activeChar.name,
        dice: result.label,
        res: result.rolls,
        attr: "",
        skillName: skill.name || "Habilidade",
        total: result.total,
        bpd: 0,
        fb: result.flatBonus,
        isCrit: result.isCrit,
        isCritFail: result.isFail,
        isSecret,
      });

      if (result.isCrit) playCritSound();
      else if (result.isFail) playCritFailSound();
      else playRollSound();

      showToast(`⚡ ${skill.name}: ${result.total} (${result.label})`, result.isCrit ? "success" : "info");
    } else {
      showToast(`⚡ ${skill.name} ativada!${costNum ? ` (-${costNum} ${resMeta.name})` : ""}`, "info");
    }
  };

  const doRoll = () => {
    if (rolling) return;
    setRolling(true);
    let i = 0;

    const ab = activeChar && atk !== "none" ? getAttrBonus(activeChar.bonuses, atk) : 0;
    const bpdFinal = mb + ab;
    const tbFinal = bpdFinal * num;

    rollIntervalRef.current = setInterval(() => {
      const fakeRes = Array.from({ length: num }, () => Math.floor(Math.random() * dt) + 1);
      const sum = fakeRes.reduce((a, b) => a + b, 0);
      setDispRes(fakeRes);
      setDispN(sum + tbFinal + fb);

      if (++i >= 10) {
        if (rollIntervalRef.current) {
          clearInterval(rollIntervalRef.current);
          rollIntervalRef.current = null;
        }

        let res: number[];
        let droppedRoll: number | null = null;
        if (effectiveAdv !== "normal") {
          const r1 = Math.floor(Math.random() * 20) + 1;
          const r2 = Math.floor(Math.random() * 20) + 1;
          const kept = effectiveAdv === "advantage" ? Math.max(r1, r2) : Math.min(r1, r2);
          droppedRoll = effectiveAdv === "advantage" ? Math.min(r1, r2) : Math.max(r1, r2);
          res = [kept];
        } else {
          res = Array.from({ length: num }, () => Math.floor(Math.random() * dt) + 1);
        }

        const sumF = res.reduce((a, b) => a + b, 0);
        const totalF = sumF + tbFinal + fb;
        const attrL = atk !== "none" ? (systemPreset.attrs.find(a => a.key === atk)?.short ?? null) : null;
        const isCrit = num === 1 && dt === 20 && res[0] === 20;
        const isFail = num === 1 && dt === 20 && res[0] === 1;

        const r: RollRecord = {
          id: Date.now(),
          label: `${num}d${dt}`,
          res,
          mb,
          ab,
          fb,
          bpd: bpdFinal,
          tb: tbFinal,
          num,
          total: totalF,
          attrL,
          advMode: effectiveAdv,
          droppedRoll,
          isCrit,
          isFail,
          time: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
        };

        setLastR(r);
        setDispN(totalF);
        setDispRes(res);
        setHist(p => [r, ...p.slice(0, 14)]);
        setRolling(false);

        if (isCrit) playCritSound();
        else if (isFail) playCritFailSound();
        else playRollSound();

        onSendRoll({
          id: r.id,
          charName: activeChar ? activeChar.name : (isMestre ? "Mestre" : username),
          dice: `${num}d${dt}`,
          res,
          attr: attrL || "",
          advMode: effectiveAdv,
          droppedRoll,
          total: totalF,
          bpd: bpdFinal,
          fb,
          isCrit,
          isCritFail: isFail,
          isSecret,
        });
      }
    }, 50);
  };

  const systemPreset = getSystemPreset(activeChar?.systemName);
  const currentBpd = mb + (activeChar && atk !== "none" ? getAttrBonus(activeChar.bonuses, atk) : 0);
  const resMeta = activeChar ? getResourceMeta(activeChar.bonuses) : null;

  // Rolagem rápida com 1 clique no atributo da ficha
  const handleQuickAttrRoll = (key: AttrKey, shortLabel: string, fullLabel: string) => {
    if (!activeChar || rolling) return;
    const bonus = getAttrBonus(activeChar.bonuses, key);
    const dieSides = systemPreset.quickRollDie;
    const useAdv = dieSides === 20 ? advMode : "normal";

    let kept: number;
    let droppedRoll: number | null = null;
    if (useAdv !== "normal") {
      const r1 = Math.floor(Math.random() * 20) + 1;
      const r2 = Math.floor(Math.random() * 20) + 1;
      kept = useAdv === "advantage" ? Math.max(r1, r2) : Math.min(r1, r2);
      droppedRoll = useAdv === "advantage" ? Math.min(r1, r2) : Math.max(r1, r2);
    } else {
      kept = Math.floor(Math.random() * dieSides) + 1;
    }

    const total = dieSides === 100 ? kept : kept + bonus;
    const isCrit = dieSides === 20 && kept === 20;
    const isFail = dieSides === 20 && kept === 1;
    const id = Date.now();
    const skillLabel = dieSides === 100
      ? `Teste de ${fullLabel} (alvo ${bonus})`
      : `Teste de ${fullLabel}`;

    const record: RollRecord = {
      id,
      label: `1d${dieSides}`,
      res: [kept],
      mb: 0,
      ab: dieSides === 100 ? 0 : bonus,
      fb: 0,
      bpd: dieSides === 100 ? 0 : bonus,
      tb: dieSides === 100 ? 0 : bonus,
      num: 1,
      total,
      attrL: shortLabel,
      skillName: skillLabel,
      advMode: useAdv,
      droppedRoll,
      isCrit,
      isFail,
      time: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    };

    setLastR(record);
    setDispN(total);
    setDispRes([kept]);
    setHist(p => [record, ...p.slice(0, 14)]);

    if (isCrit) playCritSound();
    else if (isFail) playCritFailSound();
    else playRollSound();

    onSendRoll({
      id,
      charName: activeChar.name,
      dice: `1d${dieSides}`,
      res: [kept],
      attr: shortLabel,
      skillName: skillLabel,
      advMode: useAdv,
      droppedRoll,
      total,
      bpd: dieSides === 100 ? 0 : bonus,
      fb: 0,
      isCrit,
      isCritFail: isFail,
      isSecret,
    });
  };

  const quickBtnStyle: React.CSSProperties = {
    background: "#0f172a",
    border: "1px solid #334155",
    color: "#cbd5e1",
    borderRadius: "5px",
    padding: "2px 6px",
    fontSize: "10px",
    fontWeight: "bold",
    cursor: "pointer",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "480px", margin: "0 auto" }}>
      {activeChar && (
        <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px", flexWrap: "wrap" }}>
            {activeChar.avatarUrl && (
              <img src={activeChar.avatarUrl} alt={activeChar.name} style={{ width: "36px", height: "36px", borderRadius: "8px", objectFit: "cover", border: "1px solid #475569" }} />
            )}
            <span style={{ fontWeight: "bold", fontSize: "15px" }}>{activeChar.name}</span>
            <span style={{ background: "#0f172a", borderRadius: "10px", padding: "1px 8px", fontSize: "11px", color: "#f59e0b" }}>Nv.{activeChar.nivel}</span>
            {activeChar.systemName && activeChar.systemName !== "Sistema Próprio" && (
              <span style={{ background: `${systemPreset.accentColor}20`, border: `1px solid ${systemPreset.accentColor}44`, borderRadius: "10px", padding: "1px 7px", fontSize: "10px", color: systemPreset.accentColor, fontWeight: "bold" }}>
                {systemPreset.shortBadge}
              </span>
            )}
            {activeChar.classe && <span style={{ fontSize: "12px", color: "#94a3b8" }}>{activeChar.classe}</span>}
            {systemPreset.hasDefense && typeof activeChar.bonuses.ca === "number" && (
              <span style={{ background: "rgba(59,130,246,0.16)", border: "1px solid rgba(59,130,246,0.35)", borderRadius: "8px", padding: "1px 7px", fontSize: "11px", color: "#93c5fd", fontWeight: "bold" }}>
                🛡️ {systemPreset.defenseLabel} {activeChar.bonuses.ca}
              </span>
            )}
            {systemPreset.hasSpeed && activeChar.bonuses.speed && (
              <span style={{ background: "rgba(16,185,129,0.14)", border: "1px solid rgba(16,185,129,0.3)", borderRadius: "8px", padding: "1px 7px", fontSize: "11px", color: "#6ee7b7", fontWeight: "bold" }}>
                🏃 {activeChar.bonuses.speed}
              </span>
            )}
            {(activeChar.gold ?? 0) > 0 && <span style={{ marginLeft: "auto", fontSize: "11px", color: "#fbbf24", fontWeight: "bold" }}>🪙 {activeChar.gold}</span>}
          </div>

          <div style={{ display: "grid", gap: "8px", marginBottom: "8px" }}>
            {/* Barra HP + Ajuste Rápido */}
            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px", gap: "4px" }}>
                <span style={{ fontSize: "12px", color: "#e2e8f0", fontWeight: "bold" }}>❤️ {activeChar.hp}/{activeChar.hpMax}</span>
                {onQuickUpdateChar && (
                  <div style={{ display: "flex", gap: "3px" }}>
                    <button type="button" onClick={() => adjustStat("hp", -5)} style={{ ...quickBtnStyle, color: "#f87171" }}>−5</button>
                    <button type="button" onClick={() => adjustStat("hp", -1)} style={{ ...quickBtnStyle, color: "#f87171" }}>−1</button>
                    <button type="button" onClick={() => adjustStat("hp", 1)} style={{ ...quickBtnStyle, color: "#4ade80" }}>+1</button>
                    <button type="button" onClick={() => adjustStat("hp", 5)} style={{ ...quickBtnStyle, color: "#4ade80" }}>+5</button>
                  </div>
                )}
              </div>
              <div style={{ background: "#0f172a", borderRadius: "5px", height: "6px", overflow: "hidden" }}>
                <div style={{ background: getHpBarColor(activeChar.hp, activeChar.hpMax), width: `${calcBarPct(activeChar.hp, activeChar.hpMax)}%`, height: "100%", borderRadius: "5px", transition: "width 0.2s ease" }} />
              </div>
            </div>

            {/* Barra Mana/Vigor + Ajuste Rápido */}
            {activeChar.vigorMax > 0 && resMeta && (
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px", gap: "4px" }}>
                  <span style={{ fontSize: "12px", color: "#e2e8f0", fontWeight: "bold" }}>{resMeta.icon} {activeChar.vigor}/{activeChar.vigorMax}</span>
                  {onQuickUpdateChar && (
                    <div style={{ display: "flex", gap: "3px" }}>
                      <button type="button" onClick={() => adjustStat("vigor", -5)} style={{ ...quickBtnStyle, color: "#94a3b8" }}>−5</button>
                      <button type="button" onClick={() => adjustStat("vigor", -1)} style={{ ...quickBtnStyle, color: "#94a3b8" }}>−1</button>
                      <button type="button" onClick={() => adjustStat("vigor", 1)} style={{ ...quickBtnStyle, color: resMeta.color }}>+1</button>
                      <button type="button" onClick={() => adjustStat("vigor", 5)} style={{ ...quickBtnStyle, color: resMeta.color }}>+5</button>
                    </div>
                  )}
                </div>
                <div style={{ background: "#0f172a", borderRadius: "5px", height: "6px", overflow: "hidden" }}>
                  <div style={{ background: resMeta.color, width: `${calcBarPct(activeChar.vigor, activeChar.vigorMax)}%`, height: "100%", borderRadius: "5px", transition: "width 0.2s ease" }} />
                </div>
              </div>
            )}
          </div>

          <div style={{ marginBottom: "8px" }}>
            <div style={{ fontSize: "10px", color: "#64748b", marginBottom: "4px" }}>
              Clique em um atributo para teste rápido (1d{systemPreset.quickRollDie}):
            </div>
            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
              {systemPreset.attrs.map(a => {
                const val = getAttrBonus(activeChar.bonuses, a.key);
                return (
                  <button
                    key={a.key}
                    type="button"
                    disabled={rolling}
                    title={`Rolar teste rápido de ${a.label} (1d${systemPreset.quickRollDie}${systemPreset.quickRollDie === 100 ? "" : val >= 0 ? `+${val}` : val})`}
                    onClick={() => handleQuickAttrRoll(a.key, a.short, a.label)}
                    style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "6px", padding: "3px 7px", fontSize: "11px", color: "#e2e8f0", cursor: rolling ? "not-allowed" : "pointer", display: "inline-flex", alignItems: "center", gap: "4px" }}
                  >
                    <span style={{ fontWeight: "bold", color: "#cbd5e1" }}>{a.short}</span>
                    <span style={{ fontWeight: "bold", color: bc(val) }}>{systemPreset.quickRollDie === 100 ? val : `${val >= 0 ? "+" : ""}${val}`}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {onQuickUpdateChar && (
            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
              {CONDITIONS.map(cond => {
                const active = (activeChar.conditions ?? []).includes(cond.id);
                return (
                  <button
                    key={cond.id}
                    type="button"
                    title={cond.label}
                    onClick={() => toggleCondition(cond.id)}
                    style={{
                      background: active ? `${cond.color}25` : "#0f172a",
                      color: active ? cond.color : "#475569",
                      border: `1px solid ${active ? cond.color : "#1e293b"}`,
                      borderRadius: "10px",
                      padding: "2px 6px",
                      fontSize: "10px",
                      fontWeight: active ? "bold" : "normal",
                      cursor: "pointer",
                    }}
                  >
                    {cond.icon}{active ? ` ${cond.label}` : ""}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "10px", padding: "12px" }}>
        <label style={{ color: "#64748b", fontSize: "11px", fontWeight: "bold" }}>TIPO DE DADO</label>
        <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", marginTop: "8px" }}>
          {DICE.map(d => (
            <button key={d} onClick={() => setDt(d)} style={{ background: dt === d ? "#f59e0b" : "#111827", color: dt === d ? "#111" : "#e2e8f0", border: `2px solid ${dt === d ? "#f59e0b" : "#374151"}`, borderRadius: "8px", padding: "7px 10px", cursor: "pointer", fontWeight: "bold", fontSize: "13px", minWidth: "44px" }}>
              d{d}
            </button>
          ))}
        </div>

        {canUseAdv && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "6px", marginTop: "10px" }}>
            {([
              ["normal", "Normal", "#f59e0b"],
              ["advantage", "▲ Vantagem", "#22c55e"],
              ["disadvantage", "▼ Desvant.", "#f97316"],
            ] as const).map(([m, label, activeColor]) => {
              const active = advMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setAdvMode(m)}
                  style={{
                    background: active ? `${activeColor}22` : "#111827",
                    color: active ? activeColor : "#94a3b8",
                    border: `1px solid ${active ? activeColor : "#374151"}`,
                    borderRadius: "7px",
                    padding: "5px 4px",
                    fontSize: "11px",
                    fontWeight: "bold",
                    cursor: "pointer",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "10px", padding: "12px", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
        <div>
          <label style={{ color: "#64748b", fontSize: "11px", fontWeight: "bold" }}>Nº DADOS</label>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "6px" }}>
            <button onClick={() => setNum(n => Math.max(1, n - 1))} style={{ background: "#111827", border: "1px solid #374151", borderRadius: "6px", color: "#e2e8f0", width: "28px", height: "28px", cursor: "pointer", fontSize: "16px" }}>−</button>
            <span style={{ fontSize: "16px", fontWeight: "bold", minWidth: "22px", textAlign: "center" }}>{num}</span>
            <button onClick={() => setNum(n => Math.min(20, n + 1))} style={{ background: "#111827", border: "1px solid #374151", borderRadius: "6px", color: "#e2e8f0", width: "28px", height: "28px", cursor: "pointer", fontSize: "16px" }}>+</button>
          </div>
        </div>
        <div>
          <label style={{ color: "#64748b", fontSize: "11px", fontWeight: "bold" }}>BÔNUS/DADO</label>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "6px" }}>
            <button onClick={() => setMb(n => n - 1)} style={{ background: "#111827", border: "1px solid #374151", borderRadius: "6px", color: "#e2e8f0", width: "28px", height: "28px", cursor: "pointer", fontSize: "16px" }}>−</button>
            <span style={{ fontSize: "16px", fontWeight: "bold", minWidth: "26px", textAlign: "center", color: bc(mb) }}>{mb >= 0 ? "+" : ""}{mb}</span>
            <button onClick={() => setMb(n => n + 1)} style={{ background: "#111827", border: "1px solid #374151", borderRadius: "6px", color: "#e2e8f0", width: "28px", height: "28px", cursor: "pointer", fontSize: "16px" }}>+</button>
          </div>
        </div>
        <div>
          <label style={{ color: "#64748b", fontSize: "11px", fontWeight: "bold" }}>BÔNUS FIXO</label>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "6px" }}>
            <button onClick={() => setFb(n => n - 1)} style={{ background: "#111827", border: "1px solid #374151", borderRadius: "6px", color: "#e2e8f0", width: "28px", height: "28px", cursor: "pointer", fontSize: "16px" }}>−</button>
            <span style={{ fontSize: "16px", fontWeight: "bold", minWidth: "26px", textAlign: "center", color: bc(fb) }}>{fb >= 0 ? "+" : ""}{fb}</span>
            <button onClick={() => setFb(n => n + 1)} style={{ background: "#111827", border: "1px solid #374151", borderRadius: "6px", color: "#e2e8f0", width: "28px", height: "28px", cursor: "pointer", fontSize: "16px" }}>+</button>
          </div>
        </div>
      </div>

      {activeChar && (
        <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "10px", padding: "12px" }}>
          <label style={{ color: "#64748b", fontSize: "11px", fontWeight: "bold" }}>ATRIBUTO (bônus/dado)</label>
          <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", marginTop: "8px" }}>
            <button onClick={() => setAtk("none")} style={{ background: atk === "none" ? "#f59e0b" : "#111827", color: atk === "none" ? "#111" : "#e2e8f0", border: `1px solid ${atk === "none" ? "#f59e0b" : "#374151"}`, borderRadius: "6px", padding: "4px 10px", cursor: "pointer", fontSize: "12px" }}>Nenhum</button>
            {systemPreset.attrs.map(a => {
              const bv = getAttrBonus(activeChar.bonuses, a.key);
              return (
                <button key={a.key} onClick={() => setAtk(a.key)} style={{ background: atk === a.key ? "#f59e0b" : "#111827", color: atk === a.key ? "#111" : "#e2e8f0", border: `1px solid ${atk === a.key ? "#f59e0b" : "#374151"}`, borderRadius: "6px", padding: "4px 7px", cursor: "pointer", fontSize: "11px", display: "flex", gap: "3px", alignItems: "center" }}>
                  {a.short}<span style={{ fontWeight: "bold", color: atk === a.key ? "#333" : bc(bv) }}>{bv >= 0 ? "+" : ""}{bv}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "16px", textAlign: "center" }}>
        <div style={{ fontSize: "12px", color: "#64748b", marginBottom: "2px", display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "4px" }}>
          {!rolling && lastR?.skillName ? (
            <>
              <span style={{ color: "#c084fc", fontWeight: "bold" }}>⚡ {lastR.skillName}</span>
              <span>({lastR.label})</span>
            </>
          ) : (
            <>
              <span>{num}d{dt}</span>
              {effectiveAdv !== "normal" && (
                <span style={{ color: effectiveAdv === "advantage" ? "#4ade80" : "#fb923c", fontWeight: "bold" }}>
                  ({effectiveAdv === "advantage" ? "Vantagem" : "Desvantagem"})
                </span>
              )}
              {currentBpd !== 0 && <span style={{ color: currentBpd >= 0 ? "#4ade80" : "#f87171" }}>[{currentBpd >= 0 ? "+" : ""}{currentBpd} /dado]</span>}
              {fb !== 0 && <span style={{ color: fb >= 0 ? "#a855f7" : "#f87171" }}>[{fb >= 0 ? "+" : ""}{fb} Fixo]</span>}
            </>
          )}
        </div>

        {dispRes && (dispRes.length > 1 || typeof lastR?.droppedRoll === "number") && (
          <div style={{ fontSize: "14px", color: "#cbd5e1", fontWeight: "bold", fontFamily: "monospace", margin: "6px 0" }}>
            [ {dispRes.join(" + ")} ]
            {!rolling && typeof lastR?.droppedRoll === "number" && (
              <span style={{ color: "#64748b", textDecoration: "line-through", marginLeft: "6px" }}>({lastR.droppedRoll})</span>
            )}
          </div>
        )}

        <div
          key={lastR?.id ?? "idle"}
          style={{
            fontSize: dispN !== null && String(dispN).length > 3 ? "48px" : "66px",
            fontWeight: "bold",
            fontFamily: "var(--font-display)",
            minHeight: "82px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: lastR?.isCrit && !rolling ? "#fbbf24" : lastR?.isFail && !rolling ? "#ef4444" : "#f1f5f9",
            textShadow: lastR?.isCrit && !rolling ? "0 0 24px #fbbf24" : "none",
            animation: !rolling && lastR ? "rollPop 0.28s ease-out" : undefined,
          }}
        >
          {dispN !== null ? dispN : "—"}
        </div>

        {lastR && !rolling && (
          <div style={{ fontSize: "12px", color: "#64748b", marginBottom: "10px" }}>
            {lastR.skillName && <div style={{ color: "#c084fc", fontWeight: "bold", marginBottom: "2px" }}>⚡ {lastR.skillName}</div>}
            {lastR.isCrit && <div style={{ color: "#fbbf24", fontWeight: "bold" }}>⭐ CRÍTICO! ⭐</div>}
            {lastR.isFail && <div style={{ color: "#ef4444", fontWeight: "bold" }}>💀 FALHA CRÍTICA!</div>}

            {(lastR.bpd !== 0 || lastR.fb !== 0) && (
              <div style={{ display: "flex", justifyContent: "center", gap: "4px", marginTop: "4px" }}>
                {lastR.bpd !== 0 && <span style={{ color: lastR.bpd >= 0 ? "#4ade80" : "#f87171" }}>[{lastR.bpd >= 0 ? "+" : ""}{lastR.bpd} /dado]</span>}
                {lastR.fb !== 0 && <span style={{ color: lastR.fb >= 0 ? "#a855f7" : "#fca5a5" }}>[{lastR.fb >= 0 ? "+" : ""}{lastR.fb} Fixo]</span>}
              </div>
            )}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: "8px", justifyContent: "center", marginBottom: "12px" }}>
          <input
            type="checkbox"
            id="secret-roll"
            checked={isSecret}
            onChange={e => setIsSecret(e.target.checked)}
            style={{ cursor: "pointer", width: "16px", height: "16px", accentColor: "#f59e0b" }}
          />
          <label htmlFor="secret-roll" style={{ color: "#94a3b8", fontSize: "13px", fontWeight: "bold", cursor: "pointer", userSelect: "none" }}>
            {isMestre ? "🕵️ Rolagem Secreta (Apenas você vê)" : "🕵️ Rolagem Secreta (Apenas você e o Mestre veem)"}
          </label>
        </div>

        <button onClick={doRoll} disabled={rolling} style={{ background: rolling ? "#374151" : "#f59e0b", color: rolling ? "#64748b" : "#111", border: "none", borderRadius: "10px", padding: "12px", fontSize: "17px", fontWeight: "bold", cursor: rolling ? "not-allowed" : "pointer", width: "100%", boxShadow: rolling ? "none" : "0 4px 14px #f59e0b55" }}>
          {rolling ? "🎲 Rolando..." : "🎲 Rolar!"}
        </button>
      </div>

      {activeChar && activeChar.skills && activeChar.skills.length > 0 && (
        <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "10px", padding: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }} onClick={() => setShowSkills(s => !s)}>
            <span style={{ color: "#c084fc", fontSize: "13px", fontWeight: "bold" }}>⚡ Habilidades</span>
            <span style={{ color: "#64748b", fontSize: "12px" }}>{showSkills ? "▲" : "▼"} ({activeChar.skills.length})</span>
          </div>
          {showSkills && <div style={{ marginTop: "10px" }}><SkillPanel char={activeChar} onUseSkill={handleUseSkill} /></div>}
        </div>
      )}

      {activeChar && (activeChar.inventory?.length ?? 0) > 0 && (
        <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "10px", padding: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }} onClick={() => setShowInventory(s => !s)}>
            <span style={{ color: "#f59e0b", fontSize: "13px", fontWeight: "bold" }}>🎒 Inventário</span>
            <span style={{ color: "#64748b", fontSize: "12px" }}>{showInventory ? "▲" : "▼"} ({activeChar.inventory?.length})</span>
          </div>
          {showInventory && (
            <div style={{ marginTop: "8px", display: "grid", gap: "5px" }}>
              {activeChar.inventory?.map(it => (
                <div key={it.id} style={{ display: "flex", alignItems: "center", gap: "6px", background: "#0f172a", borderRadius: "7px", padding: "6px 8px", border: `1px solid ${it.equipped ? "#22c55e44" : "#1e293b"}` }}>
                  <span style={{ fontSize: "12px", color: it.equipped ? "#4ade80" : "#e2e8f0", flex: 1 }}>
                    {it.equipped ? "✓ " : ""}{it.name}
                  </span>
                  {onQuickUpdateChar && (
                    <button type="button" onClick={() => adjustItemQty(it.id, -1)} style={quickBtnStyle}>−</button>
                  )}
                  <span style={{ fontSize: "12px", fontWeight: "bold", color: "#fbbf24", minWidth: "24px", textAlign: "center" }}>×{it.qty}</span>
                  {onQuickUpdateChar && (
                    <button type="button" onClick={() => adjustItemQty(it.id, 1)} style={quickBtnStyle}>+</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {hist.length > 0 && (
        <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: "10px", padding: "12px" }}>
          <div style={{ color: "#64748b", fontSize: "11px", fontWeight: "bold", marginBottom: "6px" }}>HISTÓRICO LOCAL</div>
          {hist.map((r, i) => (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: "6px", padding: "4px 6px", borderRadius: "6px", background: i === 0 ? "#111827" : "transparent", marginBottom: "2px", opacity: Math.max(0.45, 1 - i * 0.06), flexWrap: "wrap" }}>
              <span style={{ fontSize: "11px", color: "#475569", minWidth: "34px" }}>{r.time}</span>
              {r.skillName && <span style={{ fontSize: "11px", color: "#c084fc", fontWeight: "bold" }}>⚡{r.skillName}</span>}
              <span style={{ fontSize: "12px", color: "#94a3b8" }}>{r.label}</span>
              {r.num > 1 && <span style={{ fontSize: "11px", color: "#cbd5e1", fontFamily: "monospace" }}>[{r.res.join(", ")}]</span>}
              {r.attrL && <span style={{ fontSize: "11px", color: "#60a5fa" }}>({r.attrL})</span>}
              {r.bpd !== 0 && <span style={{ fontSize: "11px", color: "#64748b" }}>[{r.bpd >= 0 ? "+" : ""}{r.bpd}/d]</span>}
              {r.fb !== 0 && <span style={{ fontSize: "11px", color: "#a855f7" }}>[{r.fb >= 0 ? "+" : ""}{r.fb}F]</span>}
              <span style={{ marginLeft: "auto", fontWeight: "bold", fontSize: "16px", color: r.isCrit ? "#fbbf24" : r.isFail ? "#ef4444" : "#f1f5f9" }}>{r.total}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

export default DiceRoller;
