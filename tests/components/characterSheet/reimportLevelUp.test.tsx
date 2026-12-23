// @vitest-environment jsdom
import React, { useMemo, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { PlayerCharacter } from '../../../types/index';
import type { MechanicalBuild } from '../../../types/MechanicalBuild';
import type { PdfOutcome, ReadPdfPages } from '../../../components/generators/manifestImport/readPdfFile';
import { readBuild } from '../../../utils/build5e/readBuild';
import { createStoryProfile } from '../../../utils/storyProfile';
import { sheetBuild, sheetPc } from '../../fixtures/build5e/sheetBuild';
import { SYNTHETIC_CASTER_EXPECTED } from '../../fixtures/build5e/syntheticManifests';

const inDocumentSpy = vi.fn(<R,>(_docId: string, write: () => R): R => write());
const storeState = {
  campaigns: [],
  activeCampaignId: 'doc-campaign-1',
  saveStatus: 'idle',
  lastSavedAt: null,
  appStatus: 'editing',
};

vi.mock('@/services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => storeState,
    getActiveCampaign: () => undefined,
    inDocument: <R,>(docId: string, write: () => R): R => inDocumentSpy(docId, write) as R,
  },
}));

const { PlayerCharacterEditor } = await import('../../../components/editors/PlayerCharacterEditor');
const { ConfirmDialogProvider } = await import('../../../hooks/useConfirmDialog');

afterEach(() => {
  cleanup();
  inDocumentSpy.mockClear();
  storeState.activeCampaignId = 'doc-campaign-1';
});

/** Builds a synthetic Level 4 -> Level 5 caster `PdfOutcome` with +8 Max HP, Fireball, and 3rd-level slots. */
function makeLevel5WizardOutcome(): PdfOutcome {
  const build = sheetBuild({
    imported: {
      manifestId: '',
      fileName: 'aurelia-level5.pdf',
      sha256: 'e'.repeat(64),
      at: '2026-11-10T18:00:00.000Z',
    },
    classes: [
      {
        id: 'bl-class-wizard',
        source: 'p1 l3',
        ref: 'srd521.class.wizard',
        book: 'PHB-2024 172',
        name: 'Wizard',
        subclass: 'Evoker',
        level: 4,
      },
      {
        id: 'bl-class-warlock',
        source: 'p1 l3',
        name: 'Warlock',
        level: 1,
      },
    ],
    abilities: { str: 8, dex: 14, con: 14, int: 18, wis: 12, cha: 14 },
    hpMax: 30,
    ac: 13,
    hitDice: '4d6 + 1d8',
    printed: {
      abilityMods: { int: 4, dex: 2 },
      saves: {},
      skills: {},
      passives: {},
      proficiencyBonus: 3,
      ac: 13,
      casting: [{ className: 'Wizard', saveDc: 15, attackBonus: 7 }],
    },
    features: [
      ...sheetBuild().features,
      {
        id: 'feat-war-caster-p2l15',
        source: 'p2 l15',
        group: 'feat',
        name: 'War Caster',
        book: 'PHB-2024 209',
        text: 'Advantage on Constitution saving throws for Concentration.',
      },
    ],
    slots: [
      { id: 'bl-slot-1', level: 1, max: 4, pact: false },
      { id: 'bl-slot-2nd', level: 2, max: 3, pact: false },
      { id: 'bl-slot-pact', level: 1, max: 1, pact: true },
    ],
    spells: [
      ...sheetBuild().spells.map((s) =>
        s.name === 'Shield' ? { ...s, state: 'listed' as const } : s,
      ),
      {
        id: 'spell-fireball-p3l30',
        source: 'p3 l30',
        name: 'Fireball',
        ref: 'srd521.spell.fireball',
        book: 'PHB-2024 274',
        level: 3,
        from: 'Wizard',
        state: 'prepared',
        saveOrAttack: 'DEX 15',
        castingTime: '1A',
        range: '150 ft.',
        components: 'V/S/M',
        duration: 'Instantaneous',
        notes: '',
      },
    ],
    resources: [
      {
        id: 'bl-res-1',
        source: 'p2 l20',
        name: 'Arcane Recovery',
        max: 2,
        recharge: 'long',
        note: 'Once per Long Rest',
      },
    ],
    inventory: [
      {
        id: 'bl-item-1',
        source: 'p2 l30',
        name: 'Backpack',
        ref: 'srd521.equipment.backpack',
        quantity: 1,
        weight: '5 lb.',
        equipped: false,
        attuned: false,
        storyItem: false,
      },
      {
        id: 'bl-item-3',
        source: 'p2 l32',
        name: 'Ring of Tides',
        book: 'DMG-2024 300',
        quantity: 1,
        weight: '--',
        equipped: false,
        attuned: false,
        storyItem: false,
      },
    ],
    issues: [
      {
        id: 'equip-col-missing',
        kind: 'other',
        category: 'source_missing',
        path: 'inventory.equipped',
        detail: 'No equipped column printed.',
        status: 'open',
      },
    ],
  });

  return {
    kind: 'draft',
    draft: {
      identity: { characterName: 'Aurelia PDF', playerName: 'Sam' },
      build,
      story: {
        ...createStoryProfile(),
        sharedWithDm: true,
        ideals: 'Every spell has a true name.',
        backstory: 'PDF backstory that should not clobber campaign story.',
      },
      storyFlags: [],
      report: {
        pages: 5,
        lines: 100,
        placed: 85,
        story: 5,
        boilerplate: 10,
        unplaced: 0,
        srdLinked: 12,
        observedNotFound: 0,
      },
    },
  };
}

