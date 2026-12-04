import { describe, it, expect, beforeEach, vi } from 'vitest';
import { snapInterval, parseVoiceCommandFallback } from '../utils/voice';
import { lookupCategory, saveCategory } from '../utils/categoryCache';

describe('snapInterval', () => {
  it('snaps to the standard periods', () => {
    expect([0, -1, undefined, null, 'x'].map(snapInterval)).toEqual([0, 0, 0, 0, 0]);
    expect([1, 3, 4, 5, 7, 10, 11, 21, 22, 90].map(snapInterval)).toEqual([3, 3, 3, 7, 7, 7, 14, 14, 30, 30]);
  });
});

describe('parseVoiceCommandFallback', () => {
  it('parses item and recurrence', () => {
    expect(parseVoiceCommandFallback('add whole wheat bread every 7 days')).toEqual({ name: 'Whole wheat bread', intervalDays: 7 });
    expect(parseVoiceCommandFallback('Put spinach on my list every 2 days')).toEqual({ name: 'Spinach', intervalDays: 3 });
    expect(parseVoiceCommandFallback('buy coffee weekly')).toEqual({ name: 'Coffee', intervalDays: 7 });
    expect(parseVoiceCommandFallback('add some eggs to the list')).toEqual({ name: 'Eggs', intervalDays: 0 });
  });

  it('returns null for empty input', () => {
    expect(parseVoiceCommandFallback('')).toBeNull();
    expect(parseVoiceCommandFallback('   ')).toBeNull();
  });
});

describe('category cache', () => {
  beforeEach(() => localStorage.clear());

  it('has no built-in guesses', () => {
    expect(lookupCategory('Organic Milk')).toBeNull();
    expect(lookupCategory('Dragonfruit')).toBeNull();
  });

  it('remembers what Gemini said, by exact item name', () => {
    saveCategory('Dragonfruit ', { category: 'Produce', location: 'Primeur' });
    expect(lookupCategory('dragonfruit')).toEqual({ category: 'Produce', location: 'Primeur' });
    // No substring matching: a different item is a cache miss
    expect(lookupCategory('Dragonfruit juice')).toBeNull();
  });

  it('survives a corrupted cache', () => {
    localStorage.setItem('smartlist_category_map', '{bad json');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(lookupCategory('milk')).toBeNull();
  });
});
