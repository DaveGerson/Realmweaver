// @vitest-environment jsdom
/**
 * SPEC — components/dialogs/SessionPrepWizard.tsx, the "Leads for tonight" step
 * (Wave 1, lane R1; renamed from "Secrets Check"). Its
 * step id stays `secretsCheck`.
 *
 * Source: docs/design/lazy-dm-lens.md §2 step 4 and §4 R1. Shea's step 4 is
 * "define secrets and clues"; Realmweaver already has the tracker, so the lazy
 * prep path does not need to re-implement it. What it needs is a GLANCE — the
 * last thing you look at before the table sits down.
 *
 * THE CONTRACT
 *
 * 1. IT IS A LENS, NOT AN EDITOR. A listed lead has no tap, no edit and no
 *    delete. Visiting the step writes nothing to the store — not one
 *    campaignService call. Its one write, jotting a new clue for any scene
 *    (persona story LAZ-J1-S3), is covered in tests/lazyPrep.addClue.test.tsx.
 *
 * 2. NOT YET LEARNED ONLY, READ THROUGH THE SECRET ADAPTER.
 *    A lead the party has learned by a discovery entry in a session log never appears here,
 *    whatever it is linked to. Opaque imported flags establish no learning.
 *
 * 3. TONIGHT'S LEADS FIRST WHEN THERE IS A ROSTER. The roster is the wizard's
 *    own curated cast and places — the same `activeNpcIds` /
 *    `activeLocationIds` sets the standard path persists as
 *    `plannedNpcIds` / `plannedLocationIds`, auto-gathered from the chosen
 *    adventure's selected scenes. A lead linked to a roster member of the
 *    right kind is listed first. A lead linked to nothing drops into any
 *    scene, so it is listed after them under "For any scene". A lead
 *    linked only elsewhere is not shown.
 *
 * 4. WITH NO ROSTER, THE WHOLE DECK IS ON THE TABLE. A freeform lazy session —
 *    or an adventure whose scenes have no cast and no place — has an empty
 *    roster: every lead not learned is listed once, with no "For any scene"
 *    group.
 *
 * 5. NO LEADS, NO CRASH. `campaign.secrets` is the one entity array that can
 *    legitimately be `undefined` on an older save (types/CLAUDE.md). That, and a
 *    campaign whose leads are all learned, both render a plain empty state.
 *
 * 6. No AI is involved at any point in this step.
 */

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, fireEvent, within } from '@testing-library/react';
import { renderWithConfirm as render } from './helpers/renderWithConfirm';
import type { Campaign, SessionLog } from '../types/index';

const h = vi.hoisted(() => ({
    createSessionLog: vi.fn((_newLogData: Omit<SessionLog, 'id'>) => 'sess-new'),
    goLive: vi.fn(),
    createSecret: vi.fn(),
    updateSecret: vi.fn(),
    recordPartyLearned: vi.fn(() => true),
    deleteSecret: vi.fn(),
}));

vi.mock('../services/campaignService', () => ({
    campaignService: {
    inDocument: <T,>(_id: string, write: () => T): T => write(),
        createSessionLog: h.createSessionLog,
        goLive: h.goLive,
        createSecret: h.createSecret,
        updateSecret: h.updateSecret,
        recordPartyLearned: h.recordPartyLearned,
        deleteSecret: h.deleteSecret,
    },
}));

import { SessionPrepWizard } from '../components/dialogs/SessionPrepWizard';
import { TEST_TIMEOUT } from './helpers/waits';

// Each test renders the Session Prep wizard: on a loaded machine one passed CI's default 5 s a test
// (5.1 s at load ~20).
vi.setConfig({ testTimeout: TEST_TIMEOUT });

// ── Fixtures ──────────────────────────────────────────────────────────────────

const peopledScene = {
    id: 'scene-1',
    title: 'The Ashen Gate',
    type: 'social',
    status: 'planned',
    readAloudText: '',
    gmNotes: '',
    skillChecks: [],
    rewards: '',
    locationId: 'loc-here',
    npcIds: ['npc-here'],
};

const bareScene = {
    id: 'scene-2',
    title: 'Somewhere, Someday',
    type: 'social',
    status: 'planned',
    readAloudText: '',
    gmNotes: '',
    skillChecks: [],
    rewards: '',
    npcIds: [],
};

