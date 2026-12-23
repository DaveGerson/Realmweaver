// @vitest-environment jsdom
/**
 * The editable line (components/common/page/EditableLine.tsx), the owner's picks UI-11 and
 * UI-12: a record's line reads as plain words, and may hold links; one click only says
 * "Double-click to change"; a double click, or Enter, Space or F2 on the line's one tab stop
 * (its "Change" button), turns it into its field; on a touch screen the first tap shows that
 * button; a line with no words is a faint prompt in its place. One keyboard and touch model,
 * the records' (`editors/record/RecordLine.tsx` learned it first).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EditableLine } from '@/components/common/page';

afterEach(cleanup);

const WORDS = 'Low and even; never raises her voice.';

function renderLine(overrides: Partial<React.ComponentProps<typeof EditableLine>> = {}) {
  const onChange = vi.fn();
  const view = render(
    <EditableLine
      lead="How she sounds."
      label="How she sounds"
      value={WORDS}
      prompt="How does she sound?"
      onChange={onChange}
      {...overrides}
    />
  );
  return { onChange, ...view };
}

const line = () => document.querySelector('[data-editable-line="How she sounds"]') as HTMLElement;
const change = () => screen.getByRole('button', { name: 'Change: How she sounds' });
const field = () => screen.queryByRole('textbox', { name: 'How she sounds' }) as HTMLInputElement | null;
/** A click with a mouse behind it (a click event's `detail` counts the presses). */
const pointerClick = (el: Element) => fireEvent.click(el, { detail: 1 });
/** A tap: the pointer that pressed was a finger. */
const tap = (el: Element) => {
  fireEvent.pointerDown(el, { pointerType: 'touch' });
  // WebKit follows a finger press with a mouse-labelled click.
  fireEvent(el, new PointerEvent('click', { bubbles: true, detail: 1, pointerType: 'mouse' }));
};

