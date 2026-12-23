// @vitest-environment jsdom
/**
 * SPEC — components/views/TonightsTable.tsx (Wave 1, lane P1)
 *
 * Tonight's Table is the story-first campaign home. Opening a mid-campaign
 * campaign should answer "what matters tonight?", so it leads with the recap,
 * shows populated signals, gathers missing material into one invitation, and
 * keeps the available play routes reachable:
 *
 * 1. **Previously on** — the last written-up session's loose ends and recap,
 *    printed as they were written. The text itself, not a link to the session
 *    log. The recap shown is the GM's own; the player recap belongs to the
 *    players and is never shown here in its place.
 *
 * 2. **Plots in play** — every active thread, stalest first, each with how long
 *    it has sat still in sessions. A row takes the GM to the thread.
 *
 * 3. **Who's been offstage** — the cast ranked by how long since the table saw
 *    them, longest first, capped at six so the panel stays readable. A row
 *    takes the GM to the NPC.
 *
 * 4. **Loaded guns** — unrevealed secrets pointing at someone or somewhere
 *    tonight will touch, named alongside what primed them. A secret the table
 *    has already been told never appears; the panel is the GM's private
 *    inventory of shots not yet fired.
 *
 * 5. **One button** — "Prep tonight's session" ("Prep another session" when one
 *    is prepared) opens the Session Prep Wizard the same way the Session Manager
 *    does: the wizard is handed the campaign, finishing it hands the new session
 *    id back through onGoLive, and closing it changes nothing. Pressing the
 *    button twice opens one wizard, not two. While a session is live, the way
 *    back to it takes the button's place (tonightsTable.readyToRun.test.tsx).
 *
 * Empty signal categories do not become empty cards. One invitation points to
 * existing creation and session routes. Accent colours come from
 * ENTITY_TYPE_CONFIG and nowhere else, and indigo — RealmChat's colour —
 * appears nowhere on this screen.
 *
 * 6. **One gilded button** (O2) — the next thing to do is the only gold on the
 *    page: run the prepared session, or prep one. Starting with no prep and the
 *    solo strip under the header ("No table tonight? Play solo with the AI DM.")
 *    are secondary, and nothing here promises the player "your world".
 */

import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, within, fireEvent, waitFor } from '@testing-library/react';
import type { Campaign, SessionLog } from '../types/index';
import { ENTITY_TYPE_CONFIG } from '../utils/entityUtils';
import { ToastProvider } from '../hooks/useToast';
import { ConfirmDialogProvider } from '../hooks/useConfirmDialog';
import { TEST_TIMEOUT, WAIT } from './helpers/waits';

// The Session Prep wizard is a lazy view of Tonight's Table, as the table is in
// TableShell.test.tsx, whose 1 s wait for it failed at load ~20: the waits for the wizard get room,
// and so does each test (4.4 s of CI's 5 s at load ~20).
vi.setConfig({ testTimeout: TEST_TIMEOUT });

const h = vi.hoisted(() => ({
  wizardProps: [] as Record<string, unknown>[],
}));

vi.mock('@/components/dialogs/SessionPrepWizard', () => ({
  SessionPrepWizard: (props: Record<string, unknown>) => {
    h.wizardProps.push(props);
    return (
      <div role="dialog" aria-label="Session Prep Wizard">
        <button onClick={() => (props.onComplete as (id: string) => void)('sess-new')}>Stub go live</button>
        <button onClick={() => (props.onClose as () => void)()}>Stub close</button>
      </div>
    );
  },
}));

const { TonightsTable } = await import('../components/views/TonightsTable');

// --- fixtures -------------------------------------------------------------

function session(over: Partial<SessionLog> & { id: string }): SessionLog {
  return {
    title: `Session ${over.id}`,
    status: 'completed',
    sessionDate: '2026-01-01',
    plannedSceneIds: [],
    prepNotes: '',
    relatedPlotIds: [],
    runningNotes: '',
    structuredNotes: [],
    encounterLog: [],
    recap: '',
    notableEvents: '',
    looseEnds: '',
    ...over,
  } as SessionLog;
}

function note(id: string, taggedEntityIds: string[]) {
  return { id, timestamp: '2026-01-01T20:00:00.000Z', content: 'Appeared at the table.', type: 'npc-appearance' as const, taggedEntityIds };
}

