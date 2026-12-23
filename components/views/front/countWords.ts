/*
 * Small counts as the page says them: in words, as a book would ("One world and three
 * campaigns."). Past twelve nobody reads a spelled-out number faster than its figures.
 */

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'] as const;

/** "no", "one" … "twelve", then figures ("13"). */
export function countWord(count: number): string {
  return Number.isInteger(count) && count >= 0 && count < WORDS.length ? WORDS[count] : String(count);
}

/** A count with its noun: "no campaigns", "one campaign", "three campaigns", "13 campaigns". */
export function counted(count: number, singular: string, plural: string = `${singular}s`): string {
  return `${countWord(count)} ${count === 1 ? singular : plural}`;
}

/** The same words opening a sentence: "One world". */
export function sentenceStart(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}
