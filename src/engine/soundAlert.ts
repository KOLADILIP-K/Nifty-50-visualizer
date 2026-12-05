let sharedAudioCtx: AudioContext | null = null;
let lastPlayedAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

export function playSignalSound(
  direction: "BULLISH" | "BEARISH" | "CUSTOM",
  volume = 0.6,
  cooldownMs = 1200,
  force = false
): boolean {
  const now = Date.now();
  if (!force && now - lastPlayedAt < cooldownMs) {
    return false;
  }

  const ctx = getAudioContext();
  if (!ctx) return false;
  lastPlayedAt = now;

  const t0 = ctx.currentTime;
  const freqs =
    direction === "BEARISH" ? [660, 440] : direction === "BULLISH" ? [523.25, 783.99] : [587.33, 880];

  const clampedVol = Math.max(0.02, Math.min(1, volume)) * 0.25;

  freqs.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t0 + idx * 0.11);

    gain.gain.setValueAtTime(0.0001, t0 + idx * 0.11);
    gain.gain.exponentialRampToValueAtTime(clampedVol, t0 + idx * 0.11 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + idx * 0.11 + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0 + idx * 0.11);
    osc.stop(t0 + idx * 0.11 + 0.2);
  });

  return true;
}
