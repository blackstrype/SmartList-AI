import { describe, it, expect, beforeEach } from 'vitest';
import { snapInterval, parseVoiceCommandFallback } from '../utils/voice';
import { lookupCategory, saveToCategoryMap } from '../utils/categoryCache';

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

  it('uses the built-in map by keyword', () => {
    expect(lookupCategory('Organic Milk 2%')).toEqual({ category: 'Dairy & Eggs', location: 'Supermarché' });
    expect(lookupCategory('Dragonfruit')).toBeNull();
  });

  it('remembers saved entries and prefers exact matches', () => {
    saveToCategoryMap('dragonfruit', { category: 'Produce', location: 'Primeur' });
    expect(lookupCategory('DragonFruit')).toEqual({ category: 'Produce', location: 'Primeur' });

    saveToCategoryMap('peanut butter', { category: 'Pantry', location: 'Épicerie' });
    expect(lookupCategory('Peanut Butter')).toEqual({ category: 'Pantry', location: 'Épicerie' });
  });

  it('survives a corrupted cache', () => {
    localStorage.setItem('smartlist_category_map', '{bad json');
    expect(lookupCategory('milk')).toEqual({ category: 'Dairy & Eggs', location: 'Supermarché' });
  });
});
