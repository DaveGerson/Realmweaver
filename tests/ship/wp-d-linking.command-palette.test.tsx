// @vitest-environment jsdom
/**
 * wp-d-linking — findings #49, #58, #98, #99
 *
 *   #49 the Recent list is built from snapshots {type,id,name} captured at
 *       visit time. The palette looks the entity up but then filters with
 *       `.filter(r => r.data.name)` — the SNAPSHOT name, always truthy — so the
 *       comment "filter out stale items where entity was deleted" is a lie and
 *       deleted entities stay selectable (and renamed ones keep the old name).
 *   #58 scenes are indexed as first-class results but handleSelect's 'scene'
 *       case navigates to the parent ADVENTURE; there is no onSelectScene prop
 *       even though App.handleSelect already supports type 'scene'.
 *   #98 the palette has no combobox/listbox/option semantics and no live
 *       region, so a screen-reader user gets no announcement of the active row
 *       or the result count.
 *   #99 the scene badge is hardcoded red; scenes are blue everywhere else and
 *       CLAUDE.md names ENTITY_TYPE_CONFIG the single source for entity colours.
 */

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { CommandPalette } from '../../components/common/CommandPalette';
import { ENTITY_TYPE_CONFIG } from '../../utils/entityUtils';
import { TEST_TIMEOUT } from '../helpers/waits';

// Each test renders the command palette: at load ~20 one took 3.0 s of CI's default 5 s a test, so
// the file's tests get a loaded machine's budget.
vi.setConfig({ testTimeout: TEST_TIMEOUT });

const scene = {
    id: 'scene-7', title: 'The Gatehouse Ambush', type: 'combat', status: 'planned',
    readAloudText: '', gmNotes: '', skillChecks: [], rewards: '', npcIds: [],
};

const adventure = {
    id: 'adv-1', title: 'Curse of the Crimson Throne', level: 3, hook: '', theme: '',
    scenes: [scene],
};

type Handlers = ReturnType<typeof makeHandlers>;

function makeHandlers() {
    return {
        onClose: vi.fn(),
        onSelectNpc: vi.fn(),
        onSelectLocation: vi.fn(),
        onSelectFaction: vi.fn(),
        onSelectItem: vi.fn(),
        onSelectAdventure: vi.fn(),
        onSelectArticle: vi.fn(),
        onSelectSessionLog: vi.fn(),
        onSelectPlot: vi.fn(),
        onSelectPlayerCharacter: vi.fn(),
        onSelectScene: vi.fn(),
        onNavigateTo: vi.fn(),
        onOpenCoach: vi.fn(),
    };
}

function renderPalette(overrides: Record<string, any> = {}): Handlers {
    const handlers = makeHandlers();
    render(
        <CommandPalette
            isOpen
            npcs={[]}
            locations={[]}
            factions={[]}
            items={[]}
            adventures={[adventure] as any}
            articles={[]}
            sessionLogs={[]}
            plots={[]}
            playerCharacters={[]}
            recentItems={[]}
            {...(handlers as any)}
            {...overrides}
        />,
    );
    return handlers;
}

function searchInput(): HTMLInputElement {
    return screen.getByPlaceholderText(/Search this campaign/i) as HTMLInputElement;
}

beforeEach(() => {
    // jsdom has no layout engine
    (Element.prototype as any).scrollIntoView = vi.fn();
});

afterEach(() => cleanup());

