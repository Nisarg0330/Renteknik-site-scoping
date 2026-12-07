import { describe, expect, it } from 'vitest';
import { coalesce, deepMerge, nextItemNumber, rebase } from './merge';

describe('merge', () => {
  it('deep-merges objects, replaces scalars and arrays', () => {
    const a = { name: 'MDP', items: { i1: { breakerA: 20, name: 'A' } }, tags: [1] };
    expect(deepMerge(a, { items: { i1: { breakerA: 30 }, i2: { number: 2 } }, tags: [2] })).toEqual({
      name: 'MDP', items: { i1: { breakerA: 30, name: 'A' }, i2: { number: 2 } }, tags: [2],
    });
  });

  it('replays unsent local edits over a remote update', () => {
    const remote = { items: { i1: { breakerA: 20, name: 'Remote name' } } };
    const local = rebase(remote, [{ op: 'update', data: { items: { i1: { breakerA: 60 } } } }]);
    expect(local).toEqual({ items: { i1: { breakerA: 60, name: 'Remote name' } } }); // both edits survive
  });

  it('a pending set replaces, later updates apply on top', () => {
    expect(rebase(undefined, [{ op: 'set', data: { a: 1 } }, { op: 'update', data: { b: 2 } }])).toEqual({ a: 1, b: 2 });
  });

  it('coalesces consecutive writes per document only', () => {
    const e = (path: string, op: 'set' | 'update', data: Record<string, unknown>) => ({ path, op, data });
    const out = coalesce([e('p1', 'set', { a: 1 }), e('p1', 'update', { b: 2 }), e('p2', 'update', { c: 3 }), e('p1', 'update', { d: 4 })]);
    expect(out.map((o) => [o.path, o.op, o.data])).toEqual([['p1', 'set', { a: 1, b: 2 }], ['p2', 'update', { c: 3 }], ['p1', 'update', { d: 4 }]]);
  });

  it('numbers items after the highest, including deleted ones', () => {
    expect(nextItemNumber({})).toBe(1);
    expect(nextItemNumber({ a: { number: 3 }, b: { number: 7 } })).toBe(8);
  });
});
