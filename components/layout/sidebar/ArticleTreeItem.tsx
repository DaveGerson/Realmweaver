
import React from 'react';
import { twMerge } from 'tailwind-merge';
import { Icons } from '@/components/common/Icons';
import type { Article } from '@/types/index';

interface ArticleTreeItemProps {
  article: Article;
  allArticles: Article[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  expandedArticles: Record<string, boolean>;
  toggleArticle: (id: string) => void;
}

export const ArticleTreeItem: React.FC<ArticleTreeItemProps> = ({
  article,
  allArticles,
  selectedId,
  onSelect,
  expandedArticles,
  toggleArticle,
}) => {
  const childArticles = allArticles.filter(a => a.parentArticleId === article.id);
  const isExpanded = !!expandedArticles[article.id];

  return (
    <div>
      <div className="flex items-center group">
        {/* Rows are 40px tall on touch (below md) and 30px on desktop; the
            chevron gets a full-height hit area rather than an 18px glyph. */}
        {childArticles.length > 0 ? (
          <button
            onClick={() => toggleArticle(article.id)}
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} sub-articles of ${article.title}`}
            className="flex h-10 w-8 flex-shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-white/[0.05] hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 md:h-[30px] md:w-6"
          >
            <Icons.ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-0' : '-rotate-90'}`} aria-hidden="true" />
          </button>
        ) : (
          <div className="w-8 flex-shrink-0 md:w-6" aria-hidden="true" /> // Placeholder for alignment
        )}
        <button
          onClick={() => onSelect(article.id)}
          aria-current={selectedId === article.id ? 'page' : undefined}
          className={twMerge(
            'flex min-h-[40px] min-w-0 flex-grow items-center truncate rounded-md px-2 py-1 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 md:min-h-[30px]',
            selectedId === article.id ? 'bg-amber-400/10 text-amber-100' : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
          )}
          title={article.title}
        >
          <Icons.BookCopy className="w-3.5 h-3.5 mr-2 flex-shrink-0 opacity-70" aria-hidden="true" />
          <span className="truncate">{article.title}</span>
        </button>
      </div>
      {isExpanded && childArticles.length > 0 && (
        <div className="pl-2 border-l border-white/[0.06] ml-4 mt-0.5 space-y-0.5 md:ml-3">
          {childArticles.map(child => (
            <ArticleTreeItem
              key={child.id}
              article={child}
              allArticles={allArticles}
              selectedId={selectedId}
              onSelect={onSelect}
              expandedArticles={expandedArticles}
              toggleArticle={toggleArticle}
            />
          ))}
        </div>
      )}
    </div>
  );
};
