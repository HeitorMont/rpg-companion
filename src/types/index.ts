// src/types/index.ts

export type AttrKey = "for" | "des" | "con" | "int" | "sab" | "car" | "sob" | "sor" | "fe";

export type ResourceName = "Vigor" | "Mana";

export type Role = "mestre" | "jogador" | "espectador";

export type CanvasTool = "pan" | "select" | "pen" | "eraser" | "ping";

export interface User {
  id: string;
  username: string;
  isAdmin: boolean;
}

export interface AdminFeatureFlags {
  canvasTelemetry: boolean;
  qaSimulator: boolean;
}

export interface Skill {
  id: string;
  name: string;
  type: "passiva" | "ativa" | "ataque" | "especial" | string;
  description: string;
  cost: string;
  damage: string;
  cooldown: string;
}

export interface Bonuses {
  for: number;
  des: number;
  con: number;
  int: number;
  sab: number;
  car: number;
  sob: number;
  sor: number;
  fe: number;
  resourceName?: ResourceName;
}

export interface Character {
  id: string;
  owner: string;
  name: string;
  classe: string;
  raca: string;
  nivel: number;
  hp: number;
  hpMax: number;
  vigor: number;
  vigorMax: number;
  bonuses: Bonuses;
  skills: Skill[];
  notes: string;
}

export interface Lobby {
  id: string;
  name: string;
  ownerId: string;
  ownerUserId: string;
  isPublic: boolean;
  createdAt: number;
}

export interface Member {
  username: string;
  role: Role;
  charId: string | null;
  lobbyId: string;
  ts: number;
  color?: string;
}

export interface ImageObj {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  dataUrl: string;
  layer: "map" | "token" | string;
}

export interface Point {
  x: number;
  y: number;
}

export interface Linha {
  tool: string;
  color: string;
  brush: number;
  points: Point[];
}

export interface PingObj {
  id: string;
  x: number;
  y: number;
  color: string;
  ts: number;
}

export interface SelectionBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RollRecord {
  id: number;
  label: string;
  res: number[];
  mb: number;
  ab: number;
  fb: number;
  bpd: number;
  tb: number;
  num: number;
  total: number;
  attrL: string | null;
  isCrit: boolean;
  isFail: boolean;
  time: string;
}

export interface RollBroadcast {
  id: number;
  charName: string;
  dice: string;
  res: number[];
  attr: string;
  total: number;
  bpd: number;
  fb: number;
  isCrit: boolean;
  isCritFail: boolean;
  isSecret: boolean;
}

// ── Linhas retornadas pelo Supabase ──────────────────────────────────────────

export interface CharacterRow {
  id: string;
  user_id?: string;
  owner: string;
  name: string;
  classe: string;
  raca: string;
  nivel: number;
  hp: number;
  hp_max: number;
  vigor: number;
  vigor_max: number;
  bonuses: Bonuses | null;
  skills: Skill[] | null;
  notes: string | null;
}

export interface LobbyRow {
  id: string;
  name: string;
  owner_id: string;
  owner_user_id: string;
  is_public: boolean;
  created_at: number;
}

export interface MemberRow {
  lobby_id: string;
  user_id?: string;
  username: string;
  role: string;
  char_id?: string | null;
  ts: number;
  color?: string | null;
}
