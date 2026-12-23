function deepEqualArrays(left: readonly unknown[], right: readonly unknown[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (!deepEqual(left[i], right[i])) return false;
  }
  return true;
}

function countDefinedKeys(obj: Record<string, unknown>): number {
  let count = 0;
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined) {
      count += 1;
    }
  }
  return count;
}

function deepEqualObjects(
  left: Record<string, unknown>,
  right: Record<string, unknown>,
): boolean {
  if (countDefinedKeys(left) !== countDefinedKeys(right)) return false;
  for (const key in left) {
    if (!Object.prototype.hasOwnProperty.call(left, key) || left[key] === undefined) continue;
    if (!Object.prototype.hasOwnProperty.call(right, key) || !deepEqual(left[key], right[key])) {
      return false;
    }
  }
  return true;
}

/**
 * Structural equality for JSON-shaped values (arrays and plain objects, keys in any order).
 * Treats explicit `undefined` object properties as absent (matching `JSON.stringify`), and
 * short-circuits on reference equality, primitive mismatch, array length, and key count.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && deepEqualArrays(a, b);
  }
  return deepEqualObjects(a as Record<string, unknown>, b as Record<string, unknown>);
}
