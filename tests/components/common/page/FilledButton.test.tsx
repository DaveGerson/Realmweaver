// @vitest-environment jsdom
/**
 * The page's one filled button (components/common/page/FilledButton.tsx): ink, with the
 * page's own colour for its words, so it is right on every mood. A real button, named by
 * its words.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FilledButton } from '@/components/common/page';

afterEach(cleanup);

describe('FilledButton', () => {
  it('is a button named by its words, and never submits a form by accident', () => {
    const onClick = vi.fn();
    render(<FilledButton onClick={onClick}>Send</FilledButton>);
    const button = screen.getByRole('button', { name: 'Send' });
    expect(button.getAttribute('type')).toBe('button');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is ink with the page\'s colour for its words, and no gold, glass or icon', () => {
    render(<FilledButton>Roll for me</FilledButton>);
    const button = screen.getByRole('button', { name: 'Roll for me' });
    expect(button.className).toContain('bg-rw-ink');
    expect(button.className).toContain('text-rw-paper');
    expect(button.className).not.toMatch(/gilded|amber|slate|shadow/);
    expect(button.querySelector('svg')).toBeNull();
  });

  it('when disabled it cannot be pressed and goes quiet', () => {
    const onClick = vi.fn();
    render(
      <FilledButton disabled onClick={onClick}>
        Send
      </FilledButton>
    );
    const button = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('when disabled it is an outline on the page with soft words: hollow, not faded, and readable in every set', () => {
    render(<FilledButton disabled>Send</FilledButton>);
    const names = screen.getByRole('button', { name: 'Send' }).className.split(/\s+/);
    expect(names).toEqual(
      expect.arrayContaining([
        'disabled:bg-transparent',
        'disabled:border',
        'disabled:border-rw-soft',
        'disabled:text-rw-soft',
        'disabled:cursor-not-allowed',
        'forced-colors:disabled:text-[GrayText]',
        'forced-colors:disabled:border-[GrayText]',
      ])
    );
    expect(names.join(' ')).not.toMatch(/disabled:(bg-rw-rule|opacity-(?!100\b))/);
    expect(names).toContain('not-disabled:not-aria-disabled:hover:opacity-92');
    expect(names).not.toContain('hover:opacity-92');
    // Enabled, in a forced palette, an edge keeps it a button.
    expect(names).toContain('forced-colors:border');
  });

  it('with aria-disabled stays in the tab order, looks disabled, and cannot be pressed', () => {
    const outer = vi.fn();
    const own = vi.fn();
    render(
      <div onClick={outer}>
        <FilledButton aria-disabled="true" onClick={own}>
          Send
        </FilledButton>
      </div>
    );
    const button = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(own).not.toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
    expect(button.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['aria-disabled:bg-transparent', 'aria-disabled:border-rw-soft', 'aria-disabled:text-rw-soft'])
    );
  });

  it('keeps its "not now" look whatever a caller adds: a fade from a caller is overruled', () => {
    render(
      <FilledButton aria-disabled="true" className="aria-disabled:opacity-50 disabled:opacity-40 mt-2">
        Send
      </FilledButton>
    );
    const names = screen.getByRole('button', { name: 'Send' }).className.split(/\s+/);
    expect(names).toEqual(expect.arrayContaining(['mt-2', 'aria-disabled:opacity-100', 'disabled:opacity-100', 'aria-disabled:text-rw-soft']));
    expect(names).not.toContain('aria-disabled:opacity-50');
    expect(names).not.toContain('disabled:opacity-40');
  });

  it('is at least 44px tall at every size, hands on a ref and can submit when asked to', () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(
      <>
        <FilledButton size="sm">Small</FilledButton>
        <FilledButton>Medium</FilledButton>
        <FilledButton size="lg" ref={ref} type="submit">
          Large
        </FilledButton>
      </>
    );
    expect(screen.getByRole('button', { name: 'Small' }).className).toContain('h-11');
    expect(screen.getByRole('button', { name: 'Medium' }).className).toContain('h-[2.875rem]');
    expect(screen.getByRole('button', { name: 'Large' }).className).toContain('h-[3.125rem]');
    expect(ref.current?.getAttribute('type')).toBe('submit');
  });
});
