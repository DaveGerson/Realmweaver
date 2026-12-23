// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import type { Article, Campaign } from '../../types/index';
import {
  extractCitedLoreCandidates,
  verifyCandidateSourceBinding,
} from '../../utils/citedLoreExtractor';

vi.mock('../../services/aiService', () => ({
  generateEnhancedText: vi.fn(),
}));

const updateArticleMock = vi.fn();
const storeState = {
  campaigns: [],
  activeCampaignId: null,
  saveStatus: 'idle',
  lastSavedAt: null,
  appStatus: 'editing',
};

vi.mock('../../services/campaignService', () => ({
  campaignService: {
    subscribe: () => () => {},
    getState: () => storeState,
    getActiveCampaign: () => undefined,
    updateArticle: (...args: unknown[]) => updateArticleMock(...args),
    updateNpc: vi.fn(),
    updateLocation: vi.fn(),
  },
}));

const { ArticleEditor } = await import('../../components/editors/ArticleEditor');
const { ConfirmDialogProvider } = await import('../../hooks/useConfirmDialog');

afterEach(() => {
  cleanup();
  updateArticleMock.mockReset();
});

const brasswaterCampaign: Campaign = {
  id: 'camp-brasswater',
  title: 'Chronicles of Brasswater',
  settingType: 'custom',
  setting: 'A harbor city of bells and broken promises.',
  articles: [],
  adventures: [],
  npcs: [
    {
      id: 'npc-vale',
      name: 'Magistrate Vale',
      description: 'City magistrate of Brasswater',
      traits: '',
      backstory: '',
      motivations: '',
      secrets: '',
      stats: '',
      exampleQuote: '',
      knowsPlayerHistory: [],
      relationships: [],
      history: [],
    },
    {
      id: 'npc-aldric',
      name: 'Aldric Vane',
      description: 'Master bellfounder',
      traits: '',
      backstory: '',
      motivations: '',
      secrets: '',
      stats: '',
      exampleQuote: '',
      knowsPlayerHistory: [],
      relationships: [],
      history: [],
    },
  ],
  locations: [
    {
      id: 'loc-brasswater',
      name: 'Brasswater',
      description: 'Flooded harbor city',
      secrets: '',
      subLocationIds: [],
      connections: [],
      history: [],
    },
    {
      id: 'loc-belltower',
      name: 'Bell Tower',
      description: 'The old harbor bell tower',
      secrets: '',
      subLocationIds: [],
      connections: [],
      history: [],
    },
  ],
  factions: [
    {
      id: 'fac-bellkeepers',
      name: 'The Bellkeepers',
      description: 'Wardens of the drowned bells',
      goals: '',
      alignment: '',
      resources: '',
      influence: '',
      memberIds: [],
    },
  ],
  items: [
    {
      id: 'item-bells',
      name: 'Drowned Bells',
      description: 'Bells that ring for broken promises',
      rarity: 'rare',
      properties: '',
    },
  ],
  sessionLogs: [],
  playerCharacters: [],
  plots: [],
  notes: [],
  secrets: [],
};

const samplePassage = [
  'The Bellkeepers control the Bell Tower in Brasswater.',
  'Aldric Vane forged the Drowned Bells.',
  'According to the guild chronicle, the Bellkeepers saved Brasswater during the great storm.',
  'Survivors claim the Bellkeepers caused the flood in Brasswater.',
  'Because Magistrate Vale funds the Bellkeepers, he is likely allied with the Bellkeepers.',
].join('\n\n');

const sampleArticle: Article = {
  id: 'art-flood',
  title: 'Bells of the Old Flood',
  category: 'history',
  content: samplePassage,
  subArticleIds: [],
  relatedEntityIds: [],
  mentionedEntityIds: [],
};

describe('Wave 3B (P07 & P04) — Prose-First Cited Lore Extraction & Source-Bound Review', () => {
  describe('extractCitedLoreCandidates', () => {
    it('extracts extracted, reported (opposing accounts), and inferred candidates with exact offset/excerpt bindings', () => {
      const candidates = extractCitedLoreCandidates(sampleArticle, brasswaterCampaign);

      expect(candidates.length).toBeGreaterThanOrEqual(5);

      // Every candidate must have an exact slice binding into sampleArticle.content
      for (const candidate of candidates) {
        const { startOffset, endOffset, excerpt, articleId, sourceFingerprint } = candidate.sourceBinding;
        expect(articleId).toBe('art-flood');
        expect(sourceFingerprint).toMatch(/^fnv1a:[0-9a-f]{16}$/);
        expect(sampleArticle.content.slice(startOffset, endOffset)).toBe(excerpt);
      }

      // 1. Direct factual extraction: The Bellkeepers CONTROLS Bell Tower & CREATOR_OF Drowned Bells
      const controlsTower = candidates.find(
        c =>
          c.subjectId === 'fac-bellkeepers' &&
          c.predicate === 'CONTROLS' &&
          c.objectId === 'loc-belltower',
      );
      expect(controlsTower).toBeDefined();
      expect(controlsTower?.derivationKind).toBe('extracted');
      expect(controlsTower?.sourceBinding.excerpt).toBe(
        'The Bellkeepers control the Bell Tower in Brasswater.',
      );

      const locatedInBrasswater = candidates.find(
        c =>
          c.subjectId === 'loc-belltower' &&
          c.predicate === 'LOCATED_IN' &&
          c.objectId === 'loc-brasswater',
      );
      expect(locatedInBrasswater).toBeDefined();
      expect(locatedInBrasswater?.derivationKind).toBe('extracted');

      const creatorBells = candidates.find(
        c =>
          c.subjectId === 'npc-aldric' &&
          c.predicate === 'CREATOR_OF' &&
          c.objectId === 'item-bells',
      );
      expect(creatorBells).toBeDefined();
      expect(creatorBells?.derivationKind).toBe('extracted');
      expect(creatorBells?.sourceBinding.excerpt).toBe('Aldric Vane forged the Drowned Bells.');

      // 2. Opposing reported accounts (P04): guild chronicle (ALLIED_WITH) vs survivor claim (OPPOSES)
      const chronicleReport = candidates.find(
        c =>
          c.subjectId === 'fac-bellkeepers' &&
          c.predicate === 'ALLIED_WITH' &&
          c.objectId === 'loc-brasswater' &&
          c.derivationKind === 'reported',
      );
      expect(chronicleReport).toBeDefined();
      expect(chronicleReport?.sourceBinding.excerpt).toBe(
        'According to the guild chronicle, the Bellkeepers saved Brasswater during the great storm.',
      );

      const survivorReport = candidates.find(
        c =>
          c.subjectId === 'fac-bellkeepers' &&
          c.predicate === 'OPPOSES' &&
          c.objectId === 'loc-brasswater' &&
          c.derivationKind === 'reported',
      );
      expect(survivorReport).toBeDefined();
      expect(survivorReport?.sourceBinding.excerpt).toBe(
        'Survivors claim the Bellkeepers caused the flood in Brasswater.',
      );

      // 3. Inferred candidate: Magistrate Vale ALLIED_WITH The Bellkeepers
      const inferredVale = candidates.find(
        c =>
          c.subjectId === 'npc-vale' &&
          c.objectId === 'fac-bellkeepers' &&
          c.derivationKind === 'inferred',
      );
      expect(inferredVale).toBeDefined();
      expect(inferredVale?.predicate).toBe('ALLIED_WITH');
      expect(inferredVale?.sourceBinding.excerpt).toBe(
        'Because Magistrate Vale funds the Bellkeepers, he is likely allied with the Bellkeepers.',
      );
    });
  });

  describe('verifyCandidateSourceBinding', () => {
    it('detects exact, relocated, and stale bindings as article prose changes', () => {
      const candidates = extractCitedLoreCandidates(sampleArticle, brasswaterCampaign);
      const survivorCandidate = candidates.find(
        c => c.predicate === 'OPPOSES' && c.derivationKind === 'reported',
      )!;
      expect(survivorCandidate).toBeDefined();

      // Unchanged content -> exact
      const exactResult = verifyCandidateSourceBinding(survivorCandidate, sampleArticle.content);
      expect(exactResult).toEqual({
        status: 'exact',
        currentOffset: survivorCandidate.sourceBinding.startOffset,
      });

      // Preface added before the passage -> relocated with updated currentOffset
      const prefix = 'Archivist preface: copied from the harbor vault.\n\n';
      const relocatedContent = prefix + sampleArticle.content;
      const relocatedResult = verifyCandidateSourceBinding(survivorCandidate, relocatedContent);
      expect(relocatedResult).toEqual({
        status: 'relocated',
        currentOffset: survivorCandidate.sourceBinding.startOffset + prefix.length,
      });

      // Passage wording itself edited -> stale
      const staleContent = sampleArticle.content.replace(
        'Survivors claim the Bellkeepers caused the flood in Brasswater.',
        'Survivors now say the sea wall collapsed on its own.',
      );
      const staleResult = verifyCandidateSourceBinding(survivorCandidate, staleContent);
      expect(staleResult).toEqual({ status: 'stale' });
    });
  });

  describe('ArticleEditor "Cited Facts" Review Drawer', () => {
    it('opens the Cited Facts dialog, renders provenance & source-binding badges, filters candidates, and accepts claims with undo recovery', () => {
      const onUpdate = vi.fn();

      const { rerender } = render(
        <ConfirmDialogProvider>
          <ArticleEditor
            article={sampleArticle}
            allArticles={[sampleArticle]}
            campaign={brasswaterCampaign}
            onUpdate={onUpdate}
            onDelete={() => {}}
            isMockMode
          />
        </ConfirmDialogProvider>,
      );

      // Open the Cited Facts modal from the ArticleEditor header
      const openButton = screen.getByRole('button', { name: /Cited Facts/i });
      fireEvent.click(openButton);

      const dialog = screen.getByRole('dialog', { name: /Cited Facts/i });
      expect(dialog).toBeTruthy();

      // Verify provenance badges and quoted excerpts are shown
      expect(within(dialog).getAllByText('Extracted').length).toBeGreaterThan(0);
      expect(within(dialog).getAllByText('Reported / Disputed').length).toBeGreaterThan(0);
      expect(within(dialog).getAllByText('Inferred').length).toBeGreaterThan(0);
      expect(within(dialog).getAllByText('Bound to passage').length).toBeGreaterThan(0);

      expect(
        within(dialog).getByText(/According to the guild chronicle, the Bellkeepers saved Brasswater/i),
      ).toBeTruthy();
      expect(
        within(dialog).getByText(/Survivors claim the Bellkeepers caused the flood in Brasswater/i),
      ).toBeTruthy();

      // Filter by "Reported / Disputed" chip
      const reportedChip = within(dialog).getByRole('button', { name: /Reported \/ Disputed \(/i });
      fireEvent.click(reportedChip);
      expect(within(dialog).queryByText(/Aldric Vane forged the Drowned Bells/i)).toBeNull();
      expect(
        within(dialog).getByText(/Survivors claim the Bellkeepers caused the flood in Brasswater/i),
      ).toBeTruthy();

      // Switch back to All and select a specific candidate to accept
      const allChip = within(dialog).getByRole('button', { name: /^All \(/i });
      fireEvent.click(allChip);

      const aldricCheckbox = within(dialog).getByRole('checkbox', {
        name: /Select Aldric Vane created Drowned Bells/i,
      });
      fireEvent.click(aldricCheckbox);

      const acceptButton = within(dialog).getByRole('button', {
        name: /Accept into article connections/i,
      });
      fireEvent.click(acceptButton);

      // Verify relatedEntityIds updated with Aldric Vane (npc-aldric) and Drowned Bells (item-bells)
      expect(onUpdate).toHaveBeenCalledWith('art-flood', {
        relatedEntityIds: expect.arrayContaining(['npc-aldric', 'item-bells']),
      });
      expect(updateArticleMock).toHaveBeenCalledWith('art-flood', {
        relatedEntityIds: expect.arrayContaining(['npc-aldric', 'item-bells']),
      });

      // Verify recovery receipt banner is displayed and supports Undo acceptance
      const receiptBanner = within(dialog).getByTestId('cited-lore-receipt');
      expect(receiptBanner.textContent).toMatch(/Accepted 1 cited claim into article connections/i);

      const undoButton = within(receiptBanner).getByRole('button', { name: /Undo acceptance/i });
      fireEvent.click(undoButton);

      expect(onUpdate).toHaveBeenLastCalledWith('art-flood', {
        relatedEntityIds: [],
      });

      // Simulate editing the article passage and verify source-binding drift badge ("Passage edited — review source")
      const editedArticle: Article = {
        ...sampleArticle,
        content: sampleArticle.content.replace(
          'Aldric Vane forged the Drowned Bells.',
          'The bells were cast before the founding of the city.',
        ),
      };

      rerender(
        <ConfirmDialogProvider>
          <ArticleEditor
            article={editedArticle}
            allArticles={[editedArticle]}
            campaign={brasswaterCampaign}
            onUpdate={onUpdate}
            onDelete={() => {}}
            isMockMode
          />
        </ConfirmDialogProvider>,
      );

      expect(within(dialog).getAllByText('Passage edited — review source').length).toBeGreaterThan(0);
    });
  });
});
