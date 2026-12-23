// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TonightsTable } from '@/components/views/TonightsTable';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { ToastProvider } from '@/hooks/useToast';
import type { Campaign } from '@/types/index';
import { createDefaultNpc } from '@/utils/entityUtils';

const EMPTY = {
  id: 'bell', title: 'The Drowned Bell', setting: '', settingType: 'custom', npcs: [], locations: [], factions: [], items: [],
  articles: [], sessionLogs: [], playerCharacters: [], notes: [], secrets: [], adventures: [], plots: [],
} as unknown as Campaign;

const table = (campaign: Campaign, onDraftStarter?: () => void) => (
  <ToastProvider>
    <ConfirmDialogProvider>
      <TonightsTable campaign={campaign} onNavigate={() => {}} onGoLive={() => {}} onDraftStarter={onDraftStarter} />
    </ConfirmDialogProvider>
  </ToastProvider>
);
const offer = () => screen.queryByRole('button', { name: 'Draft a starting cast' });

afterEach(cleanup);

describe('Tonight’s Table on a campaign that is still empty', () => {
  it('offers the starter wizard until someone or somewhere exists', () => {
    const open = vi.fn();
    const { rerender } = render(table(EMPTY, open));
    fireEvent.click(offer()!);
    expect(open).toHaveBeenCalledOnce();
    rerender(table({ ...EMPTY, npcs: [createDefaultNpc()] }, open));
    expect(offer()).toBeNull();
  });

  it('offers nothing where there is no wizard to open, as in a world', () => {
    render(table(EMPTY));
    expect(offer()).toBeNull();
  });
});
