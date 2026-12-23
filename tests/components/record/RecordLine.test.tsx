// @vitest-environment jsdom
/**
 * RecordLine: one line of a record's page (`components/editors/record/RecordLine.tsx`; the
 * owner's picks UI-11 and UI-12). It reads as text until it is opened:
 *   - one click only frames it and says "Double-click to change";
 *   - a double click, or Enter or F2 on the line's own "Change" button, opens its field;
 *   - on a touch screen the framed line's words are a "Change" button;
 *   - a line with no words is its prompt, and opens on ONE click;
 *   - Escape and Ctrl+Enter both close it and KEEP what was typed, and give focus back (Escape
 *     used to throw the typing away);
 *   - a line that changed offers "Put it back" beside it, which restores what it held before;
 *   - focus leaving the line closes it, and every blur of a box is told to the page to save.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RecordLine } from '../../../components/editors/record/RecordLine';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderLine(props: Partial<React.ComponentProps<typeof RecordLine>> = {}) {
  const calls = { putBack: vi.fn<() => (() => void) | undefined>(() => undefined), onOpenChange: vi.fn<(open: boolean) => void>(), onFieldBlur: vi.fn<() => void>() };
  render(
    <div>
      <RecordLine
        label="How they sound"
        prompt="How do they sound?"
        {...calls}
        field={(line) => <input aria-label="How they sound" defaultValue="Low and even." onKeyDown={(event) => event.key === 'Enter' && !event.ctrlKey && line.close()} />}
        {...props}
      >
        <p>
          How they sound. Low and even. <a href="#vesk">Vesk</a>
        </p>
      </RecordLine>
      <button type="button">Elsewhere</button>
    </div>,
  );
  return calls;
}

const words = () => screen.getByText(/Low and even\./);
const change = () => screen.getByRole('button', { name: 'Change: How they sound' });
const field = () => screen.queryByRole('textbox', { name: 'How they sound' });

describe('RecordLine: a line that reads as text', () => {
  it('shows its words, no field, and one button to change it by', () => {
    renderLine();
    expect(words()).toBeTruthy();
    expect(field()).toBeNull();
    // In the page all the time (the keyboard's and a screen reader's way in), with no words of its own until it shows.
    expect(change().textContent).toBe('');
  });

  it('one click only frames the line and says how to change it', () => {
    const calls = renderLine();
    fireEvent.click(words(), { detail: 1 });
    expect(screen.getByText('Double-click to change')).toBeTruthy();
    expect(field()).toBeNull();
    expect(calls.onOpenChange).not.toHaveBeenCalled();
    // A press anywhere else takes the frame away.
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByText('Double-click to change')).toBeNull();
  });

  it('a click on a name inside the line is the name\'s own: no frame', () => {
    renderLine();
    fireEvent.click(screen.getByRole('link', { name: 'Vesk' }), { detail: 1 });
    expect(screen.queryByText('Double-click to change')).toBeNull();
  });

  it('a double click turns the line into its field, with the reader in it', () => {
    const calls = renderLine();
    fireEvent.doubleClick(words());
    expect(field()).toBe(document.activeElement);
    expect(calls.onOpenChange).toHaveBeenCalledWith(true);
    expect(screen.queryByText(/Low and even\./)).toBeNull();
  });

  it('Enter on the Change button, F2 on the line, and a click with no pointer behind it open it too', () => {
    renderLine();
    fireEvent.click(change());
    expect(field()).toBeTruthy();
    fireEvent.keyDown(field()!, { key: 'Enter', ctrlKey: true });
    expect(field()).toBeNull();

    fireEvent.keyDown(change(), { key: 'F2' });
    expect(field()).toBeTruthy();
    fireEvent.keyDown(field()!, { key: 'Enter', ctrlKey: true });

    // A screen reader's click on the words themselves (`detail` 0).
    fireEvent.click(words(), { detail: 0 });
    expect(field()).toBeTruthy();
  });

  it('offers Change for a touch followed by a mouse-labelled click and accepts a real mouse afterwards', () => {
    renderLine();
    const click = () => fireEvent(words(), new PointerEvent('click', { bubbles: true, detail: 1, pointerType: 'mouse' }));
    fireEvent.pointerDown(words(), { pointerType: 'touch' });
    click();
    expect(change().textContent).toBe('Change');
    fireEvent.pointerDown(words(), { pointerType: 'mouse' });
    click();
    expect(screen.getByText('Double-click to change')).toBeTruthy();
  });

  it('on a touch screen the framed line offers a Change button, which opens it', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} }));
    renderLine();
    fireEvent.click(words(), { detail: 1 });
    expect(screen.queryByText('Double-click to change')).toBeNull();
    expect(change().textContent).toBe('Change');
    fireEvent.click(change());
    expect(field()).toBeTruthy();
  });
});

describe('RecordLine: the open line', () => {
  it('Escape keeps: the line closes as leaving it does, nothing is thrown away, focus returns to it', () => {
    const calls = renderLine();
    fireEvent.doubleClick(words());
    fireEvent.keyDown(field()!, { key: 'Escape' });
    expect(calls.onOpenChange).toHaveBeenLastCalledWith(false);
    // The line is only asked how it would be put back; nothing is restored by the key.
    expect(calls.putBack).toHaveBeenCalledOnce();
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(change());
    // Nothing changed (the page said so): no way back is offered.
    expect(screen.queryByRole('button', { name: /^Put it back/ })).toBeNull();
  });

  it('a line that changed offers "Put it back" beside it; pressed, it restores and gives focus back to the line', () => {
    const restore = vi.fn();
    renderLine({ putBack: () => restore });
    fireEvent.doubleClick(words());
    fireEvent.keyDown(field()!, { key: 'Escape' });
    expect(restore).not.toHaveBeenCalled();
    const back = screen.getByRole('button', { name: 'Put it back: How they sound' });
    // On the line's lower edge, taking no room (the review's item 5: as a block after the line it
    // pushed the page down). Its words are drawn by CSS, so the line still reads as its own words.
    expect(back.getAttribute('data-words')).toBe('Put it back');
    expect(back.className).toContain('after:content-[attr(data-words)]');
    expect(back.closest('[data-record-line]')?.textContent).toBe('How they sound. Low and even. Vesk');
    fireEvent.click(back);
    expect(restore).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: /^Put it back/ })).toBeNull();
    expect(document.activeElement).toBe(change());
  });

  it('opening the line again starts a new change: the old way back goes', () => {
    renderLine({ putBack: () => () => {} });
    fireEvent.doubleClick(words());
    fireEvent.keyDown(field()!, { key: 'Enter', ctrlKey: true });
    expect(screen.getByRole('button', { name: 'Put it back: How they sound' })).toBeTruthy();
    fireEvent.click(change());
    expect(screen.queryByRole('button', { name: /^Put it back/ })).toBeNull();
  });

  it('Escape is the line\'s own: a dialog around the page does not hear it', () => {
    const outer = vi.fn();
    render(
      <div onKeyDown={outer}>
        <RecordLine label="Name" field={() => <input aria-label="Name" />}>
          <p>Ilsa</p>
        </RecordLine>
      </div>,
    );
    fireEvent.doubleClick(screen.getByText('Ilsa'));
    const event = fireEvent.keyDown(screen.getByRole('textbox', { name: 'Name' }), { key: 'Escape' });
    expect(event, 'the key was prevented').toBe(false);
    expect(outer).not.toHaveBeenCalled();
  });

  it('Ctrl+Enter keeps: the line closes, focus returns to it', () => {
    const calls = renderLine();
    fireEvent.doubleClick(words());
    fireEvent.keyDown(field()!, { key: 'Enter', ctrlKey: true });
    expect(calls.putBack).toHaveBeenCalledOnce();
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(change());
  });

  // The review's item 7: an input method's Enter picks a word and its Escape drops a guess.
  it('Escape and Ctrl+Enter that an input method is still composing with are left to it', () => {
    renderLine();
    fireEvent.doubleClick(words());
    fireEvent.keyDown(field()!, { key: 'Escape', isComposing: true });
    expect(field()).toBeTruthy();
    fireEvent.keyDown(field()!, { key: 'Enter', ctrlKey: true, keyCode: 229 });
    expect(field()).toBeTruthy();
    fireEvent.keyDown(field()!, { key: 'Escape' });
    expect(field()).toBeNull();
  });

  it('a one-line field closes itself on Enter', () => {
    renderLine();
    fireEvent.doubleClick(words());
    fireEvent.keyDown(field()!, { key: 'Enter' });
    expect(field()).toBeNull();
  });

  it('focus going elsewhere on the page closes the line, and the blur is told to the page', () => {
    const calls = renderLine();
    fireEvent.doubleClick(words());
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    act(() => elsewhere.focus());
    expect(calls.onFieldBlur).toHaveBeenCalled();
    expect(field()).toBeNull();
    // The reader went elsewhere on purpose: focus is not pulled back to the line.
    expect(document.activeElement).toBe(elsewhere);
  });

  it('a blur that goes nowhere (the window lost focus) leaves the field open', () => {
    vi.useFakeTimers();
    try {
      const calls = renderLine();
      fireEvent.doubleClick(words());
      fireEvent.blur(field()!);
      act(() => {
        vi.runAllTimers();
      });
      expect(calls.onFieldBlur).toHaveBeenCalled();
      expect(field()).toBe(document.activeElement);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('RecordLine: a line with no words, and a locked one', () => {
  it('is its prompt, and opens on one click', () => {
    renderLine({ empty: true });
    expect(screen.queryByText(/Low and even\./)).toBeNull();
    const prompt = screen.getByRole('button', { name: 'How do they sound?' });
    fireEvent.click(prompt);
    expect(field()).toBe(document.activeElement);
  });

  it('gives focus back to the prompt when it closes still empty', () => {
    renderLine({ empty: true });
    fireEvent.click(screen.getByRole('button', { name: 'How do they sound?' }));
    fireEvent.keyDown(field()!, { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'How do they sound?' }));
  });

  it('a locked line has no way in: no button, no frame, no double click', () => {
    renderLine({ locked: true });
    expect(screen.queryByRole('button', { name: 'Change: How they sound' })).toBeNull();
    fireEvent.click(words(), { detail: 1 });
    expect(screen.queryByText('Double-click to change')).toBeNull();
    fireEvent.doubleClick(words());
    expect(field()).toBeNull();
  });

  it('a row that starts open takes the reader', () => {
    renderLine({ defaultOpen: true });
    expect(field()).toBe(document.activeElement);
  });
});
