// @vitest-environment jsdom
/** A player uses an old nickname at the table: each list finds the record by it, and by nothing it does not say. */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ArticleDashboard } from '@/components/dashboards/ArticleDashboard';
import { FactionDashboard } from '@/components/dashboards/FactionDashboard';
import { ItemDashboard } from '@/components/dashboards/ItemDashboard';
import { LocationDashboard } from '@/components/dashboards/LocationDashboard';
import { NpcDashboard } from '@/components/dashboards/NpcDashboard';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { ToastProvider } from '@/hooks/useToast';
import { createDefaultArticle, createDefaultFaction, createDefaultItem, createDefaultLocation, createDefaultNpc } from '@/utils/entityUtils';
import { TEST_TIMEOUT } from '../../helpers/waits';

vi.setConfig({ testTimeout: TEST_TIMEOUT });
vi.mock('@/services/aiService', () => ({}));
afterEach(cleanup);

/** Two of a kind; only the first goes by the nickname too. */
const pair = <T extends object>(blank: T, nameKey: 'name' | 'title') => [
  { ...blank, id: 'known', [nameKey]: 'Ilsa’s own', aliases: ['Gullmother'] },
  { ...blank, id: 'other', [nameKey]: 'Somebody else’s' },
];
const add = vi.fn();

it.each([
  ['people', <NpcDashboard npcs={pair(createDefaultNpc(), 'name')} factions={[]} onNpcCreated={add} onSelectNpc={add} isMockMode />],
  ['places', <LocationDashboard locations={pair(createDefaultLocation(), 'name')} onLocationCreated={add} onSelectLocation={add} isMockMode />],
  ['factions', <FactionDashboard factions={pair(createDefaultFaction(), 'name')} npcs={[]} onFactionCreated={add} onSelectFaction={add} isMockMode />],
  ['items', <ItemDashboard items={pair(createDefaultItem(), 'name')} onItemCreated={add} onSelectItem={add} isMockMode />],
  ['articles', <ArticleDashboard articles={pair(createDefaultArticle(), 'title')} onArticleCreated={add} onSelectArticle={add} isMockMode />],
] as [string, React.ReactElement][])('the list of %s', (_kind, dashboard) => {
  render(<ToastProvider><ConfirmDialogProvider>{dashboard}</ConfirmDialogProvider></ToastProvider>);
  expect(screen.getByText('Somebody else’s')).toBeTruthy();
  fireEvent.change(screen.getByPlaceholderText(/^Search (NPCs|locations|factions|items|articles)/i), { target: { value: 'gullmother' } });
  expect(screen.getByText('Ilsa’s own')).toBeTruthy();
  expect(screen.queryByText('Somebody else’s')).toBeNull();
});
