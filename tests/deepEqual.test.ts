import { describe, expect, it } from 'vitest';
import { deepEqual } from '../utils/deepEqual';

describe('deepEqual', () => {
  it('handles primitives, nulls, and reference equality', () => {
    expect(deepEqual(1, 1)).toBe(true);
    expect(deepEqual('a', 'a')).toBe(true);
    expect(deepEqual(null, null)).toBe(true);
    expect(deepEqual(undefined, undefined)).toBe(true);
    expect(deepEqual(null, undefined)).toBe(false);
    expect(deepEqual(1, '1')).toBe(false);
    expect(deepEqual({ a: 1 }, null)).toBe(false);
  });

  it('compares arrays and plain objects independent of key order', () => {
    expect(deepEqual({ a: 1, b: [2, { c: true }] }, { b: [2, { c: true }], a: 1 })).toBe(true);
    expect(deepEqual([1, 2], [1, 2, 3])).toBe(false);
    expect(deepEqual([1, 2], { 0: 1, 1: 2 })).toBe(false);
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(deepEqual({ a: 1 }, { b: 1 })).toBe(false);
  });

  it('treats explicit undefined object properties as absent, matching JSON.stringify', () => {
    expect(deepEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(deepEqual({ a: undefined }, {})).toBe(true);
    expect(deepEqual({ a: undefined }, { a: null })).toBe(false);
    expect(deepEqual({ a: 1, b: undefined }, { a: undefined, b: 1 })).toBe(false);
  });
});
