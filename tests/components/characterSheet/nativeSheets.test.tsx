// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NativeSheetEditor } from '@/components/editors/nativeSheet/NativeSheetEditor';
import { initialNativeSheet, type NativeSheet } from '@/utils/nativeSheet';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Draft({ original }: { original: NativeSheet }) {
  const [sheet, setSheet] = useState(original);
  return <NativeSheetEditor name="Rae" sheet={sheet} onChange={setSheet} />;
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const change = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
const value = (name: string) => (screen.getByLabelText(name) as HTMLInputElement).value;

describe('using a character sheet', () => {
  it('swaps Kids dice without losing the former holder and spends one token on a check', () => {
    const kid = initialNativeSheet('kids-on-bikes');
    render(<Draft original={kid} />);
    change('Age group', 'Adult');
    change('Brains', '4');
    expect(value('Brawn')).toBe('20');
    change('Check type', 'Planned action');
    click('Roll Brains');
    expect(screen.getByRole('status').textContent).toContain('Total 3');
    click('Spend 1 adversity token');
    expect(screen.getByRole('status').textContent).toContain('Total 4');
    expect(value('Adversity tokens')).toBe('2');
    expect(kid.tracks.adversity).toBe(3);
  });

  it('edits action dots, uses first-dot resistance and keeps stress changes explicit', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.4);
    render(<Draft original={initialNativeSheet('blades-in-the-dark')} />);
    change('Skirmish', '2');
    change('Position', 'Desperate');
    click('Roll Skirmish');
    expect(screen.getByRole('status').textContent).toContain('Desperate');
    click('Resist with Prowess');
    expect(screen.getByRole('status').textContent).toContain('1d6');
    expect(screen.getByRole('status').textContent).toContain('Take 3 stress');
    expect(value('Stress')).toBe('0');
    click('Increase Stress');
    expect(value('Stress')).toBe('1');
  });

  it('keeps all bonus faces when an unusually long explosion pauses and resumes', () => {
    const die = vi.spyOn(Math, 'random').mockReturnValue(0);
    render(<Draft original={initialNativeSheet('kids-on-bikes')} />);
    for (let i = 0; i < 11; i++) die.mockReturnValueOnce(0.99);
    click('Roll Brawn');
    expect(screen.getByRole('status').textContent).toContain('Total 44');
    click('Continue rolling d4');
    expect(screen.getByRole('status').textContent).toContain('Total 45');
    expect(screen.queryByRole('button', { name: 'Continue rolling d4' })).toBeNull();
  });

  it('applies a recovery to wounds without exceeding maximum stamina', () => {
    const hero = initialNativeSheet('draw-steel');
    hero.tracks.stamina = 16;
    render(<Draft original={hero} />);
    click('Spend a recovery');
    expect(value('Stamina')).toBe('18');
    expect(value('Recoveries')).toBe('7');
    expect((screen.getByRole('button', { name: 'Spend a recovery' }) as HTMLButtonElement).disabled).toBe(true);
    change('Skills', 'Sneak');
    change('Abilities', 'Step\nStride');
    expect(value('Skills')).toBe('Sneak');
    expect(value('Abilities')).toBe('Step\nStride');
  });

  it('lets the reader roll without editing a read-only copy', () => {
    const onChange = vi.fn();
    render(<NativeSheetEditor readOnly name="Harper" sheet={initialNativeSheet('draw-steel')} onChange={onChange} />);
    click('Roll Reason');
    expect(screen.getByRole('status').textContent).toContain('Tier');
    expect((screen.getByLabelText('Stamina') as HTMLInputElement).disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });
});
