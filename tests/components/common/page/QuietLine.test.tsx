// @vitest-environment jsdom
/**
 * The quiet line (components/common/page/QuietLine.tsx): what a command leaves in the
 * story, with its way back as one text button inside the same paragraph.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QuietLine, TextButton } from '@/components/common/page';

afterEach(cleanup);

describe('QuietLine', () => {
  it('is one paragraph: the words, then the action as a button', () => {
    const undo = vi.fn();
    render(
      <QuietLine
        action={
          <TextButton size="inline" underline onClick={undo}>
            Undo
          </TextButton>
        }
      >
        Replies set to long.
      </QuietLine>
    );
    const line = screen.getByRole('paragraph');
    expect(line.textContent).toBe('Replies set to long.Undo');
    fireEvent.click(within(line).getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('is in the page\'s quiet voice, and its button is upright', () => {
    render(
      <QuietLine action={<TextButton size="inline">Put it back</TextButton>}>Taken back: “I kick the barrel over.”</QuietLine>
    );
    expect(screen.getByRole('paragraph').className).toContain('rw-quiet');
    expect(screen.getByRole('button', { name: 'Put it back' }).className).toContain('not-italic');
  });

  it('works with no action', () => {
    render(<QuietLine>The DM is writing.</QuietLine>);
    expect(screen.getByRole('paragraph').textContent).toBe('The DM is writing.');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
