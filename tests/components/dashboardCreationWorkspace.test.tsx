// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DashboardFrame } from '../../components/dashboards/DashboardFrame';
import { DashboardCreateShortcut, useDashboardCreationWorkspace } from '../../components/common/DashboardCreationWorkspace';
import { NoteDashboard } from '../../components/dashboards/NoteDashboard';
import { PlotDashboard } from '../../components/dashboards/PlotDashboard';

afterEach(cleanup);

const Collection = () => {
  const [query, setQuery] = React.useState('');
  return (
    <section aria-label="NPC collection">
      <label>
        Search NPCs
        <input value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <p>Current filter: {query || 'all'}</p>
      <DashboardCreateShortcut label="Create your first NPC" />
    </section>
  );
};

const BusyCreator = () => {
  const workspace = useDashboardCreationWorkspace();
  return (
    <section data-creation-active-panel="true">
      <label>
        NPC name
        <input data-creation-first-field="true" />
      </label>
      <button type="button" onClick={() => workspace?.reportBusy(true)}>Start generation</button>
      <button type="button" onClick={() => workspace?.reportBusy(false)}>Cancel</button>
    </section>
  );
};

const renderDashboard = () => render(
  <DashboardFrame
    eyebrow="World"
    icon="NPCs"
    title="NPCs"
    description="The people in this world."
    createLabel="Create an NPC"
    list={<Collection />}
    create={<BusyCreator />}
  />,
);

describe('DashboardFrame creation workspace', () => {
  it('keeps the collection mounted and restores its query and focus on return', async () => {
    renderDashboard();
    const search = screen.getByRole('textbox', { name: 'Search NPCs' }) as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'harbour' } });
    expect(screen.getByText('Current filter: harbour')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Create an NPC' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'NPC name' })));
    expect(screen.queryByRole('textbox', { name: 'Search NPCs' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Back to NPCs' }));
    await waitFor(() => expect(screen.getByText('Current filter: harbour')).toBeTruthy());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Create an NPC' })));
    expect((screen.getByRole('textbox', { name: 'Search NPCs' }) as HTMLInputElement).value).toBe('harbour');
  });

  it('opens directly from an empty collection and keeps return unavailable until Cancel', async () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Create your first NPC' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'NPC name' })));

    fireEvent.click(screen.getByRole('button', { name: 'Start generation' }));
    const back = screen.getByRole('button', { name: 'Back to NPCs' }) as HTMLButtonElement;
    expect(back.disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toContain('Cancel it below');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(back.disabled).toBe(false));
    fireEvent.click(back);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create an NPC' })).toBeTruthy());
  });

  it('starts a long collection visit at the top of the workspace and restores its prior offset', async () => {
    render(
      <DashboardFrame
        eyebrow="World"
        icon="NPCs"
        title="NPCs"
        description="The people in this world."
        createLabel="Create an NPC"
        list={<><Collection /><div style={{ height: '3200px' }}>A long collection</div></>}
        create={<BusyCreator />}
      />,
    );
    const scroller = document.querySelector<HTMLElement>('[data-dashboard-scroll-container]');
    expect(scroller).toBeTruthy();
    scroller!.scrollTop = 1170;

    fireEvent.click(screen.getByRole('button', { name: 'Create an NPC' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'NPC name' })));
    expect(scroller!.scrollTop).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Back to NPCs' }));
    await waitFor(() => expect(scroller!.scrollTop).toBe(1170));
  });

  it('gives manual plot and note creators specific copy and opening focus', async () => {
    const onPlotCreated = vi.fn();
    const onNoteCreated = vi.fn();
    const plot = render(
      <PlotDashboard plots={[]} sessionLogs={[]} onPlotCreated={onPlotCreated} onSelectPlot={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start a plot arc' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Plot arc title' })));
    expect(screen.getByText(/name a storyline, mystery, or long-term goal/i)).toBeTruthy();
    plot.unmount();

    render(<NoteDashboard notes={[]} onNoteCreated={onNoteCreated} onSelectNote={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Jot down a note' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Note title' })));
    expect(screen.getByText(/capture a thought, ruling, reminder, or to-do/i)).toBeTruthy();
  });
});
