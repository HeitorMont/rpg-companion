import type { AttrKey, Bonuses, ResourceName, TimeOfDay, WeatherType } from "../types";

// 🎲 Tipos de dados disponíveis para a rolagem no painel do jogador/mestre
export const DICE = [4, 6, 8, 10, 12, 20, 100] as const;

// 📊 Lista de atributos dos personagens.
// Usado para gerar os botões de rolagem e os campos da ficha de personagem.
export const ATTRS: ReadonlyArray<{ key: AttrKey; short: string; label: string }> = [
  { key: "for", short: "FOR", label: "Força" },
  { key: "des", short: "DES", label: "Destreza" },
  { key: "con", short: "CON", label: "Constituição" },
  { key: "int", short: "INT", label: "Inteligência" },
  { key: "sab", short: "SAB", label: "Sabedoria" },
  { key: "car", short: "CAR", label: "Carisma" },
  { key: "sob", short: "SOB", label: "Sobrevivência" },
  { key: "sor", short: "SOR", label: "Sorte" },
  { key: "fe", short: "FÉ", label: "Fé" },
];

// 🎨 Paleta de cores da caneta de desenho (Mesa Virtual / Canvas)
export const PAL = [
  "#ef4444", "#3b82f6", "#22c55e", "#eab208", "#a855f7", "#f97316",
  "#ffffff", "#94a3b8", "#1cd3f3", "#ec4899", "#074b29", "#000000",
];

// ⚡ Cores baseadas no Tipo de Habilidade (Type Colors)
export const TC: Record<string, string> = {
  passiva: "#60a5fa",
  ativa: "#f59e0b",
  ataque: "#ef4444",
  especial: "#a855f7",
};

// 🛡️ Ícones baseados no Tipo de Habilidade (Type Icons)
export const TI: Record<string, string> = {
  passiva: "🛡️",
  ativa: "⚡",
  ataque: "⚔️",
  especial: "✨",
};

// 🚦 Função de Cor do Bônus (Bonus Color)
export const bc = (v: number) => (v > 0 ? "#4ade80" : v < 0 ? "#f87171" : "#475569");

// 🧮 Helpers seguros de ficha (evitam divisão por zero e `as any`)
export const getAttrBonus = (bonuses: Bonuses | undefined | null, key: AttrKey): number => {
  const val = bonuses?.[key];
  return typeof val === "number" && Number.isFinite(val) ? val : 0;
};

const RESOURCE_STYLE_MAP: Record<ResourceName, { icon: string; color: string }> = {
  Vigor: { icon: "⚡", color: "#f59e0b" },
  Mana: { icon: "💧", color: "#3b82f6" },
  PE: { icon: "⚡", color: "#a855f7" },
  PM: { icon: "💧", color: "#3b82f6" },
  Sanidade: { icon: "🧠", color: "#10b981" },
  Espaços: { icon: "✨", color: "#6366f1" },
  Foco: { icon: "🔮", color: "#38bdf8" },
  Vontade: { icon: "🧠", color: "#8b5cf6" },
  Sangue: { icon: "🩸", color: "#dc2626" },
};

export const getResourceMeta = (
  bonuses: Bonuses | undefined | null,
): { name: ResourceName; icon: string; color: string } => {
  const name = bonuses?.resourceName && bonuses.resourceName in RESOURCE_STYLE_MAP
    ? bonuses.resourceName
    : "Vigor";
  const meta = RESOURCE_STYLE_MAP[name];
  return { name, icon: meta.icon, color: meta.color };
};

export const calcBarPct = (current: number, max: number): number => {
  if (!Number.isFinite(current) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.max(0, Math.min(100, (current / max) * 100));
};

export const getHpBarColor = (current: number, max: number): string => {
  const ratio = max > 0 ? current / max : 0;
  return ratio > 0.5 ? "#22c55e" : ratio > 0.25 ? "#eab308" : "#ef4444";
};

// 🩸 Condições / Status de combate
export const CONDITIONS: ReadonlyArray<{ id: string; icon: string; label: string; color: string }> = [
  { id: "sangrando", icon: "🩸", label: "Sangrando", color: "#ef4444" },
  { id: "envenenado", icon: "☠️", label: "Envenenado", color: "#22c55e" },
  { id: "atordoado", icon: "⚡", label: "Atordoado", color: "#eab308" },
  { id: "queimando", icon: "🔥", label: "Queimando", color: "#f97316" },
  { id: "lento", icon: "❄️", label: "Lento", color: "#38bdf8" },
  { id: "protegido", icon: "🛡️", label: "Protegido", color: "#60a5fa" },
  { id: "buffado", icon: "✨", label: "Buffado", color: "#c084fc" },
  { id: "invisivel", icon: "👁️", label: "Invisível", color: "#94a3b8" },
];

export const TIMES_OF_DAY: ReadonlyArray<{ id: TimeOfDay; icon: string; label: string }> = [
  { id: "amanhecer", icon: "🌅", label: "Amanhecer" },
  { id: "dia", icon: "☀️", label: "Dia" },
  { id: "entardecer", icon: "🌇", label: "Entardecer" },
  { id: "noite", icon: "🌙", label: "Noite" },
];

export const WEATHERS: ReadonlyArray<{ id: WeatherType; icon: string; label: string }> = [
  { id: "limpo", icon: "🌤️", label: "Limpo" },
  { id: "nublado", icon: "☁️", label: "Nublado" },
  { id: "chuva", icon: "🌧️", label: "Chuva" },
  { id: "tempestade", icon: "⛈️", label: "Tempestade" },
  { id: "neblina", icon: "🌫️", label: "Neblina" },
  { id: "neve", icon: "❄️", label: "Neve" },
];

// 💅 Estilo padrão para os Inputs e Selects do sistema
export const I = {
  background: "#111827",
  border: "1px solid #374151",
  borderRadius: "8px",
  padding: "8px 10px",
  color: "#e5e7eb",
  fontSize: "14px",
  width: "100%",
  boxSizing: "border-box" as const,
};
