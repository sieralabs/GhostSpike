// Sound is off by default and the player's choice persists.
import { describe, expect, it } from 'vitest';
import { readSoundPreference, SOUND_STORAGE_KEY, writeSoundPreference } from '../src/audio';
import type { PreferenceStore } from '../src/audio';

function memoryStore(initial: Record<string, string> = {}): PreferenceStore & { readonly data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => void (data[key] = value) };
}

describe('sound preference', () => {
  it('is off when nothing is stored, storage is missing, or the value is unknown', () => {
    expect(readSoundPreference(memoryStore())).toBe(false);
    expect(readSoundPreference(null)).toBe(false);
    expect(readSoundPreference(memoryStore({ [SOUND_STORAGE_KEY]: 'yes' }))).toBe(false);
  });

  it('round-trips on and off', () => {
    const store = memoryStore();
    writeSoundPreference(store, true);
    expect(store.data[SOUND_STORAGE_KEY]).toBe('on');
    expect(readSoundPreference(store)).toBe(true);
    writeSoundPreference(store, false);
    expect(readSoundPreference(store)).toBe(false);
  });

  it('treats a throwing storage as off', () => {
    const broken: PreferenceStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readSoundPreference(broken)).toBe(false);
    expect(() => writeSoundPreference(broken, true)).not.toThrow();
  });
});
