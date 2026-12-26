// src/utils/diceFormula.ts

export interface ParsedDiceTerm {
  count: number;
  sides: number;
  sign: 1 | -1;
}

export interface ParsedFormula {
  terms: ParsedDiceTerm[];
  flatBonus: number;
  normalized: string;
}

export interface FormulaRollResult {
  rolls: number[];
  flatBonus: number;
  total: number;
  label: string;
  isCrit: boolean;
  isFail: boolean;
}

/**
 * Interpreta fórmulas de RPG como "2d6+3", "1d8", "d20-1", "2d6 + 1d4 + 2".
 * Retorna null se não houver nenhum termo de dado válido.
 */
export function parseDiceFormula(raw: string): ParsedFormula | null {
  const cleaned = raw.toLowerCase().replace(/\s+/g, "");
  if (!cleaned) return null;

  const tokenRegex = /([+-]?)(?:(\d*)d(\d+)|(\d+))/g;
  const terms: ParsedDiceTerm[] = [];
  let flatBonus = 0;
  let matchedAny = false;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    matchedAny = true;
    const sign: 1 | -1 = match[1] === "-" ? -1 : 1;
    if (match[3]) {
      const count = Math.min(30, Math.max(1, match[2] ? parseInt(match[2], 10) : 1));
      const sides = Math.min(1000, Math.max(2, parseInt(match[3], 10)));
      terms.push({ count, sides, sign });
    } else if (match[4]) {
      flatBonus += sign * parseInt(match[4], 10);
    }
  }

  if (!matchedAny || terms.length === 0) return null;

  const parts = terms.map((t, i) => `${i > 0 || t.sign < 0 ? (t.sign < 0 ? "-" : "+") : ""}${t.count}d${t.sides}`);
  if (flatBonus !== 0) {
    parts.push(`${flatBonus > 0 ? "+" : ""}${flatBonus}`);
  }

  return { terms, flatBonus, normalized: parts.join("") };
}

export function rollParsedFormula(parsed: ParsedFormula): FormulaRollResult {
  const rolls: number[] = [];
  let diceSum = 0;

  for (const term of parsed.terms) {
    for (let i = 0; i < term.count; i++) {
      const val = Math.floor(Math.random() * term.sides) + 1;
      rolls.push(term.sign < 0 ? -val : val);
      diceSum += term.sign * val;
    }
  }

  const singleD20 = parsed.terms.length === 1 && parsed.terms[0].count === 1 && parsed.terms[0].sides === 20 && parsed.terms[0].sign === 1;
  return {
    rolls,
    flatBonus: parsed.flatBonus,
    total: diceSum + parsed.flatBonus,
    label: parsed.normalized,
    isCrit: singleD20 && rolls[0] === 20,
    isFail: singleD20 && rolls[0] === 1,
  };
}

/** Extrai custo numérico de textos como "60 Vigor", "15 Mana", "20". */
export function parseResourceCost(raw: string): number | null {
  const match = raw.match(/\d+/);
  if (!match) return null;
  const val = parseInt(match[0], 10);
  return Number.isFinite(val) && val > 0 ? val : null;
}
