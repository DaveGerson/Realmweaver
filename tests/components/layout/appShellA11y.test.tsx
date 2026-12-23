// @vitest-environment jsdom
/**
 * O1 ride-alongs for the app shell's keyboard and screen-reader users (A11Y-02, A11Y-06, A11Y-07):
 *
 *  - below md the world sidebar is an off-screen drawer: closed, it is `inert`, so its 36
 *    controls leave the tab order and the accessibility tree; open, or from md up (where it is
 *    the docked rail), it is not. Never visibility:hidden (e2e/helpers.ts's openMobileSidebar
 *    reads the drawer's bounding box) and not aria-hidden either: inert already hides it from
 *    assistive tech in every target browser, and aria-hidden would also hide it from the e2e
 *    helpers' role queries (createCampaign waits for the sidebar heading with the drawer shut);
 *  - the hamburger says whether the drawer is open (aria-expanded) and which it is (aria-controls);
 *  - Button keeps focus visible under forced colors (outline-hidden, not outline-none: a Windows
 *    contrast theme drops the ring's box-shadow but paints the transparent outline) and is 40px
 *    tall on a coarse pointer at any width.
 */

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, act, renderHook, within } from '@testing-library/react';

vi.mock('../../../services/campaignService', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../../services/campaignService')>();
  return { ...mod, campaignService: mod.createCampaignStore({ persist: false }) };
});
vi.mock('../../../services/aiService', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../../services/aiService')>();
  return { ...mod, analyzeWritingStyle: async () => null };
});

import App from '../../../App';
import { campaignService } from '../../../services/campaignService';
import { ToastProvider } from '../../../hooks/useToast';
import { ConfirmDialogProvider } from '../../../hooks/useConfirmDialog';
import { Button } from '../../../components/common/Button';
import { DRAWER_MEDIA_QUERY, useMediaQuery } from '../../../components/layout/useMediaQuery';
import { TEST_TIMEOUT } from '../../helpers/waits';

// The drawer's tests render the whole App: on a loaded machine two passed CI's default 5 s a test
// (6.7 s and 6.0 s at load ~20).
vi.setConfig({ testTimeout: TEST_TIMEOUT });