const SECRET_HERE_NPC = 'The steward is an ashling';
const SECRET_HERE_PLACE = 'The gate was built over a well';
const SECRET_ELSEWHERE = 'The duchess poisons her own wine';
const SECRET_UNLINKED = 'Someone is counting the days';
const SECRET_SPENT = 'The bell was cast from a stolen crown';
const SECRET_LEARNED_BY_ENTRY = 'The ferryman takes no coin';
const SECRET_STRING_MARK = 'The well remembers names';

const secrets = [
    {
        id: 'sec-here-npc', title: SECRET_HERE_NPC, content: 'He burns cold.', category: 'secret',
        isRevealed: false, linkedEntityIds: ['npc-here'], createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
        id: 'sec-here-place', title: SECRET_HERE_PLACE, content: 'It still has water.', category: 'clue',
        isRevealed: false, linkedEntityIds: ['loc-here'], createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
        id: 'sec-elsewhere', title: SECRET_ELSEWHERE, content: 'A slow one.', category: 'rumor',
        isRevealed: false, linkedEntityIds: ['npc-far'], createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
        id: 'sec-unlinked', title: SECRET_UNLINKED, content: 'Chalk marks on the doors.', category: 'clue',
        isRevealed: false, createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
        id: 'sec-spent', title: SECRET_SPENT, content: 'They already know.', category: 'revelation',
        isRevealed: true, linkedEntityIds: ['npc-here', 'loc-here'], createdAt: '2026-01-01T00:00:00.000Z',
    },
];

// a lead learned by its "Party learned" entry alone (no mark, as the tracker
// now records a tap), and one whose mark was hand-edited to the string "true" (no mark).
const learnedByEntry = {
    id: 'sec-entry', title: SECRET_LEARNED_BY_ENTRY, content: 'Only stories.', category: 'secret',
    isRevealed: false, linkedEntityIds: ['npc-here'], createdAt: '2026-01-01T00:00:00.000Z',
};
const stringMark = {
    id: 'sec-string', title: SECRET_STRING_MARK, content: 'Every one.', category: 'clue',
    isRevealed: 'true', linkedEntityIds: ['loc-here'], createdAt: '2026-01-01T00:00:00.000Z',
};
const tappedLog = {
    id: 'log-1', title: 'Session 1', status: 'completed', sessionDate: '2026-01-02T00:00:00.000Z',
    structuredNotes: [{ id: 'e1', timestamp: '2026-01-02T00:00:00.000Z', content: `Party learned: ${SECRET_LEARNED_BY_ENTRY}`, type: 'discovery', taggedEntityIds: ['sec-entry'] }],
};

const baseCampaign = {
    id: 'c1',
    title: 'Ashfall',
    settingType: 'custom',
    setting: 'A dying empire',
    articles: [],
    adventures: [
        { id: 'adv-peopled', title: 'The Ashen Vault', hook: '', theme: '', scenes: [peopledScene] },
        { id: 'adv-bare', title: 'The Empty Road', hook: '', theme: '', scenes: [bareScene] },
    ],
    npcs: [
        { id: 'npc-here', name: 'Steward Angus', description: '' },
        { id: 'npc-far', name: 'Duchess Vell', description: '' },
    ],
    locations: [{ id: 'loc-here', name: 'The Ashen Gate', description: '' }],
    factions: [],
    items: [],
    sessionLogs: [{ ...tappedLog, structuredNotes: [
        { id: 'spent', timestamp: '2026-01-02T00:00:00.000Z', content: `Party learned: ${SECRET_SPENT}`, type: 'discovery', taggedEntityIds: ['sec-spent'] },
    ] }],
    playerCharacters: [],
    plots: [],
    notes: [],
    secrets,
} as unknown as Campaign;

const withSecrets = (next: unknown): Campaign =>
    ({ ...(baseCampaign as unknown as Record<string, unknown>), secrets: next }) as unknown as Campaign;

// ── Helpers ───────────────────────────────────────────────────────────────────

const nav = () => screen.getByRole('navigation', { name: /wizard steps/i });
const gotoStep = (label: RegExp) => fireEvent.click(within(nav()).getByRole('button', { name: label }));
const lazyToggle = () => screen.getByRole('button', { name: /lazy/i });