describe('command palette keyboard scrolling', () => {
    function mockListLayout(option: HTMLElement, contentTop: number) {
        const list = screen.getByRole('listbox');
        // The real list is below the search field; its option offsetParent is
        // the outer panel, so offsetTop includes a 54px header outside the list.
        Object.defineProperties(list, {
            clientHeight: { configurable: true, value: 160 },
            clientTop: { configurable: true, value: 0 },
        });
        vi.spyOn(list, 'getBoundingClientRect').mockImplementation(() => ({
            top: 120, bottom: 280, height: 160,
        } as DOMRect));
        Object.defineProperties(option, {
            offsetTop: { configurable: true, value: contentTop + 54 },
            offsetHeight: { configurable: true, value: 44 },
        });
        vi.spyOn(option, 'getBoundingClientRect').mockImplementation(() => ({
            top: 120 + contentTop - list.scrollTop,
            bottom: 164 + contentTop - list.scrollTop,
            height: 44,
        } as DOMRect));
        return list;
    }

    it('reveals the entire selected row when navigating upward in a scrolled list', () => {
        renderPalette();
        fireEvent.keyDown(searchInput(), { key: 'ArrowDown' });
        const option = screen.getAllByRole('option')[0];
        const list = mockListLayout(option, 80);
        list.scrollTop = 200;
        (Element.prototype as any).scrollIntoView.mockClear();

        fireEvent.keyDown(searchInput(), { key: 'ArrowUp' });

        expect(option.getAttribute('aria-selected')).toBe('true');
        expect(option.getBoundingClientRect().top).toBeGreaterThanOrEqual(list.getBoundingClientRect().top);
        expect(option.getBoundingClientRect().bottom).toBeLessThanOrEqual(list.getBoundingClientRect().bottom);
        expect((Element.prototype as any).scrollIntoView).not.toHaveBeenCalled();
    });

    it('scrolls only far enough to reveal the next row below the viewport', () => {
        renderPalette();
        const option = screen.getAllByRole('option')[1];
        const list = mockListLayout(option, 260);
        (Element.prototype as any).scrollIntoView.mockClear();

        fireEvent.keyDown(searchInput(), { key: 'ArrowDown' });

        expect(option.getAttribute('aria-selected')).toBe('true');
        expect(option.getBoundingClientRect().bottom).toBe(list.getBoundingClientRect().bottom);
        expect(option.getBoundingClientRect().top).toBeGreaterThanOrEqual(list.getBoundingClientRect().top);
        expect((Element.prototype as any).scrollIntoView).not.toHaveBeenCalled();
    });

  function mockPrimaryOffsetLayout(
    list: HTMLElement,
    option: HTMLElement,
    offsetTop: number,
    scale = 1,
  ) {
    Object.defineProperties(list, {
      clientHeight: { configurable: true, value: 160 },
      clientTop: { configurable: true, value: 0 },
    });
    Object.defineProperties(option, {
      offsetParent: { configurable: true, value: list },
      offsetTop: { configurable: true, value: offsetTop },
      offsetHeight: { configurable: true, value: 44 },
    });
    // Simulate CSS transform: scale(...) animation (e.g. zoom-in-95):
    // getBoundingClientRect() returns scaled coordinates while offsetTop/offsetHeight/clientHeight stay unscaled.
    vi.spyOn(list, 'getBoundingClientRect').mockImplementation(() => ({
      top: 120,
      bottom: 120 + 160 * scale,
      height: 160 * scale,
    } as DOMRect));
    vi.spyOn(option, 'getBoundingClientRect').mockImplementation(() => ({
      top: 120 + (offsetTop - list.scrollTop) * scale,
      bottom: 120 + (offsetTop + 44 - list.scrollTop) * scale,
      height: 44 * scale,
    } as DOMRect));
  }

  it('marks [role="listbox"] relative and uses exact unscaled offsetParent layout when scrolling down and up under CSS scale(0.96)', () => {
    renderPalette();
    const list = screen.getByRole('listbox');
    expect(list.className.split(/\s+/)).toContain('relative');

    const options = screen.getAllByRole('option');
    const firstOption = options[0];
    const secondOption = options[1];

    // Configure primary offsetParent === container layout with simulated zoom-in-95 transform: scale(0.96).
    // Under scale(0.96), fallback getBoundingClientRect() would miscompute scrollTop by (1 - 0.96) * delta.
    mockPrimaryOffsetLayout(list, secondOption, 260, 0.96);
    list.scrollTop = 0;
    const scrollIntoViewSpy = (
      Element.prototype as unknown as { scrollIntoView: ReturnType<typeof vi.fn> }
    ).scrollIntoView;
    scrollIntoViewSpy.mockClear();

    // Scroll down to option 1: itemBottom = 260 + 44 = 304, viewBottom = 160 -> exact scrollTop = 304 - 160 = 144
    fireEvent.keyDown(searchInput(), { key: 'ArrowDown' });
    expect(secondOption.getAttribute('aria-selected')).toBe('true');
    expect(list.scrollTop).toBe(144);
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();

    // Simulate scrolled past firstOption (offsetTop = 80) and navigate back up under scale(0.96)
    mockPrimaryOffsetLayout(list, firstOption, 80, 0.96);
    list.scrollTop = 200;

    // Scroll up to option 0: itemTop = 80 < viewTop (200) -> exact scrollTop = 80
    fireEvent.keyDown(searchInput(), { key: 'ArrowUp' });
    expect(firstOption.getAttribute('aria-selected')).toBe('true');
    expect(list.scrollTop).toBe(80);
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();
  });
});

