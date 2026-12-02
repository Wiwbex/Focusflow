import type { Settings } from '../types';

let context: AudioContext | null = null;

function ensureContext(): AudioContext | null {
  try {
    if (!context) context = new AudioContext();
    if (context.state === 'suspended') void context.resume();
    return context;
  } catch {
    return null;
  }
}

/** Soft two-note chime generated locally with the Web Audio API. */
export function playChime(volume: number, settings?: Pick<Settings, 'volume'>): void {
  const level = Math.min(1, Math.max(0, settings ? settings.volume : volume));
  if (level <= 0) return;
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.28 * level, now + 0.04);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
  master.connect(ctx.destination);

  const notes = [
    { freq: 783.99, start: 0, duration: 0.5 },
    { freq: 1046.5, start: 0.22, duration: 0.75 },
  ];

  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = note.freq;
    gain.gain.setValueAtTime(0.0001, now + note.start);
    gain.gain.exponentialRampToValueAtTime(1, now + note.start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now + note.start);
    osc.stop(now + note.start + note.duration + 0.05);
  }
}