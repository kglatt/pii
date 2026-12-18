import { describe, expect, it } from 'vitest';
import { BROKERS } from '../src/data/brokers';
import { dueIds, progress, RECHECK_DAYS, setStatus, statusOf } from '../src/core/optouts';

const DAY = 24 * 60 * 60 * 1000;

describe('opt-out tracker', () => {
  it('schedules a re-check for every finished row and removes rows reset to todo', () => {
    const t0 = 1_000_000;
    let s = setStatus({}, 'spokeo', 'submitted', t0);
    expect(s.spokeo).toEqual({ status: 'submitted', updatedAt: t0, nextCheck: t0 + RECHECK_DAYS * DAY });
    s = setStatus(s, 'spokeo', 'todo', t0);
    expect(s.spokeo).toBeUndefined();
    expect(statusOf(s, 'spokeo')).toBe('todo');
  });

  it('reports what is due', () => {
    const t0 = 5_000_000;
    let s = setStatus({}, 'a', 'confirmed', t0);
    s = setStatus(s, 'b', 'not-listed', t0 + 50 * DAY);
    expect(dueIds(s, t0 + 89 * DAY)).toEqual([]);
    expect(dueIds(s, t0 + 91 * DAY)).toEqual(['a']);
    expect(dueIds(s, t0 + 200 * DAY).sort()).toEqual(['a', 'b']);
  });

  it('counts progress', () => {
    const s = setStatus({}, 'a', 'submitted');
    expect(progress(s, ['a', 'b', 'c'])).toEqual({ done: 1, total: 3 });
  });
});

describe('broker list', () => {
  it('has unique ids and https links', () => {
    const ids = BROKERS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const b of BROKERS) {
      expect(new URL(b.url).protocol).toBe('https:');
      expect(b.name.length).toBeGreaterThan(1);
    }
  });
});
