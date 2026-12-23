/** Show the same number for a repeated name in the roster and the link review. */
export function recordLabels(rows: readonly { id: string; name: string }[]) {
  const labels = new Map<string, string>();
  const count = new Map<string, number>();
  for (const row of rows) count.set(row.name, (count.get(row.name) ?? 0) + 1);
  const index = new Map<string, number>();
  for (const row of rows) {
    const i = (index.get(row.name) ?? 0) + 1;
    index.set(row.name, i);
    const name = row.name || 'Unnamed record';
    labels.set(row.id, count.get(row.name) === 1 ? name : `${name} #${i}`);
  }
  return labels;
}
