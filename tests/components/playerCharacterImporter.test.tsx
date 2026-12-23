// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DashboardFrame } from '../../components/dashboards/DashboardFrame';
import { PlayerCharacterImporter } from '../../components/generators/PlayerCharacterImporter';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function renderPartyImporter(onImport: (file: File) => Promise<void>, onCreated = vi.fn()) {
  return {
    onCreated,
    ...render(
      <DashboardFrame
        eyebrow="At the table"
        icon="PlayerCharacters"
        title="The Party"
        description="The heroes at your table."
        createLabel="Add a character"
        createDescription="Import a character sheet or add the basics by hand."
        busyMessage="Character sheet import is in progress. You can return to the collection when it finishes."
        list={<section aria-label="The party collection">No characters yet.</section>}
        create={
          <PlayerCharacterImporter
            onImport={onImport}
            onPlayerCharacterCreated={onCreated}
            isMockMode
          />
        }
      />,
    ),
  };
}

function choosePdf(container: HTMLElement) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  expect(input).toBeTruthy();
  fireEvent.change(input!, {
    target: { files: [new File(['sheet'], 'character.pdf', { type: 'application/pdf' })] },
  });
}

describe('PlayerCharacterImporter while an import is in progress', () => {
  it('keeps the busy workspace truthful and blocks tab/manual actions until a deferred import succeeds', async () => {
    const pending = deferred<void>();
    const onImport = vi.fn(() => pending.promise);
    const onCreated = vi.fn();
    const { container } = renderPartyImporter(onImport, onCreated);
    fireEvent.click(screen.getByRole('button', { name: 'Add a character' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Import from PDF' })));
    choosePdf(container);

    await waitFor(() => expect(onImport).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Character sheet import is in progress. You can return to the collection when it finishes.')).toBeTruthy();
    expect(screen.queryByText(/cancel it below/i)).toBeNull();
    expect((screen.getByRole('button', { name: 'Back to The Party' }) as HTMLButtonElement).disabled).toBe(true);

    const pdfTab = screen.getByRole('tab', { name: 'Import PDF' }) as HTMLButtonElement;
    const quickAddTab = screen.getByRole('tab', { name: 'Quick Add' }) as HTMLButtonElement;
    expect(pdfTab.disabled).toBe(true);
    expect(quickAddTab.disabled).toBe(true);
    fireEvent.keyDown(pdfTab, { key: 'ArrowRight' });
    fireEvent.click(quickAddTab);
    expect(pdfTab.getAttribute('aria-selected')).toBe('true');
    expect(quickAddTab.getAttribute('aria-selected')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Add Character' })).toBeNull();

    await act(async () => {
      pending.resolve();
      await pending.promise;
    });
    await waitFor(() => expect(screen.queryByText('Character sheet import is in progress. You can return to the collection when it finishes.')).toBeNull());
    expect((screen.getByRole('button', { name: 'Back to The Party' }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(quickAddTab);
    fireEvent.change(screen.getByRole('textbox', { name: 'Character Name' }), { target: { value: 'Mira Venn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Character' }));
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({
      characterSocial: expect.objectContaining({ characterName: 'Mira Venn' }),
    }));
    // R28-2: a Quick Add record has no 5.5e build, so the engine plays it at once (SRD HP and starter gear).
    expect(onCreated.mock.calls[0][0].mechanicalBuild).toBeUndefined();
  });

  it('releases the workspace after a deferred import error so the user can return and retry', async () => {
    const pending = deferred<void>();
    const onImport = vi.fn(() => pending.promise);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = renderPartyImporter(onImport);
    fireEvent.click(screen.getByRole('button', { name: 'Add a character' }));
    choosePdf(container);
    await waitFor(() => expect(onImport).toHaveBeenCalledTimes(1));
    expect((screen.getByRole('button', { name: 'Back to The Party' }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      pending.reject(new Error('unsupported PDF'));
      await pending.promise.catch(() => undefined);
    });

    expect((await screen.findByRole('alert')).textContent).toContain('Failed to import character sheet');
    await waitFor(() => expect((screen.getByRole('button', { name: 'Back to The Party' }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText(/cancel it below/i)).toBeNull();
  });
});
