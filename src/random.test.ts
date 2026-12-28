import { describe, expect, it } from 'vitest';
import { pickRandom } from './random';

describe('pickRandom', () => {
  it('returns undefined for an empty list', () => {
    expect(pickRandom([])).toBeUndefined();
  });

  it('picks the item selected by the random source', () => {
    expect(pickRandom(['a', 'b', 'c'], undefined, () => 0.5)).toBe('b');
  });

  it('does not repeat the previous pick when other items exist', () => {
    expect(pickRandom(['a', 'b'], 'a', () => 0)).toBe('b');
  });

  it('keeps the previous pick when it is the only item', () => {
    expect(pickRandom(['a'], 'a', () => 0)).toBe('a');
  });
});
