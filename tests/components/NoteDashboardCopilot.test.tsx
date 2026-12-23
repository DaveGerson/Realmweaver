// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as aiCore from '../../services/ai/core';
import { NoteDashboard } from '../../components/dashboards/NoteDashboard';
import type { Note, SessionLog } from '../../types/index';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_NOTES: Note[] = [
  {
    id: 'note-1',
    title: 'Vault Schematics Lead',
    content: 'The brass seal matches Captain Vane’s Harbor Watch commission.',
    tags: ['Lead', 'Harbor Watch'],
    createdAt: '2026-11-02T10:00:00.000Z',
    lastModified: '2026-11-03T12:00:00.000Z',
  },
];

const SAMPLE_LOGS: SessionLog[] = [
  {
    id: 'slog-1',
    title: 'Session 1: Sky-Rail Express',
    status: 'completed',
    sessionDate: '2026-11-01',
    plannedSceneIds: [],
    prepNotes: '',
    relatedPlotIds: [],
    runningNotes: 'Knight Rowan inspected the baggage car.',
    structuredNotes: [
      {
        id: 'sn-1',
        timestamp: '2026-11-01T20:15:00.000Z',
        content: 'Party learned: Torn vault schematics point toward Pier Four.',
        taggedEntityIds: [],
        type: 'discovery',
      },
      {
        id: 'sn-2',
        timestamp: '2026-11-01T20:30:00.000Z',
        content: 'Withdrawn rumor that was taken back.',
        taggedEntityIds: [],
        type: 'discovery-withdrawn',
      },
    ],
    encounterLog: [],
    recap: 'Knight Rowan boarded the Sky-Rail Express and met Captain Vane.',
    notableEvents: 'Recovered the brass anchor seal.',
    looseEnds: 'Meet Captain Vane at Pier Four before midnight.',
    playerRecap: 'You boarded the Sky-Rail Express at dawn.',
  },
];

describe('NoteDashboard Story Digest & Log Q&A Copilot', () => {
  it('summarizes and answers questions deterministically in mock mode and saves results as notes', async () => {
    const onNoteCreated = vi.fn();

    render(
      <NoteDashboard
        notes={SAMPLE_NOTES}
        sessionLogs={SAMPLE_LOGS}
        onNoteCreated={onNoteCreated}
        onSelectNote={vi.fn()}
        isMockMode
      />,
    );

    // Panel opens automatically when sessionLogs exist and counts non-withdrawn auto-notes
    expect(screen.getByText(/1 session log · 1 auto-notes · 1 note/i)).toBeTruthy();

    // Summarize recent logs & notes
    fireEvent.click(screen.getByRole('button', { name: 'Summarize' }));
    expect(
      (
        await screen.findAllByText(
          /Knight Rowan boarded the Sky-Rail Express and met Captain Vane/i,
        )
      ).length,
    ).toBeGreaterThanOrEqual(1);

    // Save digest as Note
    fireEvent.click(screen.getByRole('button', { name: 'Save as Note' }));
    expect(onNoteCreated).toHaveBeenCalledTimes(1);
    expect(onNoteCreated.mock.calls[0][0]).toMatchObject({
      title: 'Story Digest — Recent Sessions & Notes',
      tags: ['Summary', 'Copilot'],
    });
    expect(onNoteCreated.mock.calls[0][0].content).toContain('Pier Four');

    // Ask question across session logs & notes
    const input = screen.getByLabelText('Ask session logs and notes');
    fireEvent.change(input, { target: { value: 'Where do the vault schematics point?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(
      await screen.findByText(/Party learned: Torn vault schematics point toward Pier Four/i),
    ).toBeTruthy();

    const saveButtons = screen.getAllByRole('button', { name: 'Save as Note' });
    fireEvent.click(saveButtons[saveButtons.length - 1]);
    expect(onNoteCreated).toHaveBeenCalledTimes(2);
    expect(onNoteCreated.mock.calls[1][0].title).toContain(
      'Log Q&A: Where do the vault schematics point?',
    );
    expect(onNoteCreated.mock.calls[1][0].tags).toEqual(['Log Q&A', 'Copilot']);

    // Can collapse and re-open panel cleanly
    const toggle = screen.getByRole('button', { name: /Story Digest & Log Q&A/i });
    fireEvent.click(toggle);
    expect(screen.queryByRole('heading', { name: 'Campaign story digest' })).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByRole('heading', { name: 'Campaign story digest' })).toBeTruthy();
  });

  it('calls generateWithSchema on the lite (gemini-flash-latest) tier when not in mock mode', async () => {
    const spy = vi.spyOn(aiCore, 'generateWithSchema').mockImplementation(
      async (_prompt, schema: { properties?: Record<string, unknown> }) => {
        if (schema.properties && 'activeThreads' in schema.properties) {
          return {
            summary: 'AI Digest: Knight Rowan secured the Sky-Rail Express cargo.',
            highlights: ['Captain Vane allied with the party.'],
            activeThreads: ['Rendezvous at Pier Four'],
          };
        }
        return {
          answer: 'Captain Vane commissioned the Harbor Watch patrol at Pier Four.',
          citations: [
            {
              source: 'session-recap',
              label: 'Session 1: Sky-Rail Express',
              sessionDate: '2026-11-01',
              snippet: 'Knight Rowan boarded the Sky-Rail Express and met Captain Vane.',
            },
          ],
        };
      },
    );

    render(
      <NoteDashboard
        notes={SAMPLE_NOTES}
        sessionLogs={SAMPLE_LOGS}
        onNoteCreated={vi.fn()}
        onSelectNote={vi.fn()}
        isMockMode={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'All campaign logs & notes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Summarize' }));
    expect(
      await screen.findByText('AI Digest: Knight Rowan secured the Sky-Rail Express cargo.'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'What loose ends are still open?' }));
    expect(
      await screen.findByText('Captain Vane commissioned the Harbor Watch patrol at Pier Four.'),
    ).toBeTruthy();

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    // 5th argument (index 4) is modelName -> 'lite' (Hydrogen tier, never Carbon)
    expect(spy.mock.calls[0][4]).toBe('lite');
    expect(spy.mock.calls[1][4]).toBe('lite');
  });
});
