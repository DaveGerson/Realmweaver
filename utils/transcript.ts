/**
 * Reads a recorded session's transcript file into plain words.
 */

/** A cue's times, "00:00:01.000 --> 00:00:04.000", with or without hours. */
const CUE_TIMES = /^(?:\d+:)?\d{1,2}:\d{2}[.,]\d{3}\s+-->/;
/** `<v Dana>` and `<v.loud Dana>`: who says what follows. */
const VOICE_TAG = /<v(?:\.[^\s>]*)?\s+([^>]+)>/g;
const OTHER_TAGS = /<\/?[a-z0-9][^>]*>/gi;
const ESCAPED: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&lrm;': '', '&rlm;': '', '&amp;': '&' };

function cueToLines(cue: string[]): string[] {
  return cue.join(' ')
    .replace(VOICE_TAG, (_tag, speaker: string) => `\n${speaker.trim()}: `)
    .replace(OTHER_TAGS, '')
    .replace(/&(?:lt|gt|nbsp|lrm|rlm|amp);/g, (escaped) => ESCAPED[escaped])
    .split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** The words of a WebVTT caption file, one cue to a line, each led by its speaker when the file names one. */
export function vttToText(raw: string): string {
  const cues: string[][] = [];
  let isInCue = false;
  for (const line of raw.split(/\r\n|\r|\n/).map((part) => part.trim())) {
    if (CUE_TIMES.test(line)) {
      cues.push([]);
      isInCue = true;
    } else if (!line) {
      isInCue = false;
    } else if (isInCue) {
      cues[cues.length - 1].push(line);
    }
  }
  return cues.flatMap(cueToLines).join('\n');
}