/** A controllable window.matchMedia: `narrow` decides whether the drawer query matches. */
function installMatchMedia(initiallyNarrow: boolean) {
  let narrow = initiallyNarrow;
  const listeners = new Set<() => void>();
  const matchMedia = vi.fn((query: string) => ({
    get matches() {
      return query === DRAWER_MEDIA_QUERY ? narrow : false;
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
    resize(nextNarrow: boolean) {
      narrow = nextNarrow;
      act(() => listeners.forEach((listener) => listener()));
    },
  };
}

function renderApp() {
  return render(
    <ToastProvider>
      <ConfirmDialogProvider>
        <App />
      </ConfirmDialogProvider>
    </ToastProvider>,
  );
}

const drawer = () => document.getElementById('campaign-drawer') as HTMLElement;
const hamburger = () => screen.getByRole('button', { name: 'Toggle campaign navigation' });

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, '');
  (Element.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = vi.fn();
  for (const c of [...campaignService.getState().campaigns]) {
    act(() => { campaignService.deleteCampaign(c.id); });
  }
  act(() => {
    campaignService.createCampaign('Ashfall', 'A dying empire.');
    campaignService.dismissWizard();
  });
});

afterEach(() => {
  cleanup();
  // jsdom has no matchMedia of its own: take the stub away again.
  delete (window as { matchMedia?: unknown }).matchMedia;
  vi.restoreAllMocks();
});

describe('the closed drawer below md', () => {
  it('is inert while closed and not once opened', () => {
    installMatchMedia(true);
    renderApp();

    expect(drawer().hasAttribute('inert')).toBe(true);
    // It keeps its box (translated, not hidden) and stays in the e2e helpers' role queries.
    expect(drawer().style.visibility).toBe('');
    expect(drawer().className).not.toMatch(/\binvisible\b/);
    expect(drawer().hasAttribute('aria-hidden')).toBe(false);

    fireEvent.click(hamburger());

    expect(drawer().hasAttribute('inert')).toBe(false);
  });

  it('keeps a filter typed in it while a pick shuts it (inert in that same render) and it opens again', () => {
    installMatchMedia(true);
    renderApp();
    const filter = () => within(drawer()).getByRole('textbox', { name: 'Filter names' }) as HTMLInputElement;
    const box = filter();

    fireEvent.click(hamburger());
    fireEvent.change(filter(), { target: { value: 'Ash' } });
    // From the pick on the drawer takes no input, though it still stands on screen until it
    // has slid away: e2e/navigation.spec.ts opens it by this state, never by its position.
    fireEvent.click(within(drawer()).getByRole('button', { name: /Tonight's Table/ }));
    expect(hamburger().getAttribute('aria-expanded')).toBe('false');
    expect(drawer().hasAttribute('inert')).toBe(true);

    fireEvent.click(hamburger());
    expect(drawer().hasAttribute('inert')).toBe(false);
    expect(filter()).toBe(box); // the same box: nothing remounted the sidebar
    expect(filter().value).toBe('Ash');
  });

  it('is left alone from md up, where it is the docked rail', () => {
    installMatchMedia(false);
    renderApp();
    expect(drawer().hasAttribute('inert')).toBe(false);
  });

  it('follows the window across the breakpoint', () => {
    const media = installMatchMedia(false);
    renderApp();
    expect(drawer().hasAttribute('inert')).toBe(false);

    media.resize(true);
    expect(drawer().hasAttribute('inert')).toBe(true);

    media.resize(false);
    expect(drawer().hasAttribute('inert')).toBe(false);
  });

  it('is left alone where matchMedia does not exist', () => {
    renderApp();
    expect(drawer().hasAttribute('inert')).toBe(false);
  });
});

describe('the hamburger', () => {
  it('says whether the drawer is open and which drawer it controls', () => {
    installMatchMedia(true);
    renderApp();

    expect(hamburger().getAttribute('aria-controls')).toBe('campaign-drawer');
    expect(hamburger().getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(hamburger());
    expect(hamburger().getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(hamburger());
    expect(hamburger().getAttribute('aria-expanded')).toBe('false');
  });
});

describe('Button focus and contrast', () => {
  it('switches the primary label and gold background together when loading finishes', () => {
    render(<Button>Apply</Button>);
    const classes = screen.getByRole('button', { name: 'Apply' }).className.split(/\s+/);
    expect(classes).toContain('bg-gilded');
    expect(classes.filter(name => name.startsWith('transition-'))).toEqual([
      'transition-[box-shadow,filter,transform]',
    ]);
  });

  it('draws focus with outline-hidden (painted by a contrast theme), never outline-none', () => {
    for (const variant of ['primary', 'secondary', 'ghost', 'danger', 'icon'] as const) {
      render(<Button variant={variant}>Go</Button>);
      const classes = screen.getByRole('button', { name: 'Go' }).className.split(/\s+/);
      expect(classes).toContain('focus:outline-hidden');
      expect(classes).not.toContain('focus:outline-none');
      expect(classes).toContain('focus-visible:ring-2');
      cleanup();
    }
  });
});

describe('useMediaQuery', () => {
  it('is false without matchMedia and live with it', () => {
    const without = renderHook(() => useMediaQuery(DRAWER_MEDIA_QUERY));
    expect(without.result.current).toBe(false);
    without.unmount();

    const media = installMatchMedia(false);
    const { result } = renderHook(() => useMediaQuery(DRAWER_MEDIA_QUERY));
    expect(result.current).toBe(false);
    media.resize(true);
    expect(result.current).toBe(true);
  });

  it('is false when matchMedia throws', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => { throw new Error('unsupported query'); },
    });
    const { result } = renderHook(() => useMediaQuery(DRAWER_MEDIA_QUERY));
    expect(result.current).toBe(false);
  });
});
