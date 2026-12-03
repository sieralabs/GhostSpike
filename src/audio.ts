/**
 * audio.ts: the theatre's sound, synthesised in the browser.
 *
 * Contract:
 * - Everything is made with the Web Audio API at run time: an ambient
 *   score (a low drone, slow minor chords and a music-box line through an
 *   echo and a generated reverb) and short effects for gameplay moments.
 *   No audio file is loaded and nothing goes over the network.
 * - Sound is off by default. createSoundboard(win) never starts audio on
 *   load: the AudioContext is created only inside a user gesture, either
 *   the sound toggle itself or, when the player turned sound on in an
 *   earlier visit, their first click or key press.
 * - The on or off choice persists in localStorage under SOUND_STORAGE_KEY
 *   as 'on' or 'off'; anything else reads as off. Storage failures are
 *   ignored and leave sound off.
 * - setMood('blackout') darkens the score; play(effect) does nothing while
 *   sound is off. Sound never feeds back into rehearsal or scoring.
 * - Imports nothing.
 */

export type SoundEffect = 'pick' | 'place' | 'blackout' | 'ghost' | 'reveal' | 'card' | 'win';
export type SoundMood = 'lights' | 'blackout';

export const SOUND_STORAGE_KEY = 'ghostspike.sound';

/** The subset of Storage this module needs, so tests can pass a plain object. */
export interface PreferenceStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readSoundPreference(store: PreferenceStore | null): boolean {
  try {
    return store?.getItem(SOUND_STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

export function writeSoundPreference(store: PreferenceStore | null, enabled: boolean): void {
  try {
    store?.setItem(SOUND_STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    return;
  }
}

export interface Soundboard {
  readonly enabled: () => boolean;
  /** Turns sound on or off from a user gesture and returns the new state. */
  readonly toggle: () => boolean;
  readonly play: (effect: SoundEffect) => void;
  readonly setMood: (mood: SoundMood) => void;
  /** Registered with onChange; called whenever enabled() changes. */
  readonly onChange: (listener: (enabled: boolean) => void) => void;
}

interface Engine {
  readonly context: AudioContext;
  readonly master: GainNode;
  readonly musicBus: GainNode;
  readonly musicFilter: BiquadFilterNode;
  readonly effectsBus: GainNode;
  readonly reverb: ConvolverNode;
  readonly echo: DelayNode;
  timer: number | null;
  nextBar: number;
  bar: number;
}

const A_MINOR_SCALE = [57, 59, 60, 62, 64, 65, 68, 69, 71, 72, 74, 76];
const CHORDS: readonly (readonly number[])[] = [
  [45, 52, 57, 60, 64],
  [41, 48, 53, 57, 60],
  [38, 45, 50, 53, 57],
  [40, 47, 52, 56, 59],
];
const BAR_SECONDS = 6.4;

function frequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

function impulse(context: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  let seed = 7;
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index += 1) {
      seed = (seed * 16807) % 2147483647;
      const noise = (seed / 2147483647) * 2 - 1;
      data[index] = noise * (1 - index / length) ** 2.6;
    }
  }
  return buffer;
}

function noiseBuffer(context: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 11;
  for (let index = 0; index < length; index += 1) {
    seed = (seed * 16807) % 2147483647;
    data[index] = (seed / 2147483647) * 2 - 1;
  }
  return buffer;
}

function createEngine(win: Window): Engine | null {
  const scope = win as Window & { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Context = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Context) return null;
  const context = new Context();
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);

  const reverb = context.createConvolver();
  reverb.buffer = impulse(context, 3.2);
  const reverbReturn = context.createGain();
  reverbReturn.gain.value = 0.55;
  reverb.connect(reverbReturn).connect(master);

  const echo = context.createDelay(2);
  echo.delayTime.value = 0.42;
  const feedback = context.createGain();
  feedback.gain.value = 0.38;
  const echoTone = context.createBiquadFilter();
  echoTone.type = 'lowpass';
  echoTone.frequency.value = 2400;
  echo.connect(echoTone).connect(feedback).connect(echo);
  echoTone.connect(reverb);
  echoTone.connect(master);

  const musicFilter = context.createBiquadFilter();
  musicFilter.type = 'lowpass';
  musicFilter.frequency.value = 1800;
  musicFilter.Q.value = 0.7;
  const musicBus = context.createGain();
  musicBus.gain.value = 0.5;
  musicBus.connect(musicFilter);
  musicFilter.connect(master);
  musicFilter.connect(reverb);

  const effectsBus = context.createGain();
  effectsBus.gain.value = 0.9;
  effectsBus.connect(master);
  effectsBus.connect(reverb);

  return { context, master, musicBus, musicFilter, effectsBus, reverb, echo, timer: null, nextBar: 0, bar: 0 };
}

function envelope(param: AudioParam, at: number, peak: number, attack: number, release: number): void {
  param.cancelScheduledValues(at);
  param.setValueAtTime(0.0001, at);
  param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
  param.exponentialRampToValueAtTime(0.0001, at + attack + release);
}

function tone(
  engine: Engine,
  destination: AudioNode,
  options: { readonly type: OscillatorType; readonly hz: number; readonly at: number; readonly peak: number; readonly attack: number; readonly release: number; readonly endHz?: number; readonly detune?: number },
): void {
  const { context } = engine;
  const oscillator = context.createOscillator();
  oscillator.type = options.type;
  oscillator.frequency.setValueAtTime(options.hz, options.at);
  if (options.endHz) oscillator.frequency.exponentialRampToValueAtTime(options.endHz, options.at + options.attack + options.release);
  if (options.detune) oscillator.detune.value = options.detune;
  const gain = context.createGain();
  envelope(gain.gain, options.at, options.peak, options.attack, options.release);
  oscillator.connect(gain).connect(destination);
  oscillator.start(options.at);
  oscillator.stop(options.at + options.attack + options.release + 0.05);
}

function noise(engine: Engine, options: { readonly at: number; readonly peak: number; readonly attack: number; readonly release: number; readonly type: BiquadFilterType; readonly hz: number; readonly endHz?: number; readonly q?: number }): void {
  const { context } = engine;
  const source = context.createBufferSource();
  source.buffer = noiseBuffer(context, options.attack + options.release + 0.1);
  const filter = context.createBiquadFilter();
  filter.type = options.type;
  filter.frequency.setValueAtTime(options.hz, options.at);
  if (options.endHz) filter.frequency.exponentialRampToValueAtTime(options.endHz, options.at + options.attack + options.release);
  filter.Q.value = options.q ?? 1;
  const gain = context.createGain();
  envelope(gain.gain, options.at, options.peak, options.attack, options.release);
  source.connect(filter).connect(gain).connect(engine.effectsBus);
  source.start(options.at);
  source.stop(options.at + options.attack + options.release + 0.1);
}

/** One bar of the score: a chord pad, a drone and a few music-box notes. */
function scheduleBar(engine: Engine, at: number): void {
  const chord = CHORDS[engine.bar % CHORDS.length] ?? CHORDS[0] ?? [];
  const root = chord[0] ?? 45;
  tone(engine, engine.musicBus, { type: 'sawtooth', hz: frequency(root - 12), at, peak: 0.035, attack: 2.2, release: BAR_SECONDS + 0.8 });
  tone(engine, engine.musicBus, { type: 'sine', hz: frequency(root - 12), at, peak: 0.08, attack: 1.6, release: BAR_SECONDS + 1 });
  for (const [index, note] of chord.slice(1).entries()) {
    tone(engine, engine.musicBus, { type: 'triangle', hz: frequency(note), at: at + index * 0.08, peak: 0.022, attack: 1.8, release: BAR_SECONDS, detune: index % 2 === 0 ? 6 : -6 });
  }
  let seed = engine.bar * 9301 + 49297;
  const random = (): number => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const notes = 3 + Math.floor(random() * 3);
  for (let index = 0; index < notes; index += 1) {
    const note = A_MINOR_SCALE[Math.floor(random() * A_MINOR_SCALE.length)] ?? 69;
    const when = at + 0.6 + index * (BAR_SECONDS / (notes + 1)) + random() * 0.25;
    tone(engine, engine.echo, { type: 'sine', hz: frequency(note + 12), at: when, peak: 0.05, attack: 0.008, release: 1.4 });
    tone(engine, engine.echo, { type: 'triangle', hz: frequency(note + 24), at: when, peak: 0.012, attack: 0.005, release: 0.5 });
  }
  engine.bar += 1;
}

function startMusic(engine: Engine): void {
  if (engine.timer !== null) return;
  engine.nextBar = Math.max(engine.nextBar, engine.context.currentTime + 0.1);
  const tick = (): void => {
    while (engine.nextBar < engine.context.currentTime + 1.5) {
      scheduleBar(engine, engine.nextBar);
      engine.nextBar += BAR_SECONDS;
    }
  };
  tick();
  engine.timer = globalThis.setInterval(tick, 500) as unknown as number;
}

function stopMusic(engine: Engine): void {
  if (engine.timer !== null) globalThis.clearInterval(engine.timer);
  engine.timer = null;
}

function playEffect(engine: Engine, effect: SoundEffect): void {
  const at = engine.context.currentTime + 0.01;
  const out = engine.effectsBus;
  switch (effect) {
    case 'pick':
      noise(engine, { at, peak: 0.25, attack: 0.004, release: 0.06, type: 'bandpass', hz: 2600, q: 3 });
      tone(engine, out, { type: 'triangle', hz: 880, at, peak: 0.07, attack: 0.005, release: 0.12, endHz: 1320 });
      return;
    case 'place':
      tone(engine, out, { type: 'sine', hz: 150, at, peak: 0.4, attack: 0.005, release: 0.22, endHz: 55 });
      noise(engine, { at, peak: 0.3, attack: 0.002, release: 0.08, type: 'lowpass', hz: 1400 });
      return;
    case 'blackout':
      noise(engine, { at, peak: 0.28, attack: 0.05, release: 1.3, type: 'lowpass', hz: 3200, endHz: 120 });
      tone(engine, out, { type: 'sine', hz: 90, at, peak: 0.45, attack: 0.02, release: 1.6, endHz: 32 });
      return;
    case 'ghost': {
      const oscillator = engine.context.createOscillator();
      const vibrato = engine.context.createOscillator();
      const depth = engine.context.createGain();
      const gain = engine.context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(520, at);
      oscillator.frequency.exponentialRampToValueAtTime(880, at + 0.7);
      oscillator.frequency.exponentialRampToValueAtTime(440, at + 1.7);
      vibrato.frequency.value = 5.5;
      depth.gain.value = 14;
      vibrato.connect(depth).connect(oscillator.frequency);
      envelope(gain.gain, at, 0.14, 0.35, 1.5);
      oscillator.connect(gain).connect(engine.echo);
      gain.connect(out);
      oscillator.start(at);
      vibrato.start(at);
      oscillator.stop(at + 2);
      vibrato.stop(at + 2);
      noise(engine, { at, peak: 0.06, attack: 0.4, release: 1.2, type: 'bandpass', hz: 900, endHz: 2400, q: 6 });
      return;
    }
    case 'reveal':
      [69, 72, 76, 81].forEach((note, index) => {
        tone(engine, out, { type: 'triangle', hz: frequency(note), at: at + index * 0.09, peak: 0.12, attack: 0.01, release: 0.9 });
      });
      return;
    case 'card':
      noise(engine, { at, peak: 0.2, attack: 0.01, release: 0.09, type: 'bandpass', hz: 1800, endHz: 4200, q: 1.5 });
      noise(engine, { at: at + 0.11, peak: 0.16, attack: 0.01, release: 0.1, type: 'bandpass', hz: 3000, endHz: 1500, q: 1.5 });
      return;
    case 'win':
      // A theatre bell: inharmonic partials with a long ring, over a rising major arpeggio.
      for (const [ratio, peak] of [[1, 0.22], [2.4, 0.09], [3.9, 0.05], [5.4, 0.03]] as const) {
        tone(engine, out, { type: 'sine', hz: 392 * ratio, at, peak, attack: 0.004, release: 3.2 });
      }
      [64, 68, 71, 76, 80].forEach((note, index) => {
        tone(engine, out, { type: 'triangle', hz: frequency(note), at: at + 0.25 + index * 0.11, peak: 0.1, attack: 0.01, release: 1.2 });
      });
      return;
  }
}

export function createSoundboard(win: Window): Soundboard {
  let store: PreferenceStore | null = null;
  try {
    store = win.localStorage;
  } catch {
    store = null;
  }
  let enabled = readSoundPreference(store);
  let engine: Engine | null = null;
  let mood: SoundMood = 'lights';
  const listeners: ((enabled: boolean) => void)[] = [];

  const applyMood = (): void => {
    if (!engine) return;
    const now = engine.context.currentTime;
    engine.musicFilter.frequency.cancelScheduledValues(now);
    engine.musicFilter.frequency.setTargetAtTime(mood === 'blackout' ? 420 : 1800, now, 0.6);
    engine.musicBus.gain.setTargetAtTime(mood === 'blackout' ? 0.38 : 0.5, now, 0.6);
  };

  /** Must run inside a user gesture: browsers only let audio start there. */
  const wake = (): void => {
    if (!enabled) return;
    engine ??= createEngine(win);
    if (!engine) return;
    void engine.context.resume();
    const now = engine.context.currentTime;
    engine.master.gain.cancelScheduledValues(now);
    engine.master.gain.setTargetAtTime(0.7, now, 0.8);
    startMusic(engine);
    applyMood();
  };

  const sleep = (): void => {
    if (!engine) return;
    const current = engine;
    const now = current.context.currentTime;
    current.master.gain.cancelScheduledValues(now);
    current.master.gain.setTargetAtTime(0, now, 0.15);
    stopMusic(current);
    win.setTimeout(() => {
      if (!enabled) void current.context.suspend();
    }, 600);
  };

  if (enabled) {
    // A remembered "on" waits for the player's first gesture; nothing plays on load.
    const first = (): void => {
      win.removeEventListener('pointerdown', first, true);
      win.removeEventListener('keydown', first, true);
      wake();
    };
    win.addEventListener('pointerdown', first, true);
    win.addEventListener('keydown', first, true);
  }

  return {
    enabled: () => enabled,
    toggle: () => {
      enabled = !enabled;
      writeSoundPreference(store, enabled);
      if (enabled) wake();
      else sleep();
      for (const listener of listeners) listener(enabled);
      return enabled;
    },
    play: (effect) => {
      if (!enabled || !engine || engine.context.state !== 'running') return;
      playEffect(engine, effect);
    },
    setMood: (next) => {
      mood = next;
      applyMood();
    },
    onChange: (listener) => {
      listeners.push(listener);
    },
  };
}
