// src/types/index.ts

export type AttrKey = "for" | "des" | "con" | "int" | "sab" | "car" | "sob" | "sor" | "fe";

export type ResourceName =
  | "Vigor"
  | "Mana"
  | "PE"
  | "PM"
  | "Sanidade"
  | "Espaços"
  | "Foco"
  | "Vontade"
  | "Sangue";

export type Role = "mestre" | "jogador" | "espectador";

export type CanvasTool =
  | "pan"
  | "select"
  | "pen"
  | "eraser"
  | "ping"
  | "ruler"
  | "area"
  | "fog_reveal"
  | "fog_hide";

export type AdvMode = "normal" | "advantage" | "disadvantage";

export type TimeOfDay = "amanhecer" | "dia" | "entardecer" | "noite";
export type WeatherType = "limpo" | "nublado" | "chuva" | "tempestade" | "neblina" | "neve";

export interface User {
  id: string;
  username: string;
  isAdmin: boolean;
  avatarUrl?: string;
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

export interface InventoryItem {
  id: string;
  name: string;
  qty: number;
  equipped?: boolean;
  notes?: string;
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
  ca?: number;
  speed?: string;
}

export interface Character {
  id: string;
  owner: string;
  name: string;
  systemName?: string;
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
  avatarUrl?: string;
  inventory?: InventoryItem[];
  gold?: number;
  conditions?: string[];
}

export interface Lobby {
  id: string;
  name: string;
  ownerId: string;
  ownerUserId: string;
  isPublic: boolean;
  createdAt: number;
  systemName?: string;
  description?: string;
  allowSpectatorChat?: boolean;
  showNpcHp?: boolean;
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
  label?: string;
  hp?: number;
  hpMax?: number;
  borderColor?: string;
  ownerUsername?: string;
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

export interface FogStroke {
  id: string;
  mode: "reveal" | "hide";
  radius: number;
  points: Point[];
}

export interface RulerMeasurement {
  start: Point;
  end: Point;
  kind?: "line" | "area";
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
  skillName?: string;
  advMode?: AdvMode;
  droppedRoll?: number | null;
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
  skillName?: string;
  advMode?: AdvMode;
  droppedRoll?: number | null;
  total: number;
  bpd: number;
  fb: number;
  isCrit: boolean;
  isCritFail: boolean;
  isSecret: boolean;
  // Suporte a chat integrado e sussurros
  entryKind?: "roll" | "chat" | "whisper";
  message?: string;
  senderUsername?: string;
  whisperTo?: string;
}

export interface Combatant {
  id: string;
  name: string;
  init: number;
  isNpc: boolean;
  hp?: number;
  hpMax?: number;
  charId?: string | null;
  ownerUsername?: string;
  avatarUrl?: string;
  conditions?: string[];
}

export interface CombatState {
  entries: Combatant[];
  turnIndex: number;
  round: number;
  active: boolean;
}

export interface SceneState {
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  dayCount: number;
  showBanner: boolean;
}

export interface HandoutPayload {
  id: string;
  title: string;
  imageUrl: string;
  sender: string;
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
  avatar_url?: string | null;
  inventory?: InventoryItem[] | null;
  gold?: number | null;
  conditions?: string[] | null;
  system_name?: string | null;
}

export interface LobbyRow {
  id: string;
  name: string;
  owner_id: string;
  owner_user_id: string;
  is_public: boolean;
  created_at: number;
  system_name?: string | null;
  description?: string | null;
  allow_spectator_chat?: boolean | null;
  show_npc_hp?: boolean | null;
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

export interface RollLogRow {
  id: number;
  lobby_id: string;
  user_id: string;
  char_name: string;
  dice: string;
  res: number[] | null;
  attr: string;
  skill_name: string;
  total: number;
  bpd: number;
  fb: number;
  is_crit: boolean;
  is_crit_fail: boolean;
  is_secret: boolean;
  adv_mode: string;
  created_at: number;
  entry_kind?: string | null;
  message?: string | null;
  sender_username?: string | null;
  whisper_to?: string | null;
}
