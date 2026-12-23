/**
 * A record's page in a jsdom test (a person, a place: `components/editors/record/`). Every
 * line of such a page is text until it is opened, so a test that types into a field opens
 * its line first. These helpers do that the way a reader with a keyboard or a screen reader
 * does: through the line's own "Change: <label>" button, or, for a line with no words yet,
 * its prompt (which opens on one click).
 */
import { fireEvent, screen, within } from '@testing-library/react';

/** The box of the line called `label` (its `data-record-line`), inside `root` or the whole page. */
export function lineBox(label: string, root: HTMLElement = document.body): HTMLElement {
  const box = Array.from(root.querySelectorAll<HTMLElement>('[data-record-line]')).find(
    (candidate) => candidate.dataset.recordLine === label,
  );
  if (!box) throw new Error(`No line called "${label}" on the page.`);
  return box;
}

/** Whether the line called `label` is open (showing its field). */
export function isLineOpen(label: string, root?: HTMLElement): boolean {
  return lineBox(label, root).dataset.open === 'true';
}

/**
 * Opens the line called `label` and answers its first field. A line that has words opens by its
 * "Change" button; one that has none opens by its prompt. A line that is already open is left so.
 */
export function openLine(label: string, root?: HTMLElement): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  const box = lineBox(label, root);
  if (box.dataset.open !== 'true') {
    const way = box.dataset.empty === 'true' ? within(box).getAllByRole('button')[0] : within(box).getByRole('button', { name: `Change: ${label}` });
    fireEvent.click(way);
  }
  const field = lineBox(label, root).querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    '[data-record-field] textarea, [data-record-field] input, [data-record-field] select',
  );
  if (!field) throw new Error(`The line "${label}" opened without a field.`);
  return field;
}

/** Closes an open line as Ctrl+Enter does: what was typed is kept. */
export function closeLine(label: string, root?: HTMLElement): void {
  const field = lineBox(label, root).querySelector('[data-record-field] textarea, [data-record-field] input, [data-record-field] select');
  fireEvent.keyDown(field ?? lineBox(label, root), { key: 'Enter', ctrlKey: true });
}

/** Opens the page's GM-only passage ("Open it"), so its words are in the page. */
export function openSecret(): void {
  fireEvent.click(screen.getByRole('button', { name: /^Open it: What (they|it) hides?\.$/ }));
}