describe('EditableLine', () => {
  it('reads as its words after its lead-in, with one tab stop that says what it changes', () => {
    renderLine();
    expect(screen.getByRole('paragraph').textContent).toBe(`How she sounds. ${WORDS}`);
    // The button is in the page all the time, with no words of its own until it shows.
    expect(change().textContent).toBe('');
    expect(change().tabIndex).toBe(0);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(field()).toBeNull();
  });

  it('on one click only frames the line and says "Double-click to change" on the frame', () => {
    renderLine();
    pointerClick(screen.getByText(WORDS));
    const words = screen.getByText('Double-click to change');
    expect(field()).toBeNull();
    // A frame of dashed rules round the whole line, lead-in included; decoration, and it takes no click.
    expect(words.getAttribute('aria-hidden')).toBe('true');
    const frame = words.closest('.pointer-events-none') as HTMLElement;
    expect(line().contains(frame)).toBe(true);
    expect(frame.innerHTML).toContain('border-dashed');
    // It paints no ground of its own, so a mood's background effect shows through it.
    expect(frame.outerHTML).not.toMatch(/\bbg-/);
    // A press anywhere else takes it away.
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText('Double-click to change')).toBeNull();
  });

  it('on a double click turns into its field, holding the words, with focus in it', () => {
    renderLine();
    fireEvent.doubleClick(screen.getByText(WORDS));
    expect(field()?.value).toBe(WORDS);
    expect(document.activeElement).toBe(field());
    expect(screen.queryByRole('button', { name: 'Change: How she sounds' })).toBeNull();
  });

  it('by touch: the first tap shows a "Change" button on the frame, never "Double-click", and it opens the line', () => {
    renderLine();
    tap(screen.getByText(WORDS));
    expect(screen.queryByText('Double-click to change')).toBeNull();
    expect(change().textContent).toBe('Change');
    // 44px for a finger: the target grows round the words.
    expect(change().className.split(/\s+/)).toEqual(expect.arrayContaining(['pointer-coarse:min-h-11', 'pointer-events-auto']));
    fireEvent.click(change());
    expect(document.activeElement).toBe(field());
  });

  it.each(['Enter', ' '])('opens from its button by the keyboard (%j), as a button does', (key) => {
    renderLine();
    change().focus();
    fireEvent.keyDown(change(), { key });
    // A real button turns Enter and Space into a click.
    fireEvent.click(change(), { detail: 0 });
    expect(document.activeElement).toBe(field());
  });

  it('opens on F2 with its button focused', () => {
    renderLine();
    change().focus();
    fireEvent.keyDown(change(), { key: 'F2' });
    expect(document.activeElement).toBe(field());
  });

  it('opens on a click with no pointer behind it, as a screen reader sends', () => {
    renderLine();
    fireEvent.click(screen.getByText(WORDS), { detail: 0 });
    expect(field()).not.toBeNull();
  });

  it('keeps a change on Enter, once, and puts focus back on the line', () => {
    const { onChange } = renderLine();
    fireEvent.doubleClick(screen.getByText(WORDS));
    fireEvent.change(field() as HTMLInputElement, { target: { value: 'Clipped and dry.' } });
    fireEvent.keyDown(field() as HTMLInputElement, { key: 'Enter' });
    expect(onChange.mock.calls).toEqual([['Clipped and dry.']]);
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(change());
  });

  it('drops a change on Escape, keeps the key to itself and puts focus back on the line', () => {
    const { onChange } = renderLine();
    fireEvent.doubleClick(screen.getByText(WORDS));
    fireEvent.change(field() as HTMLInputElement, { target: { value: 'Something else' } });
    const passedOn = fireEvent.keyDown(field() as HTMLInputElement, { key: 'Escape' });
    expect(passedOn).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(change());
    expect(line().textContent).toBe(`How she sounds. ${WORDS}`);
  });

  it('keeps a change when the reader leaves the field, and does not pull focus back', () => {
    const { onChange } = renderLine();
    render(<button type="button">Elsewhere</button>);
    fireEvent.doubleClick(screen.getByText(WORDS));
    fireEvent.change(field() as HTMLInputElement, { target: { value: 'Soft, with a rasp.' } });
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    fireEvent.blur(field() as HTMLInputElement);
    expect(onChange.mock.calls).toEqual([['Soft, with a rasp.']]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Elsewhere' }));
  });

  it('says nothing when the words were not changed', () => {
    const { onChange } = renderLine();
    fireEvent.doubleClick(screen.getByText(WORDS));
    fireEvent.keyDown(field() as HTMLInputElement, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps the line breaks of what is stored', () => {
    renderLine({ value: 'First, the lamp.\nThen the key.' });
    const words = line().querySelector('[data-line-words]') as HTMLElement;
    expect(words.textContent).toBe('First, the lamp.\nThen the key.');
    expect(words.className).toContain('whitespace-pre-line');
  });

  it.each([
    ['nothing', ''],
    ['only spaces', '   '],
    ['only a line break', '\n'],
  ])('with %s is a faint prompt in its place: no lead-in, no empty box, and something to press', (_what, value) => {
    renderLine({ value });
    const empty = screen.getByRole('button', { name: 'How does she sound?' });
    expect(empty.className).toContain('text-rw-soft');
    expect(empty.className).toContain('pointer-coarse:min-h-11');
    expect(document.getElementById(empty.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'How she sounds: not written yet. Press Enter to write it.'
    );
    expect(line().textContent).not.toContain('How she sounds.');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('with no words opens on one click: there is nothing in it to protect', () => {
    renderLine({ value: '' });
    pointerClick(screen.getByRole('button', { name: 'How does she sound?' }));
    expect(screen.queryByText('Double-click to change')).toBeNull();
    expect(field()?.value).toBe('');
    expect(document.activeElement).toBe(field());
    expect(field()?.getAttribute('placeholder')).toBe('How does she sound?');
    fireEvent.keyDown(field() as HTMLInputElement, { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'How does she sound?' }));
  });

  it('holds a link in its closed view; pressing the link is the link\'s, not the line\'s', () => {
    const go = vi.fn();
    renderLine({
      label: 'Who she answers to',
      lead: 'Who she answers to.',
      value: 'Vesk, when the lamp is dark.',
      children: (
        <>
          <button type="button" className="rw-link" onClick={go}>
            Vesk
          </button>
          , when the lamp is dark.
        </>
      ),
    });
    const link = screen.getByRole('button', { name: 'Vesk' });
    expect(link.closest('[data-editable-line]')).not.toBeNull();
    fireEvent.click(link, { detail: 1 });
    fireEvent.doubleClick(link);
    expect(go).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Double-click to change')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    // The field still opens on the words around it, with the stored words.
    fireEvent.doubleClick(screen.getByText(', when the lamp is dark.'));
    expect((screen.getByRole('textbox', { name: 'Who she answers to' }) as HTMLInputElement).value).toBe('Vesk, when the lamp is dark.');
  });

  it('when the record changes while it is open, closes and drops the draft: it was written for the other record', () => {
    const onChange = vi.fn();
    const { rerender } = render(<EditableLine label="Voice" value="Ilsa's voice" prompt="How?" onChange={onChange} resetOn="npc-ilsa" />);
    fireEvent.doubleClick(screen.getByText("Ilsa's voice"));
    fireEvent.change(screen.getByRole('textbox', { name: 'Voice' }), { target: { value: 'Typed for Ilsa' } });
    rerender(<EditableLine label="Voice" value="Vesk's voice" prompt="How?" onChange={onChange} resetOn="npc-vesk" />);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText("Vesk's voice")).toBeTruthy();
    // No blur, no unmount and no later edit writes Ilsa's draft into Vesk.
    cleanup();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('when it is taken away while open, drops the draft: the onChange of that moment may be another record\'s', () => {
    const saves: Array<[string, string]> = [];
    const Screen: React.FC<{ record: 'a' | 'b'; shown: boolean }> = ({ record, shown }) =>
      shown ? (
        <EditableLine label="Voice" value={`${record}'s voice`} prompt="How?" resetOn={record} onChange={(next) => saves.push([record, next])} />
      ) : null;
    const view = render(<Screen record="a" shown />);
    fireEvent.doubleClick(screen.getByText("a's voice"));
    fireEvent.change(screen.getByRole('textbox', { name: 'Voice' }), { target: { value: 'Typed for a' } });
    view.rerender(<Screen record="b" shown={false} />);
    cleanup();
    expect(saves).toEqual([]);
  });

  it('when a parent hides it on purpose while open (a secret covered again), saves nothing', () => {
    const { onChange } = renderLine();
    fireEvent.doubleClick(screen.getByText(WORDS));
    fireEvent.change(field() as HTMLInputElement, { target: { value: 'Clipped and dry.' } });
    cleanup();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('with rich words and no stored words is still the prompt, something to press', () => {
    renderLine({ value: '', children: <button type="button" className="rw-link">Vesk</button> });
    expect(screen.getByRole('button', { name: 'How does she sound?' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Vesk' })).toBeNull();
  });

  it('can be told it is empty, or not, whatever its value', () => {
    renderLine({ value: 'stored', empty: true });
    expect(screen.getByRole('button', { name: 'How does she sound?' })).toBeTruthy();
    cleanup();
    renderLine({ value: '', empty: false, children: 'Something the page draws' });
    expect(screen.getByText('Something the page draws')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'How does she sound?' })).toBeNull();
  });

  it.each([
    ['span', 'inside a sentence'],
    ['div', 'inside a block that is already a paragraph'],
  ] as const)('can be a %s, %s, with no paragraph of its own', (as, _where) => {
    const { container } = render(
      <div className="rw-body">
        It weighs 2 lb.{' '}
        <EditableLine as={as} label="Its worth" value="" prompt="What is it worth?" onChange={() => {}} className="" />
      </div>
    );
    const line = container.querySelector('[data-editable-line="Its worth"]') as HTMLElement;
    expect(line.tagName.toLowerCase()).toBe(as);
    expect(container.querySelectorAll('p')).toHaveLength(0);
    if (as === 'span') expect(screen.getByRole('button', { name: 'What is it worth?' }).className.split(/\s+/)).toContain('inline');
    fireEvent.click(screen.getByRole('button', { name: 'What is it worth?' }));
    const opened = screen.getByRole('textbox', { name: 'Its worth' }).closest('[data-editable-line]') as HTMLElement;
    expect(opened.tagName.toLowerCase()).toBe(as);
  });

  it('names its button by the words it shows, and says how to use it', () => {
    renderLine();
    tap(screen.getByText(WORDS));
    // Shown, its words are "Change", and its name begins with them (WCAG 2.5.3).
    expect(change().textContent).toBe('Change');
    expect(change().getAttribute('aria-label')?.startsWith('Change')).toBe(true);
    expect(change().getAttribute('aria-description')).toBe('Press Enter to change it.');
    // On a coarse pointer the 44px button grows up from the frame's foot, not over the next line.
    const row = change().parentElement as HTMLElement;
    expect(row.className.split(/\s+/)).toEqual(expect.arrayContaining(['pointer-coarse:translate-y-0', 'pointer-coarse:items-end']));
    expect(change().className).not.toMatch(/before:-inset-y/);
  });

  it('for several lines of text, Enter adds a line and Ctrl+Enter finishes', () => {
    const { onChange } = renderLine({ multiline: true });
    fireEvent.doubleClick(screen.getByText(WORDS));
    const area = field() as unknown as HTMLTextAreaElement;
    expect(area.tagName).toBe('TEXTAREA');
    fireEvent.change(area, { target: { value: 'One.\nTwo.' } });
    expect(fireEvent.keyDown(area, { key: 'Enter' })).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(area, { key: 'Enter', ctrlKey: true });
    expect(onChange.mock.calls).toEqual([['One.\nTwo.']]);
  });
});