/** Renders the wizard, optionally picks an adventure, turns the lazy path on, opens Leads for tonight. */
const openSecretsCheck = (campaign: Campaign, adventureName?: RegExp) => {
    render(<SessionPrepWizard campaign={campaign} onComplete={() => {}} onClose={() => {}} />);
    if (adventureName) fireEvent.click(screen.getByRole('button', { name: adventureName }));
    fireEvent.click(lazyToggle());
    gotoStep(/^Leads for tonight/);
};

const mutators = () => [h.createSecret, h.updateSecret, h.recordPartyLearned, h.deleteSecret, h.createSessionLog, h.goLive];

beforeEach(() => {
    mutators().forEach(m => m.mockClear());
});

afterEach(() => {
  cleanup();
  localStorage.clear(); // the wizard remembers Lazy prep here
});

// ── Tests ─────────────────────────────────────────────────────────────────────

it('keeps tonight’s cast and places distinct when off-scene records share their IDs', () => {
  const campaign = {
    ...withSecrets([
      { ...secrets[0], linkedEntityRefs: ['rec:npcs/npc-here'] },
      { ...secrets[1], linkedEntityRefs: ['rec:locations/loc-here'] },
      { ...secrets[0], id: 'cellar', title: 'The cellar floods', linkedEntityRefs: ['rec:locations/npc-here'] },
      { ...secrets[1], id: 'smith', title: 'The smith lies', linkedEntityRefs: ['rec:npcs/loc-here'] },
    ]),
    locations: [...baseCampaign.locations, { ...baseCampaign.locations[0], id: 'npc-here', name: 'Cellar' }],
    npcs: [...baseCampaign.npcs, { ...baseCampaign.npcs[0], id: 'loc-here', name: 'Smith' }],
  };
  openSecretsCheck(campaign, /The Ashen Vault/);

  const tonight = screen.getByRole('list', { name: 'Leads for tonight' });
  expect(within(tonight).getByText(SECRET_HERE_NPC)).toBeTruthy();
  expect(within(tonight).getByText(SECRET_HERE_PLACE)).toBeTruthy();
  expect(screen.queryByText('The cellar floods')).toBeNull();
  expect(screen.queryByText('The smith lies')).toBeNull();
});

