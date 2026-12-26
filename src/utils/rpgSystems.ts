// src/utils/rpgSystems.ts
import type { AttrKey, ResourceName } from "../types";

export interface SystemAttrDef {
  key: AttrKey;
  short: string;
  label: string;
}

export interface RpgSystemPreset {
  name: string;
  shortBadge: string;
  accentColor: string;
  attrs: ReadonlyArray<SystemAttrDef>;
  defaultResource: ResourceName;
  resourceOptions: ReadonlyArray<ResourceName>;
  hasDefense: boolean;
  defenseLabel: string;
  defaultDefense: number;
  hasSpeed: boolean;
  speedLabel: string;
  defaultSpeed: string;
  classLabel: string;
  classPlaceholder: string;
  raceLabel: string;
  racePlaceholder: string;
  levelLabel: string;
  quickRollDie: 10 | 20 | 100;
}

export const RPG_SYSTEM_PRESETS: ReadonlyArray<RpgSystemPreset> = [
  {
    name: "Sistema Próprio",
    shortBadge: "Próprio",
    accentColor: "#f59e0b",
    attrs: [
      { key: "for", short: "FOR", label: "Força" },
      { key: "des", short: "DES", label: "Destreza" },
      { key: "con", short: "CON", label: "Constituição" },
      { key: "int", short: "INT", label: "Inteligência" },
      { key: "sab", short: "SAB", label: "Sabedoria" },
      { key: "car", short: "CAR", label: "Carisma" },
      { key: "sob", short: "SOB", label: "Sobrevivência" },
      { key: "sor", short: "SOR", label: "Sorte" },
      { key: "fe", short: "FÉ", label: "Fé" },
    ],
    defaultResource: "Vigor",
    resourceOptions: ["Vigor", "Mana"],
    hasDefense: false,
    defenseLabel: "Defesa",
    defaultDefense: 10,
    hasSpeed: false,
    speedLabel: "Desloc.",
    defaultSpeed: "",
    classLabel: "CLASSE",
    classPlaceholder: "Guerreiro",
    raceLabel: "RAÇA",
    racePlaceholder: "Humano",
    levelLabel: "NÍVEL",
    quickRollDie: 20,
  },
  {
    name: "D&D 5e",
    shortBadge: "D&D 5e",
    accentColor: "#ef4444",
    attrs: [
      { key: "for", short: "FOR", label: "Força" },
      { key: "des", short: "DES", label: "Destreza" },
      { key: "con", short: "CON", label: "Constituição" },
      { key: "int", short: "INT", label: "Inteligência" },
      { key: "sab", short: "SAB", label: "Sabedoria" },
      { key: "car", short: "CAR", label: "Carisma" },
    ],
    defaultResource: "Espaços",
    resourceOptions: ["Espaços", "Mana", "Vigor"],
    hasDefense: true,
    defenseLabel: "CA",
    defaultDefense: 10,
    hasSpeed: true,
    speedLabel: "DESLOC.",
    defaultSpeed: "9m",
    classLabel: "CLASSE",
    classPlaceholder: "Paladino",
    raceLabel: "RAÇA",
    racePlaceholder: "Elfo",
    levelLabel: "NÍVEL",
    quickRollDie: 20,
  },
  {
    name: "Ordem Paranormal",
    shortBadge: "Ordem",
    accentColor: "#a855f7",
    attrs: [
      { key: "des", short: "AGI", label: "Agilidade" },
      { key: "for", short: "FOR", label: "Força" },
      { key: "int", short: "INT", label: "Intelecto" },
      { key: "car", short: "PRE", label: "Presença" },
      { key: "con", short: "VIG", label: "Vigor" },
    ],
    defaultResource: "PE",
    resourceOptions: ["PE", "Sanidade"],
    hasDefense: true,
    defenseLabel: "Defesa",
    defaultDefense: 10,
    hasSpeed: true,
    speedLabel: "DESLOC.",
    defaultSpeed: "9m",
    classLabel: "CLASSE",
    classPlaceholder: "Ocultista",
    raceLabel: "ORIGEM",
    racePlaceholder: "Acadêmico",
    levelLabel: "NEX %",
    quickRollDie: 20,
  },
  {
    name: "Tormenta20",
    shortBadge: "T20",
    accentColor: "#f97316",
    attrs: [
      { key: "for", short: "FOR", label: "Força" },
      { key: "des", short: "DES", label: "Destreza" },
      { key: "con", short: "CON", label: "Constituição" },
      { key: "int", short: "INT", label: "Inteligência" },
      { key: "sab", short: "SAB", label: "Sabedoria" },
      { key: "car", short: "CAR", label: "Carisma" },
    ],
    defaultResource: "PM",
    resourceOptions: ["PM", "Mana"],
    hasDefense: true,
    defenseLabel: "Defesa",
    defaultDefense: 10,
    hasSpeed: true,
    speedLabel: "DESLOC.",
    defaultSpeed: "9m",
    classLabel: "CLASSE",
    classPlaceholder: "Arcanista",
    raceLabel: "RAÇA",
    racePlaceholder: "Qareen",
    levelLabel: "NÍVEL",
    quickRollDie: 20,
  },
  {
    name: "Call of Cthulhu",
    shortBadge: "CoC",
    accentColor: "#22c55e",
    attrs: [
      { key: "for", short: "FOR", label: "Força" },
      { key: "con", short: "CON", label: "Constituição" },
      { key: "sob", short: "TAM", label: "Tamanho" },
      { key: "des", short: "DES", label: "Destreza" },
      { key: "car", short: "APA", label: "Aparência" },
      { key: "int", short: "INT", label: "Inteligência" },
      { key: "fe", short: "POD", label: "Poder" },
      { key: "sab", short: "EDU", label: "Educação" },
    ],
    defaultResource: "Sanidade",
    resourceOptions: ["Sanidade", "PM"],
    hasDefense: false,
    defenseLabel: "Esquiva",
    defaultDefense: 0,
    hasSpeed: true,
    speedLabel: "MOV.",
    defaultSpeed: "8",
    classLabel: "OCUPAÇÃO",
    classPlaceholder: "Detetive",
    raceLabel: "ORIGEM",
    racePlaceholder: "Arkham",
    levelLabel: "IDADE",
    quickRollDie: 100,
  },
  {
    name: "Pathfinder 2e",
    shortBadge: "PF2e",
    accentColor: "#3b82f6",
    attrs: [
      { key: "for", short: "FOR", label: "Força" },
      { key: "des", short: "DES", label: "Destreza" },
      { key: "con", short: "CON", label: "Constituição" },
      { key: "int", short: "INT", label: "Inteligência" },
      { key: "sab", short: "SAB", label: "Sabedoria" },
      { key: "car", short: "CAR", label: "Carisma" },
    ],
    defaultResource: "Foco",
    resourceOptions: ["Foco", "Mana", "Espaços"],
    hasDefense: true,
    defenseLabel: "CA",
    defaultDefense: 10,
    hasSpeed: true,
    speedLabel: "DESLOC.",
    defaultSpeed: "7.5m",
    classLabel: "CLASSE",
    classPlaceholder: "Patrulheiro",
    raceLabel: "ANCESTRAL.",
    racePlaceholder: "Anão",
    levelLabel: "NÍVEL",
    quickRollDie: 20,
  },
  {
    name: "Vampiro: A Máscara",
    shortBadge: "VTM",
    accentColor: "#dc2626",
    attrs: [
      { key: "for", short: "FOR", label: "Força" },
      { key: "des", short: "DES", label: "Destreza" },
      { key: "con", short: "VIG", label: "Vigor" },
      { key: "car", short: "CAR", label: "Carisma" },
      { key: "sob", short: "MAN", label: "Manipulação" },
      { key: "sor", short: "COM", label: "Compostura" },
      { key: "int", short: "INT", label: "Inteligência" },
      { key: "sab", short: "RAC", label: "Raciocínio" },
      { key: "fe", short: "PER", label: "Perseverança" },
    ],
    defaultResource: "Vontade",
    resourceOptions: ["Vontade", "Sangue"],
    hasDefense: false,
    defenseLabel: "Defesa",
    defaultDefense: 0,
    hasSpeed: false,
    speedLabel: "Desloc.",
    defaultSpeed: "",
    classLabel: "CLÃ",
    classPlaceholder: "Toreador",
    raceLabel: "SEITA / PRED.",
    racePlaceholder: "Camarilla",
    levelLabel: "POT. SANGUE",
    quickRollDie: 10,
  },
];

export const RPG_SYSTEM_NAMES = RPG_SYSTEM_PRESETS.map(p => p.name);

export function getSystemPreset(systemName?: string | null): RpgSystemPreset {
  if (!systemName) return RPG_SYSTEM_PRESETS[0];
  return RPG_SYSTEM_PRESETS.find(p => p.name === systemName) ?? RPG_SYSTEM_PRESETS[0];
}
