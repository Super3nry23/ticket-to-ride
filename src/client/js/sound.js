// Suoni sintetizzati in Web Audio: nessun file esterno, nessuna dipendenza.
// Il contesto parte solo dopo un gesto dell'utente, come richiesto dai browser.

const SOUND_KEY = 'ttr:sound:v1';
const VOLUME_KEY = 'ttr:volume:v2';
const DEFAULT_VOLUME = 100;
const MAX_GAIN = 1;

let enabled = readEnabled();
let volume = readVolume();
let audio = null;
let master = null;
let noiseBuffer = null;

function readEnabled() {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

function readVolume() {
  try {
    const stored = Number(localStorage.getItem(VOLUME_KEY));
    if (Number.isFinite(stored) && stored > 0) return Math.min(100, Math.max(5, stored));
  } catch {
    // Storage può essere bloccato: si usa il volume predefinito.
  }
  return DEFAULT_VOLUME;
}

// Curva percettiva: a metà slider il volume è già ben udibile, ma ai valori
// alti non satura. Il predefinito è il massimo: da lì si può solo abbassare.
function gainFor(value) {
  return Math.pow(value / 100, 1.35) * MAX_GAIN;
}

function targetGain() {
  return enabled ? gainFor(volume) : 0;
}

export function isSoundEnabled() {
  return enabled;
}

export function getSoundVolume() {
  return volume;
}

export function setSoundVolume(value) {
  const next = Number(value);
  if (!Number.isFinite(next)) return volume;
  volume = Math.min(100, Math.max(5, Math.round(next)));
  try {
    localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {
    // Storage può essere bloccato: il volume resta valido per questa sessione.
  }
  if (master && audio) {
    master.gain.setTargetAtTime(targetGain(), audio.currentTime, 0.02);
  }
  if (enabled) unlockAudio();
  return volume;
}

export function setSoundEnabled(value) {
  enabled = Boolean(value);
  try {
    localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off');
  } catch {
    // Storage può essere bloccato: il suono resta valido per questa sessione.
  }
  if (master && audio) {
    master.gain.setTargetAtTime(targetGain(), audio.currentTime, 0.02);
  }
  if (enabled) unlockAudio();
}

export function toggleSound() {
  setSoundEnabled(!enabled);
  return enabled;
}

export function unlockAudio() {
  if (!enabled) return null;
  return ensureAudio();
}

function ensureAudio() {
  if (typeof window === 'undefined') return null;
  if (!audio) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    audio = new AudioCtor();
    master = audio.createGain();
    master.gain.value = targetGain();
    master.connect(audio.destination);
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  return audio;
}

function tone({
  freq = 440,
  end = freq,
  type = 'sine',
  start = 0,
  duration = 0.2,
  gain = 0.2,
}) {
  if (!audio || !master) return;
  const at = audio.currentTime + start;
  const osc = audio.createOscillator();
  const envelope = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), at);
  if (end !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), at + duration);
  }
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(envelope).connect(master);
  osc.start(at);
  osc.stop(at + duration + 0.03);
}

function noise({ start = 0, duration = 0.12, gain = 0.12, type = 'bandpass', freq = 1200, q = 0.8 }) {
  if (!audio || !master) return;
  if (!noiseBuffer) {
    const length = Math.max(1, Math.floor(audio.sampleRate * 0.5));
    noiseBuffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let index = 0; index < length; index++) data[index] = Math.random() * 2 - 1;
  }
  const at = audio.currentTime + start;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const envelope = audio.createGain();
  source.buffer = noiseBuffer;
  filter.type = type;
  filter.frequency.setValueAtTime(freq, at);
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.45), at + duration);
  filter.Q.value = q;
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.01);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  source.connect(filter).connect(envelope).connect(master);
  source.start(at);
  source.stop(at + duration + 0.02);
}