// ── #49 — Recent must reflect the live campaign ─────────────────────────────

describe('wp-d-linking #49 — Recent list must drop deleted entities', () => {
    it('does not offer an entity that no longer exists in the campaign', () => {
        renderPalette({
            npcs: [],
            recentItems: [{ type: 'npc', id: 'npc-dead', name: 'Sera' }],
        });

        expect(screen.queryByText('Sera')).toBeNull();
        // Nothing recent survives ⇒ the empty-state copy is shown instead.
        expect(screen.queryByText(/No recent items/i)).not.toBeNull();
    });

    it('shows the current name for a renamed entity, not the stale snapshot', () => {
        renderPalette({
            npcs: [{ id: 'npc-1', name: 'Seraphine', description: '' }] as any,
            recentItems: [{ type: 'npc', id: 'npc-1', name: 'Sera' }],
        });

        expect(screen.queryByText('Seraphine')).not.toBeNull();
        expect(screen.queryByText('Sera')).toBeNull();
    });
});

// ── #58 — scene results must navigate to the scene ──────────────────────────

describe('wp-d-linking #58 — selecting a scene result opens that scene', () => {
    it('dispatches to onSelectScene instead of the parent adventure', () => {
        const handlers = renderPalette();

        fireEvent.change(searchInput(), { target: { value: 'Gatehouse Ambush' } });
        fireEvent.keyDown(searchInput(), { key: 'Enter' });

        expect(handlers.onSelectScene).toHaveBeenCalledWith('scene-7');
        expect(handlers.onSelectAdventure).not.toHaveBeenCalled();
        expect(handlers.onClose).toHaveBeenCalled();
    });
});

// ── #98 — combobox semantics + result-count announcement ────────────────────

describe('wp-d-linking #98 — palette results need listbox semantics', () => {
    it('marks the input as a combobox controlling a listbox of options', () => {
        renderPalette();
        fireEvent.change(searchInput(), { target: { value: 'Gatehouse' } });

        const input = searchInput();
        const listbox = screen.getByRole('listbox');

        expect(input.getAttribute('role')).toBe('combobox');
        expect(listbox.id).toBeTruthy();
        expect(input.getAttribute('aria-controls')).toBe(listbox.id);
        expect(input.getAttribute('aria-expanded')).toBe('true');

        const options = screen.getAllByRole('option');
        expect(options.length).toBeGreaterThan(0);

        const activeId = input.getAttribute('aria-activedescendant');
        expect(activeId).toBeTruthy();
        const active = document.getElementById(activeId!);
        expect(active).not.toBeNull();
        expect(active!.getAttribute('aria-selected')).toBe('true');
    });

    it('announces the result count in a polite live region', () => {
        renderPalette();
        fireEvent.change(searchInput(), { target: { value: 'Gatehouse' } });

        const live = document.querySelector('[aria-live="polite"]');
        expect(live).not.toBeNull();
        expect(live!.textContent).toMatch(/\d/);
    });
});

