// src/utils/adminFlags.ts
import type { AdminFeatureFlags } from "../types";

const ADMIN_FLAGS_KEY = "rpg_admin_flags";

export const DEFAULT_ADMIN_FLAGS: AdminFeatureFlags = {
  canvasTelemetry: true,
  qaSimulator: true,
};

export const loadAdminFlags = (): AdminFeatureFlags => {
  try {
    const raw = localStorage.getItem(ADMIN_FLAGS_KEY);
    if (!raw) return DEFAULT_ADMIN_FLAGS;
    const parsed = JSON.parse(raw) as Partial<AdminFeatureFlags>;
    return {
      canvasTelemetry: parsed.canvasTelemetry ?? DEFAULT_ADMIN_FLAGS.canvasTelemetry,
      qaSimulator: parsed.qaSimulator ?? DEFAULT_ADMIN_FLAGS.qaSimulator,
    };
  } catch {
    return DEFAULT_ADMIN_FLAGS;
  }
};

export const saveAdminFlags = (flags: AdminFeatureFlags): void => {
  try {
    localStorage.setItem(ADMIN_FLAGS_KEY, JSON.stringify(flags));
  } catch {
    // ignore storage quota errors
  }
};