const SOUNDS = {
  // Pescata coperta: un tonfo basso e la carta che striscia.
  draw() {
    noise({ duration: 0.14, gain: 0.1, type: 'lowpass', freq: 900, q: 0.5 });
    tone({ freq: 270, end: 180, type: 'sine', duration: 0.13, gain: 0.09 });
    tone({ freq: 132, type: 'sine', duration: 0.1, gain: 0.05 });
  },
  // Carta scoperta: schiocco brillante e due note alte.
  faceup() {
    noise({ duration: 0.08, gain: 0.09, freq: 3000, q: 0.8 });
    tone({ freq: 1046, type: 'triangle', duration: 0.07, gain: 0.08 });
    tone({ freq: 1318, type: 'triangle', start: 0.055, duration: 0.11, gain: 0.06 });
  },
  // Tratta conquistata: sbuffo di locomotiva e accordo che sale.
  claim() {
    [0, 0.085, 0.17].forEach((start) => {
      noise({ start, duration: 0.1, gain: 0.08, type: 'lowpass', freq: 520, q: 0.45 });
    });
    tone({ freq: 196, end: 146, type: 'sawtooth', duration: 0.2, gain: 0.06 });
    tone({ freq: 392, type: 'triangle', start: 0.04, duration: 0.16, gain: 0.08 });
    tone({ freq: 523, type: 'triangle', start: 0.1, duration: 0.18, gain: 0.075 });
    tone({ freq: 659, type: 'triangle', start: 0.16, duration: 0.24, gain: 0.07 });
    tone({ freq: 784, type: 'sine', start: 0.24, duration: 0.3, gain: 0.05 });
  },
  // Destinazione completata: scintillio e campanella luminosa.
  ticketdone() {
    noise({ duration: 0.22, gain: 0.05, freq: 4800, q: 0.5 });
    [659, 784, 988, 1319].forEach((freq, index) => {
      tone({ freq, type: 'triangle', start: index * 0.06, duration: 0.18, gain: 0.06 });
    });
    tone({ freq: 1568, type: 'sine', start: 0.24, duration: 0.55, gain: 0.06 });
    tone({ freq: 784, type: 'sine', start: 0.24, duration: 0.5, gain: 0.04 });
  },
  // Biglietti aperti: fruscio di carta e un piccolo intervallo curioso.
  tickets() {
    noise({ duration: 0.13, gain: 0.09, freq: 3400, q: 0.55 });
    noise({ start: 0.09, duration: 0.1, gain: 0.06, freq: 2600, q: 0.6 });
    tone({ freq: 659, type: 'sine', duration: 0.11, gain: 0.06 });
    tone({ freq: 880, type: 'sine', start: 0.1, duration: 0.17, gain: 0.055 });
  },
  // Biglietti tenuti: timbro "timbro" e conferma ascendente.
  keep() {
    tone({ freq: 140, end: 110, type: 'sine', duration: 0.08, gain: 0.09 });
    tone({ freq: 523, type: 'triangle', start: 0.05, duration: 0.11, gain: 0.075 });
    tone({ freq: 784, type: 'triangle', start: 0.12, duration: 0.18, gain: 0.065 });
  },
  // Tocca a te: campanella lunga, completamente diversa dalle pescate.
  turn() {
    tone({ freq: 1046, type: 'sine', duration: 0.5, gain: 0.085 });
    tone({ freq: 1568, type: 'sine', start: 0.02, duration: 0.4, gain: 0.035 });
    tone({ freq: 784, type: 'sine', start: 0.18, duration: 0.55, gain: 0.06 });
  },
  final() {
    tone({ freq: 523, type: 'triangle', duration: 0.16, gain: 0.07 });
    tone({ freq: 659, type: 'triangle', start: 0.12, duration: 0.16, gain: 0.07 });
    tone({ freq: 784, type: 'triangle', start: 0.24, duration: 0.28, gain: 0.075 });
  },
  gameover() {
    [523, 659, 784, 1046].forEach((freq, index) => {
      tone({ freq, type: 'triangle', start: index * 0.11, duration: 0.34, gain: 0.07 });
    });
    tone({ freq: 392, type: 'sine', start: 0.1, duration: 0.7, gain: 0.04 });
  },
  select() {
    noise({ duration: 0.035, gain: 0.04, freq: 2200, q: 0.6 });
    tone({ freq: 920, end: 1040, type: 'sine', duration: 0.045, gain: 0.04 });
  },
  ui() {
    tone({ freq: 1200, type: 'sine', duration: 0.035, gain: 0.03 });
  },
};

export function playSound(name) {
  if (!enabled) return;
  if (!ensureAudio()) return;
  const play = SOUNDS[name];
  if (play) play();
}

export function soundForCues(cues) {
  if (!Array.isArray(cues) || cues.length === 0) return null;
  const has = (type) => cues.some((cue) => cue.type === type);
  if (has('game-over')) return 'gameover';
  if (has('final-round')) return 'final';
  if (has('ticket-complete')) return 'ticketdone';
  if (has('claim')) return 'claim';
  const turn = cues.find((cue) => cue.type === 'turn');
  // Il campanello del turno suona solo a chi deve giocare: gli altri
  // giocatori sentono già i suoni delle azioni, non un avviso fuorviante.
  if (turn && turn.toIsYou !== false) return 'turn';
  if (has('tickets-open')) return 'tickets';
  if (has('draw-faceup')) return 'faceup';
  if (has('draw-deck')) return 'draw';
  return null;
}
