// @vitest-environment jsdom
/**
 * Where the toasts stand. From a tablet up they stay in the bottom-right corner, as ever. On
 * a phone (PHONE_TOASTS_QUERY: narrower than `sm`, or a phone on its side) an open dialog fills
 * the screen and its footer, with its one primary action, sits where those toasts would, so they
 * stand at the top, under the status banners. Either way they stay above dialogs (z-[110]),
 * outside the inert background, and dismissible. jsdom lays nothing out, so this pins the rule
 * (which classes, for which screen); the screenshots and a layout check in a real browser show
 * that a toast and a dialog's footer don't overlap.
 */
import React, { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PHONE_TOASTS_QUERY } from '../../components/common/ToastContainer';
import { DialogShell } from '../../components/common/DialogShell';
import { DialogBody, DialogFooter, DialogHeader, DialogPanel } from '../../components/common/DialogFrame';
import { Button } from '../../components/common/Button';
import { ToastProvider, useToast } from '../../hooks/useToast';
import { MODAL_INERT_EXEMPT_ATTR } from '../../utils/modalStack';

/** A controllable window.matchMedia: `phone` decides whether the phone query matches. */
function installScreen(initiallyPhone: boolean) {
  let phone = initiallyPhone;
  const listeners = new Set<() => void>();
  const matchMedia = vi.fn((query: string) => ({
    get matches() {
      return query === PHONE_TOASTS_QUERY ? phone : false;
    },
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    addListener: (listener: () => void) => listeners.add(listener),
    removeListener: (listener: () => void) => listeners.delete(listener),
    dispatchEvent: () => true,
  }));
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: matchMedia });
  return {
    turn(nextPhone: boolean) {
      phone = nextPhone;
      act(() => listeners.forEach((listener) => listener()));
    },
  };
}

/** A dialog with a footer (its one primary action) that raises a toast. */
const DialogThatToasts: React.FC = () => {
  const { addToast } = useToast();
  const [open, setOpen] = useState(true);
  return (
    <DialogShell isOpen={open} onClose={() => setOpen(false)} ariaLabel="Add to the campaign">
      <DialogPanel size="md">
        <DialogHeader title="Add to the campaign" onClose={() => setOpen(false)} />
        <DialogBody>
          <button type="button" onClick={() => addToast('Copied the summary.', 'success')}>
            Copy the summary
          </button>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button>Add 3 to the campaign</Button>
        </DialogFooter>
      </DialogPanel>
    </DialogShell>
  );
};