function makeCampaign(over: Record<string, unknown> = {}): Campaign {
  return {
    id: 'camp-1',
    title: 'Ashfall',
    setting: 'A dying empire',
    settingType: 'custom',
    npcs: [],
    locations: [],
    factions: [],
    items: [],
    adventures: [],
    articles: [],
    sessionLogs: [],
    playerCharacters: [],
    plots: [],
    notes: [],
    secrets: [],
    ...over,
  } as unknown as Campaign;
}

const RECAP = 'The party burned the ledger and walked out of the Ashen Gate before dawn.';
const LOOSE_ENDS = 'Nobody has explained where Brannock went, and the seal is still missing.';
const PLAYER_RECAP = 'You escaped the gate. Roll for the road ahead.';

const full = makeCampaign({
  npcs: [
    { id: 'npc-serah', name: 'Serah' },
    { id: 'npc-brannock', name: 'Brannock' },
    { id: 'npc-torvald', name: 'Torvald' },
    { id: 'npc-ivet', name: 'Ivet' },
  ],
  locations: [{ id: 'loc-gate', name: 'The Ashen Gate' }],
  plots: [
    { id: 'plot-crown', title: 'The Crown Beneath', status: 'active', description: '', relatedEntityIds: [] },
    { id: 'plot-salt', title: 'Salt in the Wells', status: 'active', description: '', relatedEntityIds: [] },
    { id: 'plot-done', title: 'The Burned Ledger', status: 'resolved', description: '', relatedEntityIds: [] },
    { id: 'plot-cold', title: 'The Cold Road', status: 'dormant', description: '', relatedEntityIds: [] },
  ],
  sessionLogs: [
    session({
      id: 's1', title: 'The Drowned Gate', sessionDate: '2026-01-01',
      structuredNotes: [note('n1', ['npc-serah'])],
      plotProgressions: { 'plot-crown': 'advanced' },
    }),
    session({
      id: 's2', title: 'The Ashen Vault', sessionDate: '2026-02-01',
      structuredNotes: [note('n2', ['npc-brannock']), {
        id: 'learned-seal', type: 'discovery', timestamp: '2026-02-01T20:00:00Z',
        content: 'Party learned: The seal was already broken', taggedEntityIds: ['sec-spent'],
      }],
      recap: RECAP,
      looseEnds: LOOSE_ENDS,
      playerRecap: PLAYER_RECAP,
    }),
    session({
      id: 's3', title: 'The Salt Stair', sessionDate: '2026-04-01', status: 'planned',
      plannedNpcIds: ['npc-serah'],
      plannedLocationIds: ['loc-gate'],
    }),
  ],
  secrets: [
    {
      id: 'sec-serah', title: 'Serah sold the seal', content: 'She took coin from the Vault.',
      category: 'secret', isRevealed: false, linkedEntityIds: ['npc-serah'], createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'sec-gate', title: 'The gate remembers its dead', content: 'It counts them by name.',
      category: 'clue', isRevealed: false, linkedEntityIds: ['loc-gate'], createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'sec-spent', title: 'The seal was already broken', content: 'Told at the table in session two.',
      category: 'revelation', isRevealed: true, linkedEntityIds: ['npc-serah'], createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'sec-ivet', title: 'Ivet is waiting somewhere else', content: 'Far from tonight.',
      category: 'clue', isRevealed: false, linkedEntityIds: ['npc-ivet'], createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
});

const noop = () => {};

/** Toast / confirm providers are available to the view, as in the real app. */
const Providers: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ToastProvider><ConfirmDialogProvider>{children}</ConfirmDialogProvider></ToastProvider>
);

function renderTable(over: {
  campaign?: Campaign;
  onNavigate?: typeof noop;
  onGoLive?: (id: string) => void;
  onQuickStart?: () => void;
} = {}) {
  const onNavigate = vi.fn();
  const onGoLive = vi.fn();
  render(
    <Providers>
      <TonightsTable
        campaign={over.campaign ?? full}
        onNavigate={over.onNavigate ?? onNavigate}
        onGoLive={over.onGoLive ?? onGoLive}
        onQuickStart={over.onQuickStart}
      />
    </Providers>
  );
  return { onNavigate, onGoLive };
}

function region(name: RegExp) {
  return screen.getByRole('region', { name });
}

const accentPattern = (type: string) =>
  new RegExp(`-${ENTITY_TYPE_CONFIG[type].color}-\\d{3}`);

beforeEach(() => { h.wizardProps.length = 0; });
afterEach(() => {
  cleanup();
  localStorage.clear();
});

// --- the screen itself ----------------------------------------------------

describe('TonightsTable — the front door', () => {
  it('names itself', () => {
    renderTable();
    expect(screen.getByRole('heading', { level: 1, name: /tonight.s table/i })).toBeTruthy();
  });

  it('shows populated recap and story signals', () => {
    renderTable();
    expect(region(/previously on/i)).toBeTruthy();
    expect(region(/plots in play/i)).toBeTruthy();
    expect(region(/offstage/i)).toBeTruthy();
    expect(region(/loaded guns/i)).toBeTruthy();
  });

  it('shows the populated part of a mixed campaign without empty signal cards or a lingering setup invitation', () => {
    const campaign = makeCampaign({
      plots: [{ id: 'plot-first', title: 'The First Bell', status: 'active', description: '', relatedEntityIds: [] }],
    });
    renderTable({ campaign });
    expect(region(/plots in play/i).textContent).toContain('The First Bell');
    expect(screen.queryByRole('region', { name: /offstage|spotlight|loaded guns|moments/i })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Give the story another thread to follow' })).toBeNull();
  });

  it('leaves indigo to RealmChat', () => {
    const { container } = render(
      <Providers><TonightsTable campaign={full} onNavigate={noop} onGoLive={noop} /></Providers>
    );
    expect(container.innerHTML).not.toMatch(/indigo/);
  });
});

// --- previously on --------------------------------------------------------

describe('Previously on — the last session, in its own words', () => {
  it('prints the recap and the loose ends as they were written', () => {
    renderTable();
    const panel = region(/previously on/i);
    expect(panel.textContent).toContain(RECAP);
    expect(panel.textContent).toContain(LOOSE_ENDS);
  });

  it('names the session the words came from', () => {
    renderTable();
    expect(region(/previously on/i).textContent).toContain('The Ashen Vault');
  });

  it('reads the last completed session, not a planned one', () => {
    renderTable();
    expect(region(/previously on/i).textContent).not.toContain('The Salt Stair');
  });

  it('shows the words themselves, with nothing to click', () => {
    renderTable();
    const panel = region(/previously on/i);
    expect(within(panel).queryAllByRole('button')).toHaveLength(0);
    expect(within(panel).queryAllByRole('link')).toHaveLength(0);
  });

  it('never puts the players\' recap where the GM\'s belongs', () => {
    renderTable();
    expect(document.body.textContent).not.toContain(PLAYER_RECAP);
  });

  it('uses one compact invitation when a campaign has no story material', () => {
    renderTable({ campaign: makeCampaign() });
    expect(screen.getByRole('heading', { name: 'Give the story another thread to follow' })).toBeTruthy();
    expect(screen.getByText(/Create a face in NPCs, a plot in Plots & Arcs, or a clue in Leads & Lore/)).toBeTruthy();
    expect(screen.queryByRole('region', { name: /Previously on|Plots in play|offstage|Spotlight|Loaded guns|Moments/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Shape tonight's session/ })).toBeTruthy();
  });

  it('does not add a separate empty recap card when the last session was left blank', () => {
    const campaign = makeCampaign({
      sessionLogs: [session({ id: 's1', title: 'The Drowned Gate', recap: '', looseEnds: '' })],
    });
    renderTable({ campaign });
    expect(screen.queryByRole('region', { name: /Previously on/i })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Give the story another thread to follow' })).toBeTruthy();
  });

  it('does not crash on a legacy save missing recap/looseEnds entirely (Stage 1 review finding #3)', () => {
    const legacySession = session({ id: 's1', title: 'The Drowned Gate' });
    // Simulate a hand-edited/legacy save: `migrateCampaignsData` back-fills
    // `structuredNotes`/`relatedPlotIds`/etc but never `recap`/`looseEnds`, so
    // a real import can leave these fields undefined despite the SessionLog
    // type saying they are required strings.
    delete legacySession.recap;
    delete legacySession.looseEnds;

    const campaign = makeCampaign({ sessionLogs: [legacySession] });
    expect(() => renderTable({ campaign })).not.toThrow();
    expect(screen.queryByRole('region', { name: /Previously on/i })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Give the story another thread to follow' })).toBeTruthy();
  });

  it('shows loose ends alone when only the recap is blank', () => {
    const campaign = makeCampaign({
      sessionLogs: [session({ id: 's1', title: 'The Drowned Gate', recap: '', looseEnds: LOOSE_ENDS })],
    });
    renderTable({ campaign });
    expect(region(/previously on/i).textContent).toContain(LOOSE_ENDS);
  });
});

// --- plots in play --------------------------------------------------------

describe('Plots in play — sorted by how long they have sagged', () => {
  it('lists the plots stalest first', () => {
    renderTable();
    const rows = within(region(/plots in play/i)).getAllByRole('button');
    expect(rows[0].textContent).toContain('Salt in the Wells');   // never moved
    expect(rows[1].textContent).toContain('The Crown Beneath');   // moved once, two sessions back
  });

  it('says how long each has sat still, in sessions', () => {
    renderTable();
    const panel = region(/plots in play/i);
    expect(within(panel).getByText("Hasn't moved yet")).toBeTruthy();
    expect(within(panel).getByText("Hasn't moved in 1 session")).toBeTruthy();
  });

  it('leaves resolved and dormant threads out', () => {
    renderTable();
    const panel = region(/plots in play/i);
    expect(panel.textContent).not.toContain('The Burned Ledger');
    expect(panel.textContent).not.toContain('The Cold Road');
  });

  it('takes the GM to the thread', () => {
    const { onNavigate } = renderTable();
    fireEvent.click(within(region(/plots in play/i)).getByRole('button', { name: /The Crown Beneath/ }));
    expect(onNavigate).toHaveBeenCalledWith('plot', 'plot-crown');
  });

  it('wears the thread accent from ENTITY_TYPE_CONFIG', () => {
    renderTable();
    expect(within(region(/plots in play/i)).getByText('The Crown Beneath').className)
      .toMatch(accentPattern('plot'));
  });

  it('omits the empty threads panel while the shared invitation remains', () => {
    renderTable({ campaign: makeCampaign() });
    expect(screen.queryByRole('region', { name: /plots in play/i })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Give the story another thread to follow' })).toBeTruthy();
  });
});

// --- who's been offstage --------------------------------------------------

describe("Who's been offstage — the faces the story stopped looking at", () => {
  it('ranks the longest absence first and never-met faces last', () => {
    renderTable();
    const rows = within(region(/offstage/i)).getAllByRole('button');
    // Serah last appeared a session before Brannock; Ivet and Torvald have
    // never been on stage, so they fall to the end and break by name.
    expect(rows.map(r => r.textContent)).toEqual([
      expect.stringContaining('Serah'),
      expect.stringContaining('Brannock'),
      expect.stringContaining('Ivet'),
      expect.stringContaining('Torvald'),
    ]);
  });

  it('says when each was last on stage, in sessions', () => {
    renderTable();
    const panel = region(/offstage/i);
    expect(within(panel).getByText('Last seen 1 session ago')).toBeTruthy();  // Serah, session one of two
    expect(within(panel).getByText('Last seen last session')).toBeTruthy();   // Brannock, session two
    expect(within(panel).getAllByText('No appearance logged')).toHaveLength(2); // Torvald, Ivet
  });

  it('takes the GM to the NPC', () => {
    const { onNavigate } = renderTable();
    fireEvent.click(within(region(/offstage/i)).getByRole('button', { name: /Serah/ }));
    expect(onNavigate).toHaveBeenCalledWith('npc', 'npc-serah');
  });

  it('wears the NPC accent from ENTITY_TYPE_CONFIG', () => {
    renderTable();
    expect(within(region(/offstage/i)).getByText('Serah').className)
      .toMatch(accentPattern('npc'));
  });

  it('stops at six so the panel stays readable', () => {
    const campaign = makeCampaign({
      npcs: Array.from({ length: 12 }, (_, i) => ({ id: `npc-${i}`, name: `Face ${String(i).padStart(2, '0')}` })),
    });
    renderTable({ campaign });
    expect(within(region(/offstage/i)).getAllByRole('button')).toHaveLength(6);
  });

  it('omits the empty offstage panel while the shared invitation remains', () => {
    renderTable({ campaign: makeCampaign() });
    expect(screen.queryByRole('region', { name: /offstage/i })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Give the story another thread to follow' })).toBeTruthy();
  });
});

// --- loaded guns ----------------------------------------------------------

describe('Loaded guns — what is primed and pointing at tonight', () => {
  it('names the secret', () => {
    renderTable();
    expect(region(/loaded guns/i).textContent).toContain('Serah sold the seal');
  });

  it('names what put it in range', () => {
    renderTable();
    // The gate is planned for the next session; the secret concerns it.
    const panel = region(/loaded guns/i);
    expect(panel.textContent).toContain('The gate remembers its dead');
    expect(panel.textContent).toContain('The Ashen Gate');
  });

  it('never reloads a secret the table has already been told', () => {
    renderTable();
    expect(document.body.textContent).not.toContain('The seal was already broken');
  });

  it('leaves out a secret pointing nowhere near tonight', () => {
    renderTable();
    expect(region(/loaded guns/i).textContent).not.toContain('Ivet is waiting somewhere else');
  });

  it('omits the empty secrets panel while the shared invitation remains', () => {
    renderTable({ campaign: makeCampaign() });
    expect(screen.queryByRole('region', { name: /loaded guns/i })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Give the story another thread to follow' })).toBeTruthy();
  });
});

// --- the one button -------------------------------------------------------

describe('the way into the Session Prep Wizard', () => {
  // `full` has a session prepared already, so the header offers to prep another.
  const PREP = /^prep another session$/i;

  it('is one button', () => {
    renderTable();
    const button = screen.getByRole('button', { name: PREP });
    expect(button.tagName).toBe('BUTTON');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the wizard with the campaign', async () => {
    renderTable();
    fireEvent.click(screen.getByRole('button', { name: PREP }));
    await screen.findByRole('dialog', {}, WAIT);
    expect(h.wizardProps).toHaveLength(1);
    expect(h.wizardProps[0].campaign).toBe(full);
    expect(typeof h.wizardProps[0].onComplete).toBe('function');
    expect(typeof h.wizardProps[0].onClose).toBe('function');
  });

  it('opens one wizard however many times the button is pressed', async () => {
    renderTable();
    const button = screen.getByRole('button', { name: PREP });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByRole('dialog', {}, WAIT);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('hands the finished session on and closes', async () => {
    const { onGoLive } = renderTable();
    fireEvent.click(screen.getByRole('button', { name: PREP }));
    await screen.findByRole('dialog', {}, WAIT);
    fireEvent.click(screen.getByRole('button', { name: 'Stub go live' }));
    expect(onGoLive).toHaveBeenCalledTimes(1);
    expect(onGoLive).toHaveBeenCalledWith('sess-new');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), WAIT);
  });

  it('changes nothing when the wizard is closed', async () => {
    const { onGoLive } = renderTable();
    fireEvent.click(screen.getByRole('button', { name: PREP }));
    await screen.findByRole('dialog', {}, WAIT);
    fireEvent.click(screen.getByRole('button', { name: 'Stub close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), WAIT);
    expect(onGoLive).not.toHaveBeenCalled();
  });

  it('stands down while a session is already live', () => {
    const campaign = makeCampaign({
      activeSessionId: 'sess-live',
      sessionLogs: [session({ id: 'sess-live', title: 'Tonight', status: 'active' })],
    });
    renderTable({ campaign });
    expect(screen.queryByRole('button', { name: /prep (tonight.s|another) session/i })).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Continue Session' }).disabled).toBe(false);
  });
});

it('keeps one gilded button on the page, with every door wired', () => {
  renderTable({ onQuickStart: noop });
  const gilded = screen.getAllByRole('button').filter((b) => /\bbg-gilded\b/.test(b.className));
  expect(gilded.map((b) => b.textContent?.trim())).toEqual(['Run this session']);
  expect(screen.getByRole('button', { name: 'Start without prep' })).toBeTruthy();
});

// --- voice ----------------------------------------------------------------

describe('The writing-room voice', () => {
  it('keeps data-modeling words off the screen', () => {
    renderTable();
    expect(document.body.textContent).not.toMatch(/\bentit(y|ies)\b|\bschema\b|\bmetadata\b|\bfield\b|\brecords?\b/i);
  });

  it('keeps them off the empty screen too', () => {
    renderTable({ campaign: makeCampaign() });
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/\bentit(y|ies)\b|\bschema\b|\bmetadata\b|\bfield\b|\brecords?\b/i);
    expect(text).not.toMatch(/\bno (npcs|plots|secrets|sessions|data|results)\b/i);
    expect(text).not.toMatch(/!/);
  });

  it('speaks the same way with the live session wired', () => {
    renderTable({ campaign: makeCampaign(), onQuickStart: noop });
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/\bentit(y|ies)\b|\bschema\b|\bmetadata\b|\bfield\b|\brecords?\b/i);
    expect(text).not.toMatch(/!/);
  });
});
