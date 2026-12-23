import { describe, expect, it } from 'vitest';
import { DOCUMENT_SEARCH_FIELDS, documentSearchText, matchedLine, type DocumentSearchKind } from '../../utils/documentSearch';

describe('canonical document search fields', () => {
  it('declares a field list for every palette entity kind', () => {
    const expected: DocumentSearchKind[] = [
      'npc', 'location', 'faction', 'item', 'adventure', 'article', 'secret', 'session-log', 'plot', 'player-character', 'scene', 'zone', 'note',
    ];
    expect(Object.keys(DOCUMENT_SEARCH_FIELDS).sort()).toEqual(expected.sort());
    for (const kind of expected) expect(DOCUMENT_SEARCH_FIELDS[kind].length).toBeGreaterThan(0);
  });

  it('searches authored NPC traits, relationship/history details and late voice notes', () => {
    const record = {
      name: 'Ilsa Marren',
      traits: `Quiet and kind. ${'Keeps a journal. '.repeat(12)}late-trait-token`,
      relationships: [{ relationType: 'Rival', description: 'met-at-the-bridge-token' }],
      history: [{ summary: 'old-session-history-token' }],
      voiceNotes: 'clipped-speech-token',
    };
    const searchable = documentSearchText('npc', record);
    for (const token of ['late-trait-token', 'met-at-the-bridge-token', 'old-session-history-token', 'clipped-speech-token']) {
      expect(searchable).toContain(token);
    }
  });

  it('walks nested location features and session notes without indexing ids', () => {
    const location = {
      name: 'The Quay', aspects: ['salt-wind-token'], loot: [{ id: 'internal-id', description: 'brass-key-token' }],
      pointsOfInterest: [{
        name: 'The old crane',
        investigationChecks: [{ id: 'check-id', description: 'check-description-token', outcome: 'check-outcome-token' }],
      }],
      pictures: [{ id: 'picture-id', pins: [{ id: 'pin-id', label: 'smugglers-landing-token', playerLabel: 'sea-cave-token' }] }],
    };
    const locationText = documentSearchText('location', location);
    expect(locationText).toContain('salt-wind-token');
    expect(locationText).toContain('brass-key-token');
    expect(locationText).toContain('check-description-token');
    expect(locationText).toContain('check-outcome-token');
    expect(locationText).toContain('smugglers-landing-token');
    expect(locationText).toContain('sea-cave-token');
    expect(matchedLine('location', location, 'landing')).toMatchObject({ label: 'Pin on a picture' });
    expect(locationText).not.toContain('pin-id');
    expect(locationText).not.toContain('internal-id');
    expect(locationText).not.toContain('check-id');

    const session = {
      title: 'Session 4', structuredNotes: [{ content: 'door-was-open-token', tags: ['decision-token'] }],
      stage: { place: 'under-the-bridge-token', focus: 'everyone-is-listening-token' },
      encounterLog: [{ combatants: [{ name: 'Vesk', notes: 'surrendered-at-dawn-token' }] }],
    };
    const sessionText = documentSearchText('session-log', session);
    for (const token of ['door-was-open-token', 'decision-token', 'under-the-bridge-token', 'everyone-is-listening-token', 'surrendered-at-dawn-token']) {
      expect(sessionText).toContain(token);
    }
  });

  it('keeps complete scene prose searchable while the palette may show a short subtitle', () => {
    const scene = {
      title: 'Questions on the Quay',
      readAloudText: 'A storm presses in.',
      gmNotes: `${'The harbor is quiet. '.repeat(16)}scene-gm-notes-tail-token`,
      rewards: 'a copper seal',
      skillChecks: [{ skill: 'Insight', description: 'notice-the-signal-token' }],
    };
    const searchable = documentSearchText('scene', scene);
    expect(searchable).toContain('scene-gm-notes-tail-token');
    expect(searchable).toContain('notice-the-signal-token');
    expect(searchable).toContain('a copper seal');
  });

  it('searches PC record values as well as array entries without indexing record keys', () => {
    const searchable = documentSearchText('player-character', {
      id: 'private-record-id',
      characterStatistics: {
        attributes: { dexterity: 18 },
        skills: { stealth: 'expertise' },
        actions: ['Hide in the rafters'],
      },
    });
    expect(searchable).toContain('18');
    expect(searchable).toContain('expertise');
    expect(searchable).toContain('Hide in the rafters');
    expect(searchable).not.toContain('private-record-id');
    expect(searchable).not.toContain('stealth');
  });

  it('normalizes matching text but keeps the entire source rather than clipping it', () => {
    const tail = ` ${'long prose. '.repeat(30)}end-of-full-source`;
    const searchable = documentSearchText('article', { title: 'Tide notes', content: `  opening\n${tail}   ` });
    expect(searchable.startsWith('Tide notes opening')).toBe(true);
    expect(searchable.endsWith('end-of-full-source')).toBe(true);
    expect(searchable).not.toContain('\n');
  });
});

describe('the line that matched', () => {
  const ilsa = {
    name: 'Ilsa Marren', aliases: ['Gullmother'], description: 'Runs the ferry.',
    secrets: `${'She keeps to the quay. '.repeat(8)}The week before the wreck she watered the lamp oil, and she told nobody but Oona.${' She waits.'.repeat(20)}`,
  };

  it('is the first field that holds the words, by its name on screen', () => {
    expect(matchedLine('npc', ilsa, 'gullmother')).toMatchObject({ label: 'Also known as', text: 'Gullmother' });
    expect(matchedLine('npc', { ...ilsa, description: 'Has watered eyes.' }, 'watered')?.label).toBe('Description');
  });

  it('is cut at word ends, with the match near its start so a narrow row still shows it', () => {
    const line = matchedLine('npc', ilsa, ' WATERED the lamp ')!;
    expect(line.label).toBe('Secrets');
    expect(line.text.length).toBeLessThan(100);
    expect(line.text.indexOf('watered the lamp')).toBeGreaterThan(0);
    expect(line.text.indexOf('watered the lamp')).toBeLessThan(30);
    const words = line.text.replace(/…/g, '').split(' ');
    expect(words.every((word) => ilsa.secrets.split(' ').some((own) => own.startsWith(word) && own.replace(/[.,]$/, '') === word.replace(/[.,]$/, '')))).toBe(true);
    expect(line.whole).toBe(ilsa.secrets);
  });

  it('keeps the whole of a long run of letters that was typed', () => {
    const typed = 'long prose '.repeat(12).trim();
    expect(matchedLine('article', { title: 'Tides', content: `Before. ${typed} After.` }, typed)?.text).toContain(typed);
  });

  it('is nothing when the words span two fields, or nothing was typed', () => {
    expect(matchedLine('npc', ilsa, 'marren gullmother')).toBeUndefined();
    expect(matchedLine('npc', ilsa, '  ')).toBeUndefined();
  });

  it('says when a log entry it comes from was taken back', () => {
    const entry = (type: string) => ({ title: 'Session 4', structuredNotes: [{ type, content: 'Party learned: The oil was watered' }] });
    const label = (type: string) => matchedLine('session-log', entry(type), 'watered')?.label;
    expect(label('discovery')).toBe('Log entry');
    expect(label('discovery-withdrawn')).toBe('Log entry, taken back');
  });
});
