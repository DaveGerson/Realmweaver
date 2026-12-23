/** `vttToText`: a caption file becomes the words that were said, one speaker to a line. */
import { describe, expect, it } from 'vitest';
import { vttToText } from '../utils/transcript';

describe('vttToText', () => {
  it('puts each cue on its own line, led by who said it', () => {
    const vtt = [
      'WEBVTT - a night at the table', 'Kind: captions', '', 'NOTE made by a recorder', 'and its settings', '', 'STYLE', '::cue { color: red }', '',
      'intro-1', '00:00:01.000 --> 00:00:04.000 align:start', '<v Dana>We open the vault.</v>', '',
      '2', '01:00:05.000 --> 01:00:08.000', '<v.loud Sam O\'Hara>We <i>do</i> <00:00:06.000>not.', '',
      '00:09.000 --> 00:12.000', 'The bell', 'rings twice.', '',
    ].join('\r\n');
    expect(vttToText(vtt)).toBe('Dana: We open the vault.\nSam O\'Hara: We do not.\nThe bell rings twice.');
  });

  it('keeps words that only look like a header or a number', () => {
    const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n17\n\n00:00:03.000 --> 00:00:04.000\nNOTE the time\n\n00:00:05.000 --> 00:00:06.000\nHP &lt; 5 &amp; falling';
    expect(vttToText(vtt)).toBe('17\nNOTE the time\nHP < 5 & falling');
  });

  it('gives nothing for a file with no words', () => {
    expect(vttToText('WEBVTT\n\n')).toBe('');
  });
});
