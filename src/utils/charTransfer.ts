// src/utils/charTransfer.ts
import type { Bonuses, Character, InventoryItem, Skill } from "../types";

const mkId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

const DEFAULT_BONUSES: Bonuses = {
  for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0, sob: 0, sor: 0, fe: 0, resourceName: "Vigor",
};

export function exportCharacterJson(char: Character): void {
  const payload = {
    version: 3,
    exportedAt: new Date().toISOString(),
    character: {
      name: char.name,
      systemName: char.systemName || "Sistema Próprio",
      classe: char.classe,
      raca: char.raca,
      nivel: char.nivel,
      hp: char.hp,
      hpMax: char.hpMax,
      vigor: char.vigor,
      vigorMax: char.vigorMax,
      bonuses: char.bonuses,
      skills: char.skills,
      notes: char.notes,
      avatarUrl: char.avatarUrl || "",
      inventory: char.inventory || [],
      gold: char.gold ?? 0,
      conditions: char.conditions || [],
    },
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeName = (char.name || "personagem").toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
  a.href = url;
  a.download = `ficha-${safeName}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedCharacterJson(rawText: string, owner: string): Character | null {
  try {
    const parsed = JSON.parse(rawText) as { character?: Partial<Character> } & Partial<Character>;
    const src = parsed.character ?? parsed;
    if (!src || typeof src.name !== "string" || !src.name.trim()) return null;

    const toInt = (v: unknown, fallback: number) =>
      typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback;

    const skills: Skill[] = Array.isArray(src.skills)
      ? src.skills.map(s => ({
          id: mkId(),
          name: String(s?.name ?? ""),
          type: String(s?.type ?? "ativa"),
          description: String(s?.description ?? ""),
          cost: String(s?.cost ?? ""),
          damage: String(s?.damage ?? ""),
          cooldown: String(s?.cooldown ?? ""),
        }))
      : [];

    const inventory: InventoryItem[] = Array.isArray(src.inventory)
      ? src.inventory.map(item => ({
          id: mkId(),
          name: String(item?.name ?? ""),
          qty: Math.max(0, toInt(item?.qty, 1)),
          equipped: Boolean(item?.equipped),
          notes: item?.notes ? String(item.notes) : "",
        }))
      : [];

    return {
      id: mkId(),
      owner,
      name: src.name.trim().slice(0, 60),
      systemName: typeof src.systemName === "string" && src.systemName.trim() ? src.systemName.trim() : "Sistema Próprio",
      classe: String(src.classe ?? "").slice(0, 40),
      raca: String(src.raca ?? "").slice(0, 40),
      nivel: Math.max(1, toInt(src.nivel, 1)),
      hp: Math.max(0, toInt(src.hp, 10)),
      hpMax: Math.max(0, toInt(src.hpMax, 10)),
      vigor: Math.max(0, toInt(src.vigor, 0)),
      vigorMax: Math.max(0, toInt(src.vigorMax, 0)),
      bonuses: {
        ...DEFAULT_BONUSES,
        ...(src.bonuses || {}),
      },
      skills,
      notes: String(src.notes ?? ""),
      avatarUrl: typeof src.avatarUrl === "string" ? src.avatarUrl : "",
      inventory,
      gold: Math.max(0, toInt(src.gold, 0)),
      conditions: Array.isArray(src.conditions) ? src.conditions.map(String) : [],
    };
  } catch {
    return null;
  }
}
