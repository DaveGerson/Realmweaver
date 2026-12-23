// @vitest-environment jsdom
/** An import whose title the library has already: the two can be told apart. jsdom, since the import reads its file with FileReader. */
import { describe, expect, it } from 'vitest';
import { createCampaignStore } from '@/services/campaignService';

const lists = Object.fromEntries(['npcs', 'locations', 'factions', 'items', 'adventures', 'articles', 'sessionLogs', 'playerCharacters', 'plots', 'notes', 'secrets'].map(key => [key, []]));

const file = (title: string) =>
  new File([JSON.stringify({ id: 'saltmere', title, setting: 'A drowned coast.', ...lists })], 'saltmere.json', { type: 'application/json' });

const titles = (store: ReturnType<typeof createCampaignStore>) => store.getState().campaigns.map(campaign => campaign.title);

describe('a title already in the library', () => {
  it('is not given twice, however often the file is imported', async () => {
    const store = createCampaignStore({ persist: false });
    store.createCampaign('Saltmere', 'The one being played.');
    const [first] = store.getState().campaigns;

    const said: string[] = [];
    for (const title of ['Saltmere', 'Saltmere', ' SALTMERE ']) said.push((await store.importCampaign(file(title))).title);

    expect(titles(store)).toEqual(['Saltmere', ...said]);
    expect(new Set(titles(store).map(title => title.trim().toLowerCase())).size).toBe(4);
    for (const title of said) expect(title.toLowerCase()).toContain('saltmere');
    expect(store.getState().campaigns[0]).toEqual(first);
  });

  it('is kept as it is when nothing else has it, as after a restore', async () => {
    const store = createCampaignStore({ persist: false });
    store.createCampaign('The Lost Crown', '');
    expect((await store.importCampaign(file('Saltmere'))).title).toBe('Saltmere');
    expect(titles(store)).toEqual(['The Lost Crown', 'Saltmere']);
  });
});
