// @vitest-environment jsdom
/**
 * Typed text reaches the store before the page goes away.
 *
 * The editors commit their text fields on blur (37 `onBlur={handleBlur}` fields and the
 * others), and closing or reloading the tab fires no blur. `campaignService.init()` blurs the
 * focused text field when the page is hidden or unloaded, before its own save flush, so the
 * field's own `onBlur` commits and the flush writes it out. The field gets its focus back when
 * the page is shown again.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const stored: Record<string, string> = {};
vi.stubGlobal('localStorage', {
  getItem: (key: string) => stored[key] ?? null,
  setItem: (key: string, value: string) => { stored[key] = value; },
  removeItem: (key: string) => { delete stored[key]; },
  clear: () => { for (const k in stored) delete stored[k]; },
  get length() { return Object.keys(stored).length; },
  key: (i: number) => Object.keys(stored)[i] ?? null,
});

const { createCampaignStore } = await import('../../services/campaignService');
type Store = ReturnType<typeof createCampaignStore>;

const CAMPAIGNS_KEY = 'realmweaver-campaigns';
const live: Store[] = [];

/** The editors' pattern: a local draft, committed to the store on blur. */
function SettingField({ service }: { service: Store }) {
  const [value, setValue] = useState(service.getActiveCampaign()?.setting ?? '');
  return (
    <textarea
      aria-label="Setting"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onBlur={(event) => service.updateCampaign({ setting: event.target.value })}
    />
  );
}

function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

async function openStore(): Promise<Store> {
  const service = createCampaignStore({ persist: true });
  live.push(service);
  await new Promise((resolve) => setTimeout(resolve, 0));
  service.createCampaign('Harbor Nights', 'A port city');
  service.flushPendingSave();
  return service;
}

function typeUnblurred(text: string): HTMLTextAreaElement {
  const field = screen.getByLabelText('Setting') as HTMLTextAreaElement;
  field.focus();
  fireEvent.change(field, { target: { value: text } });
  expect(document.activeElement).toBe(field);
  return field;
}

beforeEach(() => {
  for (const k in stored) delete stored[k];
});

afterEach(() => {
  cleanup();
  live.splice(0).forEach((service) => service.destroy());
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
});

describe('blur on hide', () => {
  it('pagehide commits a typed, unblurred field and writes it out', async () => {
    const service = await openStore();
    render(<SettingField service={service} />);
    typeUnblurred('Fog on the docks, and a bell no one rings.');

    act(() => { window.dispatchEvent(new Event('pagehide')); });

    expect(service.getActiveCampaign()?.setting).toBe('Fog on the docks, and a bell no one rings.');
    expect(stored[CAMPAIGNS_KEY]).toContain('Fog on the docks, and a bell no one rings.');
  });

  it('the page going hidden commits it too, and the field has its focus back when the page shows again', async () => {
    const service = await openStore();
    render(<SettingField service={service} />);
    const field = typeUnblurred('A lighthouse keeper who lies.');

    act(() => setVisibility('hidden'));

    expect(service.getActiveCampaign()?.setting).toBe('A lighthouse keeper who lies.');
    expect(stored[CAMPAIGNS_KEY]).toContain('A lighthouse keeper who lies.');
    expect(document.activeElement).not.toBe(field);

    act(() => setVisibility('visible'));
    expect(document.activeElement).toBe(field);
  });

  it('focus the GM moved elsewhere meanwhile is left where it is', async () => {
    const service = await openStore();
    render(
      <>
        <SettingField service={service} />
        <button type="button">Elsewhere</button>
      </>,
    );
    typeUnblurred('Smugglers under the fish market.');
    act(() => setVisibility('hidden'));
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    elsewhere.focus();

    act(() => setVisibility('visible'));
    expect(document.activeElement).toBe(elsewhere);
  });

  it('a focused button is not blurred: only fields that hold typed text', async () => {
    await openStore();
    render(<button type="button">Roll</button>);
    const button = screen.getByRole('button', { name: 'Roll' });
    button.focus();

    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(document.activeElement).toBe(button);
  });
});
