// @vitest-environment jsdom
/**
 * Plan S8: a PC with a 5.5e build is described by it wherever the app lists characters: the
 * Player Characters dashboard card and the Cmd/Ctrl+K palette row. A PC without one reads
 * exactly as before (class, subclass and level from `characterStatistics`).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CommandPalette } from '../../../components/common/CommandPalette';
import { PlayerCharacterDashboard } from '../../../components/dashboards/PlayerCharacterDashboard';
import { CombatTracker } from '../../../components/tools/CombatTracker';
import { ConfirmDialogProvider } from '../../../hooks/useConfirmDialog';
import type { Encounter, PlayerCharacter } from '../../../types/index';
import { sheetBuild, sheetPc } from '../../fixtures/build5e/sheetBuild';
import { TEST_TIMEOUT } from '../../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });

afterEach(cleanup);

const legacyPc: PlayerCharacter = {
  id: 'pc-legacy',
  playerName: 'Dana',
  characterSocial: {
    characterName: 'Kaelen', background: 'Soldier', species: 'Dwarf',
    personality: '', appearance: '', backstory: '', ideals: '', bonds: '', flaws: '',
  },
  characterStatistics: {
    classes: { charClass: 'Fighter', subclass: 'Champion', level: 3 },
    attributes: { strength: 16, dexterity: 12, constitution: 14, intelligence: 10, wisdom: 11, charisma: 8 },
    skills: {} as PlayerCharacter['characterStatistics']['skills'],
    actions: [], specialActions: [],
  },
};

function renderDashboard(pcs: PlayerCharacter[]) {
  return render(
    <PlayerCharacterDashboard
      playerCharacters={pcs}
      onImport={async () => {}}
      onSelectPlayerCharacter={() => {}}
      isMockMode
    />,
  );
}

describe('PlayerCharacterDashboard card', () => {
  it('keeps the legacy card: species chip, "Champion Fighter 3" and the background', () => {
    renderDashboard([legacyPc]);
    expect(screen.getByText('Dwarf')).toBeTruthy();
    expect(screen.getByText('Champion Fighter 3')).toBeTruthy();
    expect(screen.getByText('Soldier')).toBeTruthy();
  });

  it('describes a build PC from its build: species, class line and background', () => {
    renderDashboard([sheetPc()]);
    expect(screen.getByText('Test Wizard')).toBeTruthy();
    expect(screen.getByText('Human')).toBeTruthy();
    expect(screen.getByText('Wizard 3 (Evoker) / Warlock 1')).toBeTruthy();
    expect(screen.getByText('Sage')).toBeTruthy();
  });

  it('finds a build PC by its class or species in the search box', () => {
    renderDashboard([legacyPc, sheetPc()]);
    const box = screen.getByLabelText('Search characters');
    fireEvent.change(box, { target: { value: 'warlock' } });
    expect(screen.queryByText('Test Wizard')).toBeTruthy();
    expect(screen.queryByText('Kaelen')).toBeNull();
    fireEvent.change(box, { target: { value: 'human' } });
    expect(screen.queryByText('Test Wizard')).toBeTruthy();
    expect(screen.queryByText('Kaelen')).toBeNull();
  });

  it('marks a build PC as complete from its build (green dot), not from its blank legacy fields', () => {
    renderDashboard([sheetPc()]);
    const card = screen.getByText('Test Wizard').closest('button')!;
    expect(card.querySelector('[title="100% complete"]')).toBeTruthy();
    // A build with no species, class or background is only 40% complete (name and player).
    cleanup();
    const bare = sheetBuild({ classes: [], species: null, background: null });
    renderDashboard([sheetPc(bare)]);
    const bareCard = screen.getByText('Test Wizard').closest('button')!;
    expect(bareCard.querySelector('[title="40% complete"]')).toBeTruthy();
  });
});

describe('Command palette PC row', () => {
  beforeEach(() => {
    (Element.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = vi.fn();
  });

  function renderPalette(playerCharacters: PlayerCharacter[]) {
    const none = vi.fn();
    render(
      <CommandPalette
        isOpen
        onClose={none}
        npcs={[]} locations={[]} factions={[]} items={[]} adventures={[]} articles={[]}
        sessionLogs={[]} plots={[]} notes={[]}
        playerCharacters={playerCharacters}
        recentItems={[]}
        onSelectNpc={none} onSelectLocation={none} onSelectFaction={none} onSelectItem={none}
        onSelectAdventure={none} onSelectArticle={none} onSelectSessionLog={none} onSelectPlot={none}
        onSelectPlayerCharacter={none} onSelectScene={none} onSelectNote={none}
        onNavigateTo={none} onOpenCoach={none}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText(/Search this campaign/i), { target: { value: 'Test Wizard' } });
  }

  it('shows a build PC\'s class line', () => {
    renderPalette([sheetPc()]);
    expect(screen.getByRole('option', { name: /Wizard 3 \(Evoker\) \/ Warlock 1/ })).toBeTruthy();
  });

  it('shows a legacy PC as it did: "Fighter (Champion) Lvl 3"', () => {
    renderPalette([{ ...legacyPc, characterSocial: { ...legacyPc.characterSocial, characterName: 'Test Wizard' } }]);
    expect(screen.getByRole('option', { name: /Fighter \(Champion\) Lvl 3/ })).toBeTruthy();
  });
});

describe('Combat tracker roster', () => {
  function addFromRoster(pc: PlayerCharacter) {
    const updates: Encounter[] = [];
    render(
      <ConfirmDialogProvider>
        <CombatTracker
          encounter={{ id: 'enc', round: 1, turnIndex: 0, combatants: [] }}
          onUpdate={(next) => updates.push(next)}
          campaignNpcs={[]}
          campaignPcs={[pc]}
        />
      </ConfirmDialogProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Add Combatant/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Roster' }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(pc.characterSocial.characterName) }));
    return updates[updates.length - 1].combatants[0];
  }

  it('brings a build PC in with its own hit points and its total level', () => {
    const added = addFromRoster(sheetPc());
    expect(added.hp).toBe(22);
    expect(added.maxHp).toBe(22);
    expect(added.level).toBe(4);
  });

  it('brings a legacy PC in as before: the estimate and the one legacy level', () => {
    const added = addFromRoster(legacyPc);
    // 10 + CON mod (+2) * level 3
    expect(added.hp).toBe(16);
    expect(added.level).toBe(3);
  });
});