describe('document-scoped quick actions and search', () => {
  it('labels collection navigation honestly while create screens are an explicit follow-on action', () => {
    const handlers = renderPalette();
    const browse = screen.getByRole('option', { name: /Browse NPCs.*Find or create characters/i });
    fireEvent.click(browse);
    expect(handlers.onNavigateTo).toHaveBeenCalledWith('npcs');
    expect(handlers.onClose).toHaveBeenCalled();
  });

  it('matches a late trait and full scene GM notes, beyond each shortened preview', () => {
        renderPalette({
            npcs: [{ id: 'npc-long', name: 'Seren Vale', description: 'A traveller.', traits: `Quiet and kind. ${'Keeps a journal. '.repeat(12)}late-trait-token` }] as any,
            adventures: [{ ...adventure, scenes: [{ ...scene, gmNotes: `${'Quiet harbour. '.repeat(12)}late-scene-token` }] }] as any,
        });
        fireEvent.change(searchInput(), { target: { value: 'late-trait-token' } });
        expect(screen.getByRole('option', { name: /Seren Vale/ })).toBeTruthy();
        fireEvent.change(searchInput(), { target: { value: 'late-scene-token' } });
        expect(screen.getByRole('option', { name: /The Gatehouse Ambush/ })).toBeTruthy();
    });
});

// ── #99 — scenes are blue, from ENTITY_TYPE_CONFIG ──────────────────────────

describe('wp-d-linking #99 — scene colour comes from ENTITY_TYPE_CONFIG', () => {
    it('registers scene in the central entity config as blue', () => {
        expect(ENTITY_TYPE_CONFIG.scene).toBeDefined();
        expect(ENTITY_TYPE_CONFIG.scene.color).toBe('blue');
    });

    it('renders the Scene badge in blue, never red', () => {
        renderPalette();
        fireEvent.change(searchInput(), { target: { value: 'Gatehouse' } });

        const badge = screen.getByText('Scene');
        expect(badge.className).not.toMatch(/red/);
        expect(badge.className).toMatch(/blue/);
    });

    // Pins the actual contract: the badge must be DERIVED from
    // ENTITY_TYPE_CONFIG.scene at render time (via makePaletteConfig), not a
    // second hand-synced literal that merely happens to also say "blue"
    // today. If CommandPalette still hardcoded its own colour, changing the
    // config here would have no effect on the rendered badge.
    it('re-colours the badge when ENTITY_TYPE_CONFIG.scene changes, proving no hardcoded literal remains', async () => {
        vi.resetModules();
        vi.doMock('../../utils/entityUtils', async () => {
            const actual = await vi.importActual<typeof import('../../utils/entityUtils')>('../../utils/entityUtils');
            return {
                ...actual,
                ENTITY_TYPE_CONFIG: {
                    ...actual.ENTITY_TYPE_CONFIG,
                    scene: { ...actual.ENTITY_TYPE_CONFIG.scene, color: 'pink' },
                },
            };
        });

        try {
            const { CommandPalette: PatchedPalette } = await import('../../components/common/CommandPalette');
            render(
                <PatchedPalette
                    isOpen
                    npcs={[]}
                    locations={[]}
                    factions={[]}
                    items={[]}
                    adventures={[adventure] as any}
                    articles={[]}
                    sessionLogs={[]}
                    plots={[]}
                    playerCharacters={[]}
                    recentItems={[]}
                    {...(makeHandlers() as any)}
                />,
            );
            fireEvent.change(searchInput(), { target: { value: 'Gatehouse' } });

            const badge = screen.getByText('Scene');
            expect(badge.className).toMatch(/pink/);
            expect(badge.className).not.toMatch(/blue/);
        } finally {
            vi.doUnmock('../../utils/entityUtils');
            vi.resetModules();
        }
    });
});
