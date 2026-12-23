
import React, { useMemo } from 'react';
import { useRovingTabIndex } from '../../hooks/useRovingTabIndex';
import { useIncrementalList } from '../../hooks/useIncrementalList';
import { IncrementalListFooter } from '../common/IncrementalListFooter';
import { useEntitySearch } from '@/hooks/useEntitySearch';
import type { Article, NPC, Location, Faction } from '../../types/index';
import { ArticleGenerator } from '../generators/ArticleGenerator';
import { EntityChatGenerator } from '../generators/EntityChatGenerator';
import { ArticleEditor } from '../editors/ArticleEditor';
import { Icons } from '../common/Icons';
import { inputBaseClasses } from '../common/Textarea';
import { EntityCreationPanel } from '../common/EntityCreationPanel';
import { DashboardCreateShortcut } from '../common/DashboardCreationWorkspace';
import { DashboardFrame } from './DashboardFrame';
import { createDefaultArticle } from '../../utils/entityUtils';

/** Returns a Tailwind color class for a completeness dot given a percentage 0-100. */
function completenessColor(pct: number): string {
  if (pct >= 67) return 'bg-green-500';
  if (pct >= 33) return 'bg-amber-500';
  return 'bg-red-500';
}

/** Key fields for Article completeness: title, content, category. */
function articleCompleteness(article: { title?: string; content?: string; category?: string }): number {
  const checks = [!!(article.title?.trim()), !!(article.content?.trim()), !!(article.category?.trim())];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

const ARTICLE_PROMPT_CHIPS = [
  'A historical event',
  'A deity profile',
  'A cultural tradition',
  'A magical phenomenon',
];

interface ArticleDashboardProps {
  articles: Article[];
  npcs?: NPC[];
  locations?: Location[];
  factions?: Faction[];
  onArticleCreated: (data: Omit<Article, 'id'>) => void;
  onSelectArticle: (id: string) => void;
  /** Opens where books and articles are attached. */
  onOpenSources?: () => void;
  isMockMode: boolean;
  isOfficialSetting?: boolean;
  campaignContext?: string;
}

export const ArticleDashboard: React.FC<ArticleDashboardProps> = ({ articles, npcs = [], locations = [], factions = [], onArticleCreated, onSelectArticle, isMockMode, isOfficialSetting, campaignContext }) => {
  // Normalize: article uses `title`, hook needs `name`
  const normalizedArticles = useMemo(
    () => articles.map(a => ({ ...a, name: a.title })),
    [articles],
  );

  const { filteredEntities: filteredNormalized, searchTerm, setSearchTerm } = useEntitySearch(
    normalizedArticles,
    ['name', 'aliases', 'content', 'category'],
  );

  // Re-associate back to originals by id for type safety
  const filteredArticles = useMemo(() => {
    const ids = new Set(filteredNormalized.map(a => a.id));
    return articles.filter(a => ids.has(a.id));
  }, [filteredNormalized, articles]);
  const incremental = useIncrementalList(filteredArticles, { resetKey: searchTerm });
  const { getRovingProps } = useRovingTabIndex({
    direction: 'both', columns: { base: 1, md: 2, xl: 3 },
    // N4: above ~100 cards the grid renders a growing prefix; let arrow /
    // End navigation reach past it (the window grows, then focus lands).
    itemCount: filteredArticles.length,
    onRequestIndex: incremental.ensureIndexVisible,
  });

  const handleArticleCreated = (data: any) => {
    const { id, ...articleData } = data;
    onArticleCreated({
      ...articleData,
      parentArticleId: undefined,
      subArticleIds: articleData.subArticleIds ?? [],
    });
  };

  return (
    <DashboardFrame
      eyebrow="World"
      icon="FileCode"
      title="Lorebook"
      description="The history, cosmology and common knowledge of your world, one article at a time."
      createLabel="Write a lore article"
      list={
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-2xl font-semibold font-serif text-slate-100">Lorebook Articles ({articles.length})</h2>
            <div className="relative w-full sm:max-w-xs">
              <Icons.Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search articles..."
                aria-label="Search articles"
                className={`${inputBaseClasses} w-full pl-9 pr-3 py-2 text-sm`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {incremental.visibleItems.map((article, index) => {
              const contentSnippet = article.content ? article.content.slice(0, 100) + (article.content.length > 100 ? '…' : '') : '';
              const categoryColors: Record<string, string> = {
                lore: 'bg-cyan-900/40 text-cyan-300 border-cyan-500/30',
                history: 'bg-amber-900/40 text-amber-300 border-amber-500/30',
                cosmology: 'bg-amber-900/40 text-amber-300 border-amber-500/30',
              };
              const categoryStyle = categoryColors[article.category] ?? 'bg-slate-700/60 text-slate-300 border-slate-600/30';
              const pct = articleCompleteness(article);
              return (
                <button
                  key={article.id}
                  onClick={() => onSelectArticle(article.id)}
                  className="card-parchment relative p-4 rounded-xl border border-white/[0.07] border-l-2 border-l-cyan-400/80 text-left shadow-card hover:-translate-y-0.5 hover:border-white/[0.12] hover:border-l-cyan-300 transition-all space-y-2"
                  {...getRovingProps(index)}
                >
                  <span className={`absolute top-2 right-2 w-1.5 h-1.5 rounded-full ${completenessColor(pct)}`} title={`${pct}% complete`} />
                  <div className="flex items-start justify-between gap-2 pr-4">
                    <h3 className="font-serif text-[17px] font-semibold text-cyan-200 leading-snug">{article.title}</h3>
                    <span className={`flex-shrink-0 text-[10px] border rounded-full px-2 py-0.5 capitalize ${categoryStyle}`}>
                      {article.category}
                    </span>
                  </div>
                  {contentSnippet && (
                    <p className="text-xs text-slate-400 leading-relaxed">{contentSnippet}</p>
                  )}
                </button>
              );
            })}
            {filteredArticles.length === 0 && articles.length > 0 && (
              <div className="md:col-span-2 xl:col-span-3 text-center py-10">
                <Icons.Search className="w-10 h-10 mx-auto mb-3 text-slate-700" />
                <p className="text-slate-400">No articles match "{searchTerm}"</p>
              </div>
            )}
            {articles.length === 0 && (
              <div className="md:col-span-2 xl:col-span-3 text-center py-16">
                <Icons.FileCode className="w-16 h-16 mx-auto mb-4 text-slate-700" aria-hidden="true" />
                <p className="text-lg font-serif text-slate-300 mb-2">No lore articles yet</p>
                <p className="text-sm text-slate-400">Write down the history and details people in this world know.</p>
                <DashboardCreateShortcut label="Write your first article" />
              </div>
            )}
          </div>
          <IncrementalListFooter
            hasMore={incremental.hasMore}
            remaining={incremental.remaining}
            visibleCount={incremental.visibleCount}
            totalCount={incremental.totalCount}
            showMore={incremental.showMore}
            sentinelRef={incremental.sentinelRef}
            noun="articles"
          />
        </div>
      }
      create={
        <EntityCreationPanel
          entityLabel="Lore Article"
          chatPanel={
            <EntityChatGenerator
              entityType="article"
              isMockMode={isMockMode}
              campaignContext={campaignContext}
              onEntityCreated={handleArticleCreated}
              initialData={createDefaultArticle()}
              promptChips={ARTICLE_PROMPT_CHIPS}
              renderPreview={(data, onUpdate) => (
                <ArticleEditor
                  isPreview
                  article={{ ...data, id: 'preview' }}
                  allArticles={articles}
                  allNpcs={npcs}
                  allLocations={locations}
                  allFactions={factions}
                  onUpdate={(_, updates) => onUpdate(updates)}
                  onDelete={() => {}}
                  isMockMode={isMockMode}
                />
              )}
            />
          }
          formPanel={
            <ArticleGenerator
              onArticleCreated={onArticleCreated}
              isMockMode={isMockMode}
              isOfficialSetting={isOfficialSetting}
              allArticles={articles}
              npcs={npcs}
              locations={locations}
              factions={factions}
              campaignContext={campaignContext}
            />
          }
        />
      }
    />
  );
};
