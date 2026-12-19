/** `items` with `item` inserted at `index` (clamped to the ends). Used by the server and the optimistic UI. */
export function insertAt<T>(items: T[], item: T, index: number): T[] {
  const i = Math.max(0, Math.min(index, items.length));
  return [...items.slice(0, i), item, ...items.slice(i)];
}
