// @vitest-environment jsdom
/**
 * The page's plain text button (components/common/page/TextButton.tsx): words with no box.
 * A real button, named by its words (or by `aria-label`, where a browser test finds it by
 * another name), 44px tall on a page and 40px for a finger when it sits in a sentence.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TextButton } from '@/components/common/page';

afterEach(cleanup);

describe('TextButton', () => {
  it('is a button named by its words', () => {
    const onClick = vi.fn();
    render(<TextButton onClick={onClick}>Aside to the DM</TextButton>);
    const button = screen.getByRole('button', { name: 'Aside to the DM' });
    expect(button.getAttribute('type')).toBe('button');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('keeps an accessible name of its own when the visible words are shorter', () => {
    render(<TextButton aria-label="Take back your last turn">Take back</TextButton>);
    expect(screen.getByRole('button', { name: 'Take back your last turn' }).textContent).toBe('Take back');
  });

  it('has no box: no fill, no border, no icon', () => {
    render(<TextButton>Roll dice</TextButton>);
    const button = screen.getByRole('button', { name: 'Roll dice' });
    expect(button.className).not.toMatch(/\bbg-|\bborder\b|rounded|shadow/);
    expect(button.querySelector('svg')).toBeNull();
  });

  it('comes in the page\'s three inks', () => {
    render(
      <>
        <TextButton>Soft</TextButton>
        <TextButton tone="ink" underline>
          Ink
        </TextButton>
        <TextButton tone="rubric" underline>
          Rubric
        </TextButton>
      </>
    );
    expect(screen.getByRole('button', { name: 'Soft' }).className).toContain('text-rw-soft');
    expect(screen.getByRole('button', { name: 'Soft' }).className).not.toMatch(/(^| )underline( |$)/);
    expect(screen.getByRole('button', { name: 'Ink' }).className).toContain('text-rw-ink');
    expect(screen.getByRole('button', { name: 'Ink' }).className).toMatch(/(^| )underline( |$)/);
    expect(screen.getByRole('button', { name: 'Rubric' }).className).toContain('rw-accent');
  });

  it('is 44px tall on a page, and in a sentence still 40px for a finger', () => {
    render(
      <>
        <TextButton>On a page</TextButton>
        <TextButton size="inline">In a sentence</TextButton>
      </>
    );
    expect(screen.getByRole('button', { name: 'On a page' }).className).toContain('h-11');
    const inline = screen.getByRole('button', { name: 'In a sentence' });
    expect(inline.className).toContain('h-7');
    expect(inline.className).toContain('pointer-coarse:min-h-10');
  });

  it("keeps a caller's own minimum height for a finger: the finger's 40px never undercuts it", () => {
    render(
      <>
        <TextButton size="inline" className="h-auto min-h-[44px] px-3">
          Open
        </TextButton>
        <TextButton size="inline" className="@min-[40rem]:min-h-[3.125rem]">
          Wider
        </TextButton>
      </>
    );
    const own = screen.getByRole('button', { name: 'Open' }).className.split(/\s+/);
    expect(own).toContain('min-h-[44px]');
    expect(own.filter((name) => name.startsWith('pointer-coarse:min-h-'))).toEqual([]);
    // A minimum under a variant is not the caller's own for every pointer: the finger keeps 40px.
    expect(screen.getByRole('button', { name: 'Wider' }).className).toContain('pointer-coarse:min-h-10');
  });

  it('when disabled it cannot be pressed', () => {
    const onClick = vi.fn();
    render(
      <TextButton disabled onClick={onClick}>
        Take back the last turn
      </TextButton>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Take back the last turn' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('when disabled it stays soft ink, never faded, and says so by more than colour', () => {
    render(
      <TextButton disabled tone="rubric" underline>
        Not now
      </TextButton>
    );
    const names = screen.getByRole('button', { name: 'Not now' }).className.split(/\s+/);
    expect(names).toEqual(
      expect.arrayContaining([
        'disabled:text-rw-soft',
        'disabled:italic',
        'disabled:no-underline',
        'disabled:cursor-not-allowed',
        'forced-colors:disabled:text-[GrayText]',
      ])
    );
    expect(names.join(' ')).not.toMatch(/opacity-(?!100\b)/);
    expect(names).toContain('not-disabled:not-aria-disabled:hover:underline');
    expect(names).not.toContain('hover:underline');
  });

  it('with aria-disabled stays in the tab order, looks disabled and cannot be pressed', () => {
    const onClick = vi.fn();
    render(
      <TextButton aria-disabled="true" onClick={onClick}>
        Take back
      </TextButton>
    );
    const button = screen.getByRole('button', { name: 'Take back' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button.className.split(/\s+/)).toEqual(expect.arrayContaining(['aria-disabled:italic', 'aria-disabled:text-rw-soft']));
  });

  it('has a small size for an entry\'s own actions, still 40px for a finger', () => {
    render(<TextButton size="xs">Read aloud</TextButton>);
    const names = screen.getByRole('button', { name: 'Read aloud' }).className.split(/\s+/);
    expect(names).toEqual(expect.arrayContaining(['h-6', 'text-[0.84375rem]', 'pointer-coarse:min-h-10']));
  });

  it('with aria-disabled, a press stops where it is: nothing round it hears it', () => {
    const outer = vi.fn();
    const own = vi.fn();
    render(
      <div onClick={outer}>
        <TextButton aria-disabled="true" onClick={own}>
          Not now
        </TextButton>
      </div>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(own).not.toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
  });

  it('keeps its "not now" look whatever a caller adds: a fade from a caller is overruled', () => {
    render(
      <TextButton aria-disabled="true" className="aria-disabled:opacity-60 disabled:opacity-50 mt-2">
        Not now
      </TextButton>
    );
    const names = screen.getByRole('button', { name: 'Not now' }).className.split(/\s+/);
    expect(names).toEqual(expect.arrayContaining(['mt-2', 'aria-disabled:opacity-100', 'disabled:opacity-100', 'aria-disabled:text-rw-soft']));
    expect(names).not.toContain('aria-disabled:opacity-60');
    expect(names).not.toContain('disabled:opacity-50');
  });
});
