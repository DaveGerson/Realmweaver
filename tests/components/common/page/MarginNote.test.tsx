// @vitest-environment jsdom
/**
 * The margin note (components/common/page/MarginNote.tsx): a fact beside the line it
 * belongs to. It is a note named by its title, not a landmark: a page has many.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MarginNote } from '@/components/common/page';

afterEach(cleanup);

describe('MarginNote', () => {
  it('is a note named by its title, holding the fact', () => {
    render(<MarginNote title="a pilot's coat">Lamp Wardens' grey. Bram Holt wears the same.</MarginNote>);
    const note = screen.getByRole('note', { name: "a pilot's coat" });
    expect(note.textContent).toContain("Lamp Wardens' grey. Bram Holt wears the same.");
  });

  it('is not a landmark, so many notes do not crowd the page\'s outline', () => {
    render(<MarginNote title="Bram Holt">The lamp-keeper.</MarginNote>);
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('can be pointed at from the text, and works with no title', () => {
    render(
      <>
        <a href="#coat">a pilot's coat</a>
        <MarginNote id="coat">Lamp Wardens' grey.</MarginNote>
      </>
    );
    const note = screen.getByRole('note');
    expect(note.id).toBe('coat');
    expect(note.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('is the mark for whose line this is: words at the start of the line, hung in the left margin', () => {
    render(
      <p>
        <MarginNote side="left" title="you" />I swing my longsword at the zombie.
      </p>
    );
    // Part of the line itself, so it sits on the line's baseline and is read before it.
    const line = screen.getByRole('paragraph');
    expect(line.textContent).toBe('you: I swing my longsword at the zombie.');
    expect(screen.queryByRole('note')).toBeNull();
    const mark = screen.getByText('you').parentElement as HTMLElement;
    expect(mark.className).toContain('rw-accent');
    // A box of no width, written right to left: the words run out into the margin and the text does not move.
    const anchor = mark.parentElement as HTMLElement;
    expect(anchor.getAttribute('dir')).toBe('rtl');
    expect(anchor.className).toContain('w-0');
    expect(mark.getAttribute('dir')).toBe('ltr');
  });

  it('keeps the mark to 96px: a longer name is cut short there and given whole on hover', () => {
    render(
      <p>
        <MarginNote side="left" title="Brannoch the Unbowed" />I hold the door.
      </p>
    );
    const words = screen.getByText('Brannoch the Unbowed');
    const mark = words.parentElement as HTMLElement;
    expect(mark.className).toContain('max-w-24');
    expect(words.className).toContain('truncate');
    expect(mark.getAttribute('title')).toBe('Brannoch the Unbowed');
    // Still read whole, before the line.
    expect(screen.getByRole('paragraph').textContent).toBe('Brannoch the Unbowed: I hold the door.');
  });

  it('on a page with no margin the same mark leads the line', () => {
    render(
      <p>
        <MarginNote side="inline" title="Brann" />I hold the door.
      </p>
    );
    expect(screen.getByRole('paragraph').textContent).toBe('Brann: I hold the door.');
    const mark = screen.getByText('Brann');
    expect(mark.className).toContain('rw-accent');
    expect(mark.parentElement?.tagName).toBe('P');
    expect(mark.className).not.toContain('max-w-24');
  });

  it('holds a roll, named for a screen reader when it has no title', () => {
    render(
      <MarginNote label="Your rolls">
        <span>21 to hit</span>
      </MarginNote>
    );
    expect(screen.getByRole('note', { name: 'Your rolls' }).textContent).toBe('21 to hit');
  });

  it('sets the title in the rubric and the note in the soft margin style', () => {
    render(<MarginNote title="Bram Holt">The lamp-keeper.</MarginNote>);
    expect(screen.getByRole('note').className).toContain('rw-note');
    expect(screen.getByText('Bram Holt').className).toContain('rw-accent');
  });
});
