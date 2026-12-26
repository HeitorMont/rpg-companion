// src/utils/soundFx.ts
// Efeitos sonoros leves sintetizados via Web Audio API (sem arquivos externos, com mute salvo)

const SOUND_PREF_KEY = "rpg_sound_enabled";

let sharedCtx: AudioContext | null = null;

export const isSoundEnabled = (): boolean => {
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY);
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
};

export const setSoundEnabled = (enabled: boolean): void => {
  try {
    localStorage.setItem(SOUND_PREF_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
};

const getAudioCtx = (): AudioContext | null => {
  if (typeof window === "undefined" || !isSoundEnabled()) return null;
  try {
    if (!sharedCtx) {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      sharedCtx = new AudioCtor();
    }
    if (sharedCtx.state === "suspended") {
      void sharedCtx.resume();
    }
    return sharedCtx;
  } catch {
    return null;
  }
};

const playTone = (freq: number, duration: number, type: OscillatorType, gainVal: number, delay = 0) => {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
};

export const playRollSound = (): void => {
  playTone(320, 0.06, "triangle", 0.08, 0);
  playTone(440, 0.06, "triangle", 0.08, 0.05);
  playTone(580, 0.09, "sine", 0.09, 0.1);
};

export const playCritSound = (): void => {
  playTone(523.25, 0.14, "triangle", 0.12, 0);      // C5
  playTone(659.25, 0.14, "triangle", 0.12, 0.09);   // E5
  playTone(783.99, 0.18, "triangle", 0.14, 0.18);   // G5
  playTone(1046.5, 0.35, "sine", 0.15, 0.27);       // C6
};

export const playCritFailSound = (): void => {
  playTone(220, 0.18, "sawtooth", 0.08, 0);
  playTone(185, 0.22, "sawtooth", 0.08, 0.14);
  playTone(138, 0.34, "sawtooth", 0.09, 0.28);
};

export const playPingSound = (): void => {
  playTone(880, 0.12, "sine", 0.09, 0);
  playTone(1174.6, 0.18, "sine", 0.08, 0.08);
};

export const playTurnSound = (): void => {
  playTone(440, 0.12, "sine", 0.08, 0);
  playTone(660, 0.18, "sine", 0.1, 0.1);
};
