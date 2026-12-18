import { describe, expect, it } from 'vitest';
import { ASK, HIGH, planListing, scoreListing } from '../src/agent/score';
import type { Listing, Profile } from '../src/agent/types';

// The same synthetic person as the project's proof of concept.
const jane: Profile = {
  first: 'Jane',
  last: 'Example',
  middleInitial: 'M',
  age: 41,
  cities: ['Sarasota, FL', 'Tampa, FL'],
  relatives: ['John Example'],
  optoutEmail: 'jane.optout@example.test'
};
const L = (name: string, age: string, cities: string, relatives: string): Listing => ({ id: 'x', name, age, cities, relatives });

describe('match scoring (ported from the proof of concept)', () => {
  it('skips a stranger with the same name, acts on her own listing, asks about a doubtful one', () => {
    const stranger = scoreListing(jane, L('Jane R. Example', '29', 'Denver, CO', '')).points;
    const doubtful = scoreListing(jane, L('Jane Example', '44', 'Tampa, FL', '')).points;
    const mine = scoreListing(jane, L('Jane M. Example', '41', 'Sarasota, FL', 'John Example')).points;
    expect(stranger).toBeLessThan(ASK);
    expect(doubtful).toBeGreaterThanOrEqual(ASK);
    expect(doubtful).toBeLessThan(HIGH);
    expect(mine).toBeGreaterThanOrEqual(HIGH);
  });

  it('gives the documented points', () => {
    expect(scoreListing(jane, L('Jane M. Example', '41', 'Sarasota, FL', 'John Example'))).toEqual({
      points: 100,
      why: ['name +40', 'city +25', 'age +15', 'relative +20']
    });
  });

  it('penalises a different middle initial, but only when we know ours', () => {
    expect(scoreListing(jane, L('Jane R. Example', '', '', '')).points).toBe(15);
    expect(scoreListing({ ...jane, middleInitial: '' }, L('Jane R. Example', '', '', '')).points).toBe(40);
  });

  it('accepts an age one year off and no more', () => {
    expect(scoreListing(jane, L('', '42', '', '')).points).toBe(15);
    expect(scoreListing(jane, L('', '43', '', '')).points).toBe(0);
  });

  it('ignores case and stray punctuation, and never scores below zero', () => {
    expect(scoreListing(jane, L('JANE M. EXAMPLE', '', 'sarasota, fl', '')).points).toBe(65);
    expect(scoreListing(jane, L('Someone Else', 'n/a', '', '')).points).toBe(0);
  });

  it('does not count age when the person left it out', () => {
    expect(scoreListing({ ...jane, age: null }, L('', '41', '', '')).points).toBe(0);
  });

  it('never acts on a name match alone', () => {
    expect(planListing(jane, L('Jane M. Example', '', '', '')).kind).toBe('skip');
    expect(planListing(jane, L('Jane M. Example', '41', 'Sarasota, FL', '')).kind).toBe('act');
  });
});