function raiseToastOverDialog() {
  render(
    <ToastProvider>
      <DialogThatToasts />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Copy the summary' }));
  const toast = screen.getByRole('alert');
  return { toast, region: toast.parentElement! };
}

afterEach(() => {
  cleanup();
  // jsdom has no matchMedia of its own: take the stub away again.
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe('ToastContainer — where the toasts stand', () => {
  it('names a phone as narrower than sm (the exact complement of sm:) or shorter than 30rem', () => {
    expect(PHONE_TOASTS_QUERY).toBe('(width < 40rem), (height < 30rem)');
  });

  it('on a phone, a toast over an open dialog stands at the top, under the banners, clear of the footer', () => {
    installScreen(true);
    const { toast, region } = raiseToastOverDialog();
    expect(region.getAttribute('data-toast-placement')).toBe('top');
    const classes = region.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(['fixed', 'inset-x-3', 'top-[calc(var(--rw-banner-stack,0px)_+_0.75rem)]', 'flex-col-reverse']));
    expect(classes.some((c) => c.startsWith('bottom-'))).toBe(false);
    expect(toast.className.split(/\s+/)).toEqual(expect.arrayContaining(['w-full', 'max-w-sm', 'slide-in-from-top-2']));
    expect(toast.className).not.toContain('slide-in-from-bottom-2');
  });

  it('from a tablet up, the toasts keep to the bottom-right corner, as before', () => {
    installScreen(false);
    const { toast, region } = raiseToastOverDialog();
    expect(region.getAttribute('data-toast-placement')).toBe('corner');
    const classes = region.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(['fixed', 'bottom-[calc(var(--rw-toast-lift,0px)_+_1.25rem)]', 'right-5', 'flex-col', 'items-end']));
    expect(classes.some((c) => c.startsWith('top-') || c.startsWith('inset-'))).toBe(false);
    expect(toast.className.split(/\s+/)).toEqual(expect.arrayContaining(['w-80', 'max-w-[calc(100vw-2.5rem)]', 'slide-in-from-bottom-2']));
  });

  it('where matchMedia is missing, the corner (the safe default)', () => {
    const { region } = raiseToastOverDialog();
    expect(region.getAttribute('data-toast-placement')).toBe('corner');
  });

  it.each([
    ['a phone', true],
    ['a wide screen', false],
  ])('on %s the toasts stay above dialogs, outside the inert background, and dismissible', (_screen, phone) => {
    installScreen(phone);
    const { toast, region } = raiseToastOverDialog();
    expect(region.className).toContain('z-[110]');
    expect(region.hasAttribute(MODAL_INERT_EXEMPT_ATTR)).toBe(true);
    expect(region.closest('[inert], [aria-hidden="true"]')).toBeNull();
    // The region lets taps through between and beside the toasts; each toast takes its own.
    expect(region.className).toContain('pointer-events-none');
    expect(toast.className).toContain('pointer-events-auto');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('follows the screen as it turns: a phone turned wide moves the toasts to the corner, and back', () => {
    const screenNow = installScreen(true);
    const { region } = raiseToastOverDialog();
    expect(region.getAttribute('data-toast-placement')).toBe('top');
    screenNow.turn(false);
    expect(screen.getByRole('alert').parentElement!.getAttribute('data-toast-placement')).toBe('corner');
    screenNow.turn(true);
    expect(screen.getByRole('alert').parentElement!.getAttribute('data-toast-placement')).toBe('top');
  });
});

/** Raises one toast that carries an action (as the table's "Handout ready" notice does). */
const ToastWithAction: React.FC<{ onAction: () => void; durationMs?: number }> = ({ onAction, durationMs }) => {
  const { addToast } = useToast();
  return (
    <button
      type="button"
      onClick={() =>
        addToast('Handout ready: The Harbor Writ', 'success', {
          action: { label: 'View', onAction },
          durationMs,
        })
      }
    >
      Finish the handout
    </button>
  );
};

describe('ToastContainer — a toast with an action', () => {
  it('shows the action beside the message; clicking it runs the action once and dismisses the toast', () => {
    const onAction = vi.fn();
    render(
      <ToastProvider>
        <ToastWithAction onAction={onAction} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Finish the handout' }));
    const toast = screen.getByRole('alert');
    expect(toast.textContent).toContain('Handout ready: The Harbor Writ');
    // The action lives in the shared layer: above dialogs and outside their inert background.
    expect(toast.parentElement!.hasAttribute(MODAL_INERT_EXEMPT_ATTR)).toBe(true);
    fireEvent.click(within(toast).getByRole('button', { name: 'View' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a toast with an action can still be dismissed without running it', () => {
    const onAction = vi.fn();
    render(
      <ToastProvider>
        <ToastWithAction onAction={onAction} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Finish the handout' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a toast given its own time stays for that time, then leaves on its own', async () => {
    vi.useFakeTimers();
    try {
      render(
        <ToastProvider>
          <ToastWithAction onAction={vi.fn()} durationMs={12_000} />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Finish the handout' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(11_000);
      });
      expect(screen.getByRole('alert')).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      expect(screen.queryByRole('alert')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('restores focus to an open DialogShell after clicking a toast action or dismiss so Escape still closes it', () => {
    function DialogWithToastAction() {
      const { addToast } = useToast();
      const [open, setOpen] = useState(true);
      const [item, setItem] = useState('First');
      return (
        <DialogShell isOpen={open} onClose={() => setOpen(false)} ariaLabel={`Reader: ${item}`}>
          <button
            type="button"
            onClick={() =>
              addToast('Second ready', 'success', {
                action: { label: 'View', onAction: () => setItem('Second') },
              })
            }
          >
            Raise action toast
          </button>
          <button type="button" onClick={() => setOpen(false)}>
            Close reader
          </button>
        </DialogShell>
      );
    }

    render(
      <ToastProvider>
        <DialogWithToastAction />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Raise action toast' }));
    const viewBtn = within(screen.getByRole('alert')).getByRole('button', { name: 'View' });
    viewBtn.focus();
    expect(document.activeElement).toBe(viewBtn);
    fireEvent.click(viewBtn);

    const dialog = screen.getByRole('dialog', { name: 'Reader: Second' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    cleanup();

    render(
      <ToastProvider>
        <DialogWithToastAction />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Raise action toast' }));
    const dismissBtn = within(screen.getByRole('alert')).getByRole('button', {
      name: 'Dismiss notification',
    });
    dismissBtn.focus();
    fireEvent.click(dismissBtn);

    const stillOpen = screen.getByRole('dialog', { name: 'Reader: First' });
    expect(stillOpen.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('memoizes ToastProvider context value and keeps removeToast of an absent id a no-op', () => {
    const contextValues: unknown[] = [];
    let renderCount = 0;

    function Consumer() {
      const ctx = useToast();
      renderCount += 1;
      useEffect(() => {
        contextValues.push(ctx);
      }, [ctx]);
      return (
        <div>
          <button type="button" onClick={() => ctx.addToast('Hello')}>
            Add
          </button>
          <button type="button" onClick={() => ctx.removeToast('missing-id')}>
            Remove missing
          </button>
        </div>
      );
    }

    render(
      <ToastProvider>
        <Consumer />
      </ToastProvider>,
    );

    expect(renderCount).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    // Consumer is inside ToastProvider, so adding a toast must not change context identity or re-render Consumer.
    expect(contextValues).toHaveLength(1);
    expect(renderCount).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Remove missing' }));
    expect(renderCount).toBe(1);
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});
