// @vitest-environment jsdom
/** The export dialog counts every kind of record it is given, and says which pictures a file cannot hold. */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ExportModal, type ExportEntityCounts } from '../../components/dialogs/ExportModal';
import { ToastProvider } from '../../hooks/useToast';

afterEach(cleanup);

const NONE: ExportEntityCounts = {
  npcs: 0, locations: 0, factions: 0, items: 0, adventures: 0, articles: 0, sessionLogs: 0, plots: 0, playerCharacters: 0,
  secrets: 0, notes: 0, pictures: 0,
};

function said(over: Partial<ExportEntityCounts>): string {
  render(
    <ToastProvider>
      <ExportModal
        onClose={() => {}} onExportJson={() => ({ roundTripOk: true })} onExportObsidian={() => {}}
        campaignTitle="The Reed King" entityCounts={{ ...NONE, ...over }}
      />
    </ToastProvider>,
  );
  return screen.getByRole('dialog').textContent ?? '';
}

describe('ExportModal', () => {
  it('counts leads and notes with the rest', () => {
    const words = said({ secrets: 1, notes: 2 });
    expect(words).toMatch(/3 records/);
    expect(words).toMatch(/\b1 lead\b/);
    expect(words).toMatch(/\b2 notes\b/);
  });

  it('says how many pictures stay behind, and nothing when there are none', () => {
    expect(said({ npcs: 1, pictures: 2 })).toMatch(/\b2 pictures stay on this computer/);
    cleanup();
    expect(said({ npcs: 1 })).not.toMatch(/pictures? stays? on/);
  });
});
