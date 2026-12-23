/**
 * Names in double brackets, `[[Lamp Wardens]]` or `[[Lamp Wardens|the keepers]]`, as lore brought from other notes
 * writes them: the one reader of the brackets, and the key two spellings of a name share. Open
 * it when a bracketed name is read wrong.
 */

/** One bracketed name in a text. */
export interface Wikilink {
  /** The name the brackets mean. */
  target: string;
  /** The words to show: those after the bar, else the name. */
  shown: string;
  /** Where the text goes on after the closing brackets. */
  end: number;
}

/** The bracketed name that starts at `at`, or null when the text there is not one. */
export function wikilinkAt(text: string, at: number): Wikilink | null {
  if (text[at] !== '[' || text[at + 1] !== '[') return null;
  const close = text.indexOf(']]', at + 2);
  if (close < 0) return null;
  const inner = text.slice(at + 2, close);
  if (/[[\]\r\n]/.test(inner)) return null;
  const pipe = inner.indexOf('|');
  const target = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim();
  const shown = (pipe >= 0 ? inner.slice(pipe + 1) : inner).trim();
  return target && shown ? { target, shown, end: close + 2 } : null;
}

/**
 * A name's key: spaces collapsed, case folded, curly
 * quotes straight, so `D’Arvan` and `D'Arvan` are one name.
 */
export function writtenNameKey(name: string): string {
  return name
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