describe('SessionPrepWizard — the Leads for tonight step narrows to tonight', () => {
    it('shows the unrevealed secrets that concern tonight\'s cast and places', () => {
        openSecretsCheck(baseCampaign, /The Ashen Vault/);

        expect(screen.getByText(SECRET_HERE_NPC)).toBeTruthy();
        expect(screen.getByText(SECRET_HERE_PLACE)).toBeTruthy();
    });

    it('hides a secret that concerns only entities who are not in tonight\'s session', () => {
        openSecretsCheck(baseCampaign, /The Ashen Vault/);

        expect(screen.queryByText(SECRET_ELSEWHERE)).toBeNull();
    });

    it('lists a lead linked to nothing after tonight\'s, under "For any scene"', () => {
        openSecretsCheck(baseCampaign, /The Ashen Vault/);

        const tonight = screen.getByRole('list', { name: 'Leads for tonight' });
        expect(within(tonight).getByText(SECRET_HERE_NPC)).toBeTruthy();
        expect(within(tonight).queryByText(SECRET_UNLINKED)).toBeNull();

        const anyScene = screen.getByRole('region', { name: 'For any scene' });
        expect(within(anyScene).getByText(SECRET_UNLINKED)).toBeTruthy();
        expect(within(anyScene).queryByText(SECRET_HERE_NPC)).toBeNull();
        // Tonight's leads come first.
        expect(tonight.compareDocumentPosition(anyScene) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('never shows a lead the party learned by its "Party learned" entry alone; a "true" string is no mark', () => {
        const campaign = {
            ...(withSecrets([...secrets, learnedByEntry, stringMark]) as unknown as Record<string, unknown>),
            sessionLogs: [tappedLog],
        } as unknown as Campaign;
        openSecretsCheck(campaign, /The Ashen Vault/);

        expect(screen.queryByText(SECRET_LEARNED_BY_ENTRY)).toBeNull();
        expect(screen.getByText(SECRET_STRING_MARK)).toBeTruthy();
    });

    it('never shows a secret the party has already been told, however well linked', () => {
        openSecretsCheck(baseCampaign, /The Ashen Vault/);
        expect(screen.queryByText(SECRET_SPENT)).toBeNull();

        cleanup();
    localStorage.clear();

        openSecretsCheck(baseCampaign);
        expect(screen.queryByText(SECRET_SPENT)).toBeNull();
    });
});

describe('SessionPrepWizard — the Leads for tonight step with no roster', () => {
    it('lists every lead not learned, once, for a freeform lazy session', () => {
        openSecretsCheck(baseCampaign);

        expect(screen.getByText(SECRET_HERE_NPC)).toBeTruthy();
        expect(screen.getByText(SECRET_HERE_PLACE)).toBeTruthy();
        expect(screen.getByText(SECRET_ELSEWHERE)).toBeTruthy();
        expect(screen.getAllByText(SECRET_UNLINKED)).toHaveLength(1);
        // With no roster there is no "For any scene" group.
        expect(screen.queryByRole('region', { name: 'For any scene' })).toBeNull();
    });

    it('lists every lead not learned when the chosen adventure has no cast and no place', () => {
        openSecretsCheck(baseCampaign, /The Empty Road/);

        expect(screen.getByText(SECRET_HERE_NPC)).toBeTruthy();
        expect(screen.getByText(SECRET_ELSEWHERE)).toBeTruthy();
        expect(screen.getByText(SECRET_UNLINKED)).toBeTruthy();
    });
});

describe('SessionPrepWizard — the Leads for tonight step on a campaign with nothing to show', () => {
    it('renders an empty state when the campaign has no secrets array at all', () => {
        openSecretsCheck(withSecrets(undefined));

        expect(screen.getByText('No leads for tonight.')).toBeTruthy();
    });

    it('renders an empty state when the campaign has an empty secrets array', () => {
        openSecretsCheck(withSecrets([]));

        expect(screen.getByText('No leads for tonight.')).toBeTruthy();
    });

    it('renders an empty state when every lead has already been learned', () => {
        openSecretsCheck({ ...baseCampaign, sessionLogs: [{ ...tappedLog, structuredNotes: secrets.map(s => ({
            id: `learned-${s.id}`, timestamp: '2026-01-02T00:00:00.000Z', content: `Party learned: ${s.title}`, type: 'discovery', taggedEntityIds: [s.id],
        })) }] } as unknown as Campaign);

        expect(screen.getByText('No leads for tonight.')).toBeTruthy();
        expect(screen.queryByText(SECRET_HERE_NPC)).toBeNull();
    });

    it('renders an empty state, not a crash, when nothing in the deck touches tonight', () => {
        const orphaned = secrets
            .filter(s => !s.isRevealed)
            .map(s => ({ ...s, linkedEntityIds: ['npc-far'] }));

        openSecretsCheck(withSecrets(orphaned), /The Ashen Vault/);

        expect(screen.getByText('No leads for tonight.')).toBeTruthy();
    });
});

describe('SessionPrepWizard — the Leads for tonight step edits none of the leads it lists', () => {
  it('offers no reveal, edit, delete or create-a-lead control', () => {
        openSecretsCheck(baseCampaign, /The Ashen Vault/);

        expect(screen.queryByRole('button', { name: /reveal/i })).toBeNull();
        expect(screen.queryByRole('button', { name: /delete/i })).toBeNull();
        expect(screen.queryByRole('button', { name: /edit/i })).toBeNull();
        expect(screen.queryByRole('button', { name: /new secret|add secret|add a lead|party learned/i })).toBeNull();
    });

    it('writes nothing to the store just by being looked at', () => {
        openSecretsCheck(baseCampaign, /The Ashen Vault/);

        expect(h.createSecret).not.toHaveBeenCalled();
        expect(h.updateSecret).not.toHaveBeenCalled();
        expect(h.recordPartyLearned).not.toHaveBeenCalled();
        expect(h.deleteSecret).not.toHaveBeenCalled();
        expect(h.createSessionLog).not.toHaveBeenCalled();
        expect(h.goLive).not.toHaveBeenCalled();
    });
});
