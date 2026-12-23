// @vitest-environment jsdom
/**
 * The large numeral (components/common/page/Numeral.tsx): a number set large with plain
 * words saying what it is. It reads, in order, as the number, what it is and how it was
 * made; a roll keeps what was rolled and what was added beside its total.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Numeral } from '@/components/common/page';

afterEach(cleanup);

describe('Numeral', () => {
  it('reads as the number, then what it is', () => {
    const { container } = render(<Numeral value={46} caption="of 54 hit points" />);
    expect(container.textContent).toBe('46of 54 hit points');
    expect(screen.getByText('46').className).toContain('rw-numeral');
    expect(screen.getByText('of 54 hit points').className).toContain('rw-note');
  });

  it('beside a line, keeps a roll honest: the total, what it was for, what was rolled and added', () => {
    const { container } = render(<Numeral layout="beside" value={21} caption="to hit" detail="15 rolled, plus 6" />);
    expect(container.textContent).toBe('21to hit15 rolled, plus 6');
    expect(screen.getByText('21').className).toContain('rw-numeral-sm');
    expect(screen.getByText('15 rolled, plus 6').className).toContain('text-rw-soft');
  });

  it('draws the die a roll came from beside its total', () => {
    render(<Numeral layout="beside" rolled={15} value={21} caption="to hit" detail="plus 6" />);
    const die = screen.getByRole('img', { name: 'A d20 that rolled 15' });
    expect(die.nextElementSibling?.textContent).toBe('21');
  });

  it('draws the die it is told: a d8 for the damage', () => {
    render(<Numeral layout="beside" rolled={5} sides={8} value={8} caption="slashing" detail="plus 3" />);
    expect(screen.getByRole('img', { name: 'A d8 that rolled 5' })).toBeTruthy();
  });

  it('on a page with no margin a roll is one small sentence, die first', () => {
    const { container } = render(<Numeral layout="sentence" rolled={15} value={21} caption="to hit" detail="plus 6" />);
    expect(container.textContent).toBe('1521 to hit, plus 6.');
    expect(screen.getByRole('img', { name: 'A d20 that rolled 15' })).toBeTruthy();
    expect(screen.getByText('21 to hit').className).toContain('text-rw-ink');
  });

  it('keeps a place under a roll for one sentence of what it did, empty until something fills it', () => {
    const { container, rerender } = render(<Numeral layout="beside" rolled={15} value={21} caption="to hit" />);
    expect(container.querySelector('p')).toBeNull();
    rerender(<Numeral layout="beside" rolled={15} value={21} caption="to hit" action="The blade bites deep." />);
    expect(container.querySelector('p')?.textContent).toBe('The blade bites deep.');
  });

  it('is ink whatever it sits in, so a roll inside a soft margin note stays readable', () => {
    render(<Numeral layout="beside" value={8} caption="slashing" />);
    expect(screen.getByText('8').className).toContain('text-rw-ink');
    expect(screen.getByText('slashing').className).toContain('text-rw-ink');
  });

  it('shows the engine\'s own value unchanged, whatever it is', () => {
    render(
      <>
        <Numeral value="1" caption="hit point" />
        <Numeral value={0} caption="spell slots" />
      </>
    );
    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByText('0')).toBeTruthy();
  });

  it('adds no image or group role: it is plain text', () => {
    render(<Numeral value={19} caption="armour class" />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('group')).toBeNull();
  });
});
