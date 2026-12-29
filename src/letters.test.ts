import { describe, expect, it } from 'vitest';
import { groupByInitial, initialOf } from './letters';

describe('initialOf', () => {
  it('ignores accents and case', () => {
    expect(initialOf('élodie')).toBe('E');
    expect(initialOf('  bowie')).toBe('B');
  });

  it('groups digits and symbols under #', () => {
    expect(initialOf('10cc')).toBe('#');
    expect(initialOf('"Weird" Al')).toBe('#');
  });
});

describe('groupByInitial', () => {
  it('splits a sorted list into consecutive letter groups', () => {
    const groups = groupByInitial(['Amy', 'Ann', 'Bob', 'Brian'], (name) => name);

    expect(groups).toEqual([
      { letter: 'A', items: ['Amy', 'Ann'] },
      { letter: 'B', items: ['Bob', 'Brian'] },
    ]);
  });
});