function StatefulEditorHost({
  initialPc,
  documentId = 'doc-campaign-1',
  embedded = false,
  readPdfPages,
  importPdf,
  onUpdateSpy,
}: {
  initialPc: PlayerCharacter;
  documentId?: string;
  embedded?: boolean;
  readPdfPages?: ReadPdfPages;
  importPdf?: (file: File, signal?: AbortSignal) => Promise<PdfOutcome>;
  onUpdateSpy: (id: string, patch: Partial<PlayerCharacter>) => void;
}) {
  const [pc, setPc] = useState<PlayerCharacter>(initialPc);
  const stablePc = useMemo(() => pc, [pc]);
  return (
    <ConfirmDialogProvider>
      <PlayerCharacterEditor
        pc={stablePc}
        documentId={documentId}
        embedded={embedded}
        readPdfPages={readPdfPages}
        importPdf={importPdf}
        onUpdate={(id, patch) => {
          onUpdateSpy(id, patch);
          setPc((prev) => ({ ...prev, ...patch }));
        }}
        onDelete={() => {}}
      />
    </ConfirmDialogProvider>
  );
}

describe('CharacterSheet5e & ReimportSheetDialog level-up flow', () => {
  it('flags a mismatched link in prep before applying and leaves the saved character untouched', async () => {
    const onUpdateSpy = vi.fn();
    const outcome = makeLevel5WizardOutcome();
    if (outcome.kind !== 'draft') throw new Error('Expected a level-up draft');
    outcome.draft.build.ddbCharacterId = '5678';
    const pc = sheetPc(sheetBuild({ ddbCharacterId: '1234' }));
    render(<StatefulEditorHost initialPc={pc} onUpdateSpy={onUpdateSpy} importPdf={async () => outcome} />);
    fireEvent.click(screen.getByRole('button', { name: /Update \/ Level Up Sheet/i }));
    fireEvent.change(await screen.findByLabelText('Upload updated character sheet PDF'), {
      target: { files: [new File(['%PDF'], 'example.pdf', { type: 'application/pdf' })] },
    });
    expect(await screen.findByText(/different D&D Beyond character/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Apply Sheet Update' }).disabled).toBe(true);
    expect(onUpdateSpy).not.toHaveBeenCalled();
  });

  it('offers a local JSON refresh in prep, with opt-in story and one atomic write', async () => {
    const onUpdateSpy = vi.fn();
    render(<StatefulEditorHost initialPc={sheetPc()} onUpdateSpy={onUpdateSpy} documentId="doc-import" />);
    fireEvent.click(screen.getByRole('button', { name: /Update \/ Level Up Sheet/i }));
    fireEvent.click(await screen.findByText('Add details from D&D Beyond'));
    fireEvent.click(screen.getByLabelText(/Fill empty story fields/));
    fireEvent.click(screen.getByText('Use a local JSON file or paste JSON'));
    const data = {
      id: 1234, name: 'Test Wizard', currentXp: 3100,
      classes: [{ definition: { name: 'Wizard' }, level: 3 }, { definition: { name: 'Warlock' }, level: 1 }],
      traits: { ideals: 'Always help others' },
    };
    const file = new File([JSON.stringify({ data })], 'synthetic.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('Choose D&D Beyond v5 JSON'), { target: { files: [file] } });
    const apply = await screen.findByRole('button', { name: 'Apply D&D Beyond changes' });
    expect(onUpdateSpy).not.toHaveBeenCalled();
    expect(screen.getByText(/Always help others/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /Ideals.*Always help others/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /XP.*3100/ }));
    fireEvent.click(apply);
    expect(inDocumentSpy).toHaveBeenCalledWith('doc-import', expect.any(Function));
    expect(onUpdateSpy).toHaveBeenCalledOnce();
    expect(onUpdateSpy.mock.calls[0][1]).toMatchObject({
      mechanicalBuild: { xp: 3100, hpMax: 22 }, storyProfile: { ideals: 'Always help others' },
    });
  });

  it('previews Level 4 -> 5 (+8 Max HP, new features/spells, preserved Quartermaster gear) and commits via campaignService.inDocument', async () => {
    const startBuild = sheetBuild({
      inventory: [
        ...sheetBuild().inventory,
        {
          id: 'inv-whisperglass-lantern',
          ref: 'house.whisperglass_lantern',
          edited: true,
          name: 'Whisperglass Lantern',
          quantity: 1,
          weight: '2 lb.',
          equipped: true,
          attuned: true,
          storyItem: true,
        },
      ],
    });
    const startPc: PlayerCharacter = {
      ...sheetPc(startBuild),
      id: 'pc-aurelia-1',
      characterSocial: {
        ...sheetPc().characterSocial,
        characterName: 'Aurelia',
        backstory: 'Guarded the sunken archive across four sessions.',
      },
      storyProfile: {
        ...createStoryProfile(),
        sharedWithDm: true,
        backstory: 'Session 4 oath to the Harbormaster.',
        ties: [
          {
            id: 'tie-1',
            label: 'Harbormaster Orin',
            relationship: 'Patron',
            note: 'Granted the lantern.',
            sharedWithDm: true,
            localEntityId: 'npc-orin',
          },
        ],
      },
    };

    const onUpdateSpy = vi.fn();
    const importPdf = vi.fn(async () => makeLevel5WizardOutcome());

    render(
      <StatefulEditorHost
        initialPc={startPc}
        documentId="doc-campaign-alpha"
        importPdf={importPdf}
        onUpdateSpy={onUpdateSpy}
      />,
    );

    // Exactly one "Update / Level Up Sheet" button on the sheet surface, secondary (never competing primary)
    const triggerButtons = screen.getAllByRole('button', { name: /Update \/ Level Up Sheet/i });
    expect(triggerButtons).toHaveLength(1);
    expect(triggerButtons[0].className).not.toContain('bg-gilded');

    fireEvent.click(triggerButtons[0]);

    const dialog = await screen.findByRole('dialog', { name: /Update \/ Level Up Sheet: Aurelia/i });
    // Single gilded primary action in the dialog ("Apply Sheet Update"), disabled until a PDF is parsed
    const applyButton = within(dialog).getByRole('button', { name: 'Apply Sheet Update' }) as HTMLButtonElement;
    expect(applyButton.disabled).toBe(true);
    const gildedButtons = Array.from(dialog.querySelectorAll('button')).filter((btn) =>
      btn.className.includes('bg-gilded'),
    );
    expect(gildedButtons).toHaveLength(1);

    // Upload updated D&D Beyond PDF
    const fileInput = within(dialog).getByLabelText('Upload updated character sheet PDF');
    const pdfFile = new File(['%PDF-1.7 synthetic'], 'aurelia-level5.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    // Inspect Level-Up & Diff Preview
    const preview = await within(dialog).findByTestId('reimport-diff-preview');
    expect(within(preview).getByTestId('reimport-level-summary').textContent).toBe('Level 4 -> 5');
    expect(within(preview).getByTestId('reimport-hp-delta').textContent).toContain('+8 Max HP');
    expect(within(preview).getByText('War Caster')).toBeTruthy();
    expect(within(preview).getByText('Fireball')).toBeTruthy();
    expect(within(preview).getByTestId('reimport-preserved-summary').textContent).toContain('Whisperglass Lantern');
    expect(within(preview).getByTestId('reimport-preserved-summary').textContent).toContain('Lighthouse Key');
    expect(within(preview).getByTestId('reimport-preserved-summary').textContent).toContain('Shield (prepared)');

    expect(applyButton.disabled).toBe(false);
    fireEvent.click(applyButton);

    // Committed synchronously via `campaignService.inDocument('doc-campaign-alpha', ...)`
    expect(inDocumentSpy).toHaveBeenCalledTimes(1);
    expect(inDocumentSpy).toHaveBeenCalledWith('doc-campaign-alpha', expect.any(Function));
    expect(onUpdateSpy).toHaveBeenCalledTimes(1);

    const [committedId, committedPatch] = onUpdateSpy.mock.calls[0];
    expect(committedId).toBe('pc-aurelia-1');
    expect(Object.keys(committedPatch)).toEqual(['mechanicalBuild']);
    const merged = readBuild(committedPatch.mechanicalBuild)!;
    expect(merged.hpMax).toBe(30);
    expect(merged.inventory.map((i) => i.name)).toContain('Whisperglass Lantern');
    expect(merged.spells.find((s) => s.name === 'Shield')?.state).toBe('prepared');
    expect(merged.spells.find((s) => s.name === 'Fireball')?.state).toBe('prepared');

    // Dialog closed & live CharacterSheet5e reflects Level 5 immediately
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Update \/ Level Up Sheet/i })).toBeNull();
    });
    expect(screen.getByTestId('sheet-vitals-strip').textContent).toContain('30 HP');
    expect(screen.getByTestId('sheet-subtitle').textContent).toContain('Wizard 4 (Evoker) / Warlock 1');

    // Verify Inventory tab still shows Quartermaster item & Spells tab shows Fireball
    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));
    expect(screen.getByText('Whisperglass Lantern')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Spells' }));
    expect(screen.getByText('Fireball')).toBeTruthy();
  });

  it('reads PDF page texts end-to-end via `readPdfPages` (`importPages`, zero AI) and supports embedded mode & empty-story fill', async () => {
    // Start with a Level 6 version of Corvina, re-importing the synthetic 7th-level caster PDF pages
    const level6Build = sheetBuild({
      classes: [
        { id: 'c-warlock', name: 'Warlock', subclass: 'Fiend Patron', level: 2 },
        { id: 'c-wizard', name: 'Wizard', subclass: 'Evoker', level: 4 },
      ],
      hpMax: 44,
      inventory: [
        {
          id: 'inv-quartermaster-ring',
          ref: 'house.ember_signet',
          edited: true,
          name: 'Ember Signet',
          quantity: 1,
          weight: '--',
          equipped: true,
          attuned: false,
          storyItem: false,
        },
      ],
    });
    const pc: PlayerCharacter = {
      ...sheetPc(level6Build),
      id: 'pc-corvina',
      characterSocial: {
        ...sheetPc().characterSocial,
        characterName: 'Corvina Ashdale',
        backstory: 'Kept campaign backstory.',
        ideals: '',
      },
    };

    const readPdfPages: ReadPdfPages = vi.fn(async () => ({
      pages: [...SYNTHETIC_CASTER_EXPECTED.pages],
      pageCount: SYNTHETIC_CASTER_EXPECTED.pages.length,
      sha256: SYNTHETIC_CASTER_EXPECTED.sha256,
    }));
    const onUpdateSpy = vi.fn();

    render(
      <StatefulEditorHost
        initialPc={pc}
        documentId="doc-embedded-1"
        embedded
        readPdfPages={readPdfPages}
        onUpdateSpy={onUpdateSpy}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Update \/ Level Up Sheet/i }));
    const dialog = await screen.findByRole('dialog');

    const fileInput = within(dialog).getByLabelText('Upload updated character sheet PDF');
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const pdfFile = new File([pdfBytes], 'corvina-lvl7.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    const preview = await within(dialog).findByTestId('reimport-diff-preview');
    expect(within(preview).getByTestId('reimport-level-summary').textContent).toBe('Level 6 -> 7');
    expect(within(preview).getByTestId('reimport-preserved-summary').textContent).toContain('Ember Signet');

    // Opt in to filling empty story fields
    const checkbox = within(dialog).getByRole('checkbox');
    fireEvent.click(checkbox);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply Sheet Update' }));

    expect(readPdfPages).toHaveBeenCalledTimes(1);
    expect(inDocumentSpy).toHaveBeenCalledWith('doc-embedded-1', expect.any(Function));
    const [, patch] = onUpdateSpy.mock.calls[0];
    expect(patch.characterSocial?.backstory).toBe('Kept campaign backstory.');
    expect(patch.characterSocial?.ideals).toBeTruthy();
    expect(patch.mechanicalBuild?.inventory.map((i) => i.name)).toContain('Ember Signet');
  });

  it('shows an error alert and commits nothing when a non-D&D-Beyond file is selected', async () => {
    const onUpdateSpy = vi.fn();
    render(
      <StatefulEditorHost
        initialPc={sheetPc()}
        importPdf={async () => ({ kind: 'not-ddb' })}
        onUpdateSpy={onUpdateSpy}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Update \/ Level Up Sheet/i }));
    const dialog = await screen.findByRole('dialog');
    const fileInput = within(dialog).getByLabelText('Upload updated character sheet PDF');
    fireEvent.change(fileInput, {
      target: { files: [new File(['not a sheet'], 'notes.pdf', { type: 'application/pdf' })] },
    });

    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toMatch(/D&D Beyond 5\.5e character sheet PDF/i);
    expect((within(dialog).getByRole('button', { name: 'Apply Sheet Update' }) as HTMLButtonElement).disabled).toBe(true);
    expect(onUpdateSpy).not.toHaveBeenCalled();
  });
});
