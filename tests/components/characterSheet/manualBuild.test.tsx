// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PlayerCharacterEditor } from '@/components/editors/PlayerCharacterEditor';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { manualBuild } from '@/utils/build5e/manualBuild';
import { readBuild } from '@/utils/build5e/readBuild';
import { createDefaultPlayerCharacter } from '@/utils/entityUtils';
import type { PlayerCharacter } from '@/types/index';

afterEach(cleanup);

function knownCharacter(): PlayerCharacter {
  const pc = { ...createDefaultPlayerCharacter(), id: 'manual-hero' };
  pc.characterSocial.characterName = 'Mira Venn';
  pc.characterSocial.species = 'Human';
  pc.characterStatistics.classes = { charClass: 'Fighter', level: 3, subclass: 'Champion' };
  pc.characterStatistics.attributes.strength = 17;
  pc.characterStatistics.actions = ['A saved ability description'];
  return pc;
}

describe('full manual sheets', () => {
  it('preserves supplied facts without fabricating missing combat numbers or class rules', () => {
    const pc = knownCharacter();
    const before = structuredClone(pc);
    const build = manualBuild(pc);
    expect(readBuild(build)).toEqual(build);
    expect(build.classes[0]).toMatchObject({ name: 'Fighter', level: 3, subclass: 'Champion' });
    expect(build.abilities.str).toBe(17);
    expect(build.features[0].text).toBe('A saved ability description');
    expect(build.hpMax).toBe(0);
    expect(build.ac).toBe(0);
    expect(build.attacks).toEqual([]);
    expect(build.issues[0].detail).toContain('Class rules are not generated automatically');
    expect(pc).toEqual(before);
  });

  it('upgrades a simple character and exposes the existing complete editor', async () => {
    const update = vi.fn();
    function Harness() {
      const [pc, setPc] = useState(knownCharacter);
      return <ConfirmDialogProvider><PlayerCharacterEditor embedded pc={pc} onDelete={() => {}}
        onUpdate={(id, patch) => { update(id, patch); setPc(current => ({ ...current, ...patch })); }} /></ConfirmDialogProvider>;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade to full sheet' }));
    expect(update).toHaveBeenCalledWith('manual-hero', expect.objectContaining({ mechanicalBuild: expect.any(Object) }));
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Spells' })).toBeTruthy());
    expect(screen.getByRole('tab', { name: 'Inventory' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Decisions/ })).toBeTruthy();
  });
});
