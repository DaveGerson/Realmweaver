import { campaignService } from '@/services/campaignService';

const TITLE_LENGTH = 60;

/** A note's title from the words it is about: the first of them, never cut inside one. */
export function firstWords(text: string): string {
  const words = text.replace(/\s+/g, ' ').trim();
  if (words.length <= TITLE_LENGTH) return words;
  const lastSpace = words.lastIndexOf(' ', TITLE_LENGTH);
  return words.slice(0, lastSpace > 0 ? lastSpace : TITLE_LENGTH);
}

/** Keeps text as a Campaign Note in the campaign it was made for. False when that campaign is not here to hold it. */
export const keepAsNote = (campaignId: string, title: string, content: string): boolean =>
  campaignService.inDocument(campaignId, () => {
    const id = campaignService.createNote({ title, content, tags: [] });
    return Boolean(campaignService.getActiveCampaign()?.notes.some(note => note.id === id));
  });
