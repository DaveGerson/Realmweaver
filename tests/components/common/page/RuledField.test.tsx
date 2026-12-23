// @vitest-environment jsdom
/**
 * The ruled text field (components/common/page/RuledField.tsx): an italic label over one
 * line to write on. The label names the field; when a screen needs another accessible name
 * (the table's "Your message to the DM", which its browser tests find), the visible label
 * becomes the field's description, so it is still read.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RuledField, ruledInputClasses } from '@/components/common/page';

afterEach(cleanup);

describe('RuledField', () => {
  it('is a text box named by its label', () => {
    render(<RuledField label="Find a name" />);
    const field = screen.getByRole('textbox', { name: 'Find a name' });
    expect(field.getAttribute('type')).toBe('text');
    expect(field.hasAttribute('aria-describedby')).toBe(false);
  });

  it('takes what is typed', () => {
    const onChange = vi.fn();
    render(<RuledField label="Find a name" value="" onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ilsa' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('keeps another accessible name when given one, and reads the label as its description', () => {
    render(<RuledField size="lg" label="One attack left. What do you do?" aria-label="Your message to the DM" />);
    const field = screen.getByRole('textbox', { name: 'Your message to the DM' });
    const label = screen.getByText('One attack left. What do you do?');
    expect(field.getAttribute('aria-describedby')).toBe(label.id);
  });

  it('keeps a description of its own beside the label', () => {
    render(
      <>
        <RuledField label="Or say something first." aria-label="Your message to the DM" aria-describedby="why" />
        <p id="why">Answer the roll first.</p>
      </>
    );
    const described = screen.getByRole('textbox').getAttribute('aria-describedby') ?? '';
    expect(described.split(' ')).toContain('why');
    expect(described.split(' ')).toHaveLength(2);
  });

  it('gives two fields on one page labels of their own', () => {
    render(
      <>
        <RuledField label="Find a name" />
        <RuledField label="A title for this game, if you want one" placeholder="A Thief in the Hives" />
      </>
    );
    expect(screen.getByRole('textbox', { name: 'Find a name' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'A title for this game, if you want one' })).toBeTruthy();
  });

  it('is a line, not a box: no fill, no frame but the ink rule under it', () => {
    render(<RuledField label="Find a name" />);
    const classes = screen.getByRole('textbox').className;
    for (const part of ['bg-transparent', 'border-0', 'border-b-[1.5px]', 'border-rw-ink', 'rounded-none']) {
      expect(classes).toContain(part);
    }
    expect(ruledInputClasses).toContain('border-rw-ink');
  });
});
