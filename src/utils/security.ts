// src/utils/security.ts
// Helpers de validação, normalização e rate limiting local (complemento ao Supabase Auth).

const AUTH_EMAIL_DOMAIN = "users.rpgcompanion.app";
const MAX_ATTEMPTS      = 5;
const LOCKOUT_MS        = 5 * 60 * 1000; // 5 minutos

/**
 * Converte um nome de usuário em um e-mail determinístico para o Supabase Auth,
 * mantendo a experiência simples de login apenas com Usuário + Senha.
 */
export const usernameToAuthEmail = (username: string): string =>
  `${username.trim().toLowerCase()}@${AUTH_EMAIL_DOMAIN}`;

// ── Rate limiting local de UX (complementa o rate limit do servidor) ──────────

interface AttemptRecord {
  count: number;
  lockedUntil: number;
}

const attemptKey = (username: string) =>
  `rpg_attempts_${username.toLowerCase()}`;

const getAttempts = (username: string): AttemptRecord => {
  try {
    const raw = localStorage.getItem(attemptKey(username));
    return raw ? (JSON.parse(raw) as AttemptRecord) : { count: 0, lockedUntil: 0 };
  } catch {
    return { count: 0, lockedUntil: 0 };
  }
};

export const checkRateLimit = (username: string): number | null => {
  const { lockedUntil } = getAttempts(username);
  if (lockedUntil > Date.now()) return lockedUntil - Date.now();
  return null;
};

export const recordFailedAttempt = (username: string): void => {
  const state = getAttempts(username);
  const newCount = state.count + 1;
  const updated: AttemptRecord = {
    count: newCount,
    lockedUntil: newCount >= MAX_ATTEMPTS ? Date.now() + LOCKOUT_MS : state.lockedUntil,
  };
  localStorage.setItem(attemptKey(username), JSON.stringify(updated));
};

export const clearAttempts = (username: string): void =>
  localStorage.removeItem(attemptKey(username));

export const remainingAttempts = (username: string): number =>
  Math.max(0, MAX_ATTEMPTS - getAttempts(username).count);

export const formatLockout = (ms: number): string => {
  const secs = Math.ceil(ms / 1000);
  return secs < 60 ? `${secs}s` : `${Math.ceil(secs / 60)}min`;
};

// ── Validação de entrada ──────────────────────────────────────────────────────

interface ValidationResult {
  ok: boolean;
  message?: string;
}

export const validateUsername = (raw: string): ValidationResult => {
  const v = raw.trim();
  if (v.length < 3)  return { ok: false, message: "Mínimo de 3 caracteres." };
  if (v.length > 20) return { ok: false, message: "Máximo de 20 caracteres." };
  if (!/^[a-zA-Z0-9_-]+$/.test(v))
    return { ok: false, message: "Apenas letras, números, _ e -." };
  return { ok: true };
};

export const validatePassword = (raw: string): ValidationResult => {
  if (raw.length < 6)  return { ok: false, message: "Mínimo de 6 caracteres." };
  if (raw.length > 72) return { ok: false, message: "Máximo de 72 caracteres." };
  return { ok: true };
};

export const validateLobbyName = (raw: string): ValidationResult => {
  const v = raw.trim();
  if (v.length < 2)  return { ok: false, message: "Mínimo de 2 caracteres." };
  if (v.length > 40) return { ok: false, message: "Máximo de 40 caracteres." };
  return { ok: true };
};

/**
 * Valida o formato de um lobby ID antes de usar em caminhos de storage.
 * Previne path traversal (ex: "../outro-lobby/arquivo").
 */
export const isValidLobbyId = (id: string): boolean =>
  /^[a-z0-9]{10,40}$/.test(id);

/** Remove tags HTML e normaliza espaços. */
export const sanitize = (raw: string): string =>
  raw.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
