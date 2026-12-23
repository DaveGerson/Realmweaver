/**
 * The Prep Document as a page to read: the same Markdown that Copy gives, drawn. Open it when something a GM wrote is
 * missing from the page, or a mark such as `[!note]` shows on it.
 */
import React, { useId, useMemo } from 'react';
import { twMerge } from 'tailwind-merge';

/** A callout of the document (`>[!note] Title`), with its lines and the callouts inside it. */
interface Block {
  mark: string;
  title: string;
  parts: Part[];
}

type Part = string | Block;

/** Only the marks the document writes itself; any other bracket a GM typed is theirs. */
const CALLOUT = /^((?:> )*)>\[!(note|quote|npc|secret|skillcheck|reward|combat)\] (.*)$/;

/**
 * The document's parts in order. A line belongs to the callout it stands in and loses that callout's own marks and no
 * more, so a line the GM began with ">" still begins with it.
 */
function readParts(markdown: string): Part[] {
  const page: Part[] = [];
  let open: Block[] = [];
  for (const line of markdown.split('\n')) {
    const callout = CALLOUT.exec(line);
    if (callout) {
      open = open.slice(0, callout[1].length / 2);
      const block: Block = { mark: callout[2], title: callout[3], parts: [] };
      (open.at(-1)?.parts ?? page).push(block);
      open.push(block);
    } else {
      if (!line.startsWith('> '.repeat(open.length))) open = [];
      (open.at(-1)?.parts ?? page).push(line.slice(2 * open.length));
    }
  }
  return page;
}

/** A line with its **bold** words bold. Everything is placed as text, never as HTML. */
const Words = ({ text }: { text: string }) => (
  <>
    {text.split(/\*\*(\S|\S.*?\S)\*\*/).map((words, index) => (
      index % 2 === 1 ? <strong key={index} className="font-semibold text-slate-50">{words}</strong> : words
    ))}
  </>
);

/** The document's own headings, under the page's title. */
const HEADINGS = {
  '#': { Tag: 'h2', look: 'font-display text-[1.6rem] font-semibold leading-snug text-slate-50' },
  '##': { Tag: 'h3', look: 'pt-3 font-sans text-lg font-semibold text-amber-200' },
  '###': { Tag: 'h4', look: 'pt-1 font-serif text-lg font-semibold text-slate-50' },
} as const;

const RULE = /^(\*{3,}|-{3,})\s*$/;

function Line({ line, isTop }: { line: string; isTop: boolean }) {
  // A blank line is the GM's own pause between two thoughts.
  if (!line.trim()) return isTop ? null : <div aria-hidden="true" className="h-1" />;
  if (RULE.test(line)) return <hr className="border-white/10" />;
  const heading = isTop && /^(#{1,3}) (?:\[!scene\] )?(.*)$/.exec(line);
  if (heading) {
    const { Tag, look } = HEADINGS[heading[1] as keyof typeof HEADINGS];
    return <Tag className={twMerge('break-words', look)}>{heading[2]}</Tag>;
  }
  // "# 3 is trapped" is a sentence; "# The cellar" is a heading in the GM's notes.
  const own = /^#{1,6} +([^\d\s].*)$/.exec(line);
  return (
    <p className={twMerge('whitespace-pre-wrap break-words', own && 'font-semibold text-slate-100')}>
      <Words text={own ? own[1] : line} />
    </p>
  );
}

/** Parts in order, with list lines that follow each other in one list. */
function Parts({ parts, isTop = false }: { parts: Part[]; isTop?: boolean }) {
  const drawn: React.ReactNode[] = [];
  let items: string[] = [];
  const endList = () => {
    if (items.length === 0) return;
    drawn.push(
      <ul key={drawn.length} className="list-disc space-y-1 pl-5">
        {items.map((item, index) => <li key={index} className="break-words"><Words text={item} /></li>)}
      </ul>,
    );
    items = [];
  };
  for (const part of parts) {
    const item = typeof part === 'string' ? /^\s*[-*] +(\S.*)$/.exec(part) : null;
    if (item) {
      items.push(item[1]);
      continue;
    }
    endList();
    drawn.push(typeof part === 'string'
      ? <Line key={drawn.length} line={part} isTop={isTop} />
      : <Callout key={drawn.length} block={part} />);
  }
  endList();
  return <>{drawn}</>;
}

const PLAIN = 'border-l-2 border-white/10 pl-4';
/** How each kind stands apart. A secret has an edge all round, so it is never read out with the words beside it. */
const LOOKS: Record<string, string> = {
  quote: 'border-l-2 border-amber-300/40 pl-4',
  secret: 'rounded-lg border border-red-300/40 bg-red-400/[0.05] px-4 py-3',
};
const LABEL = 'font-sans text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400';
const LABELS: Record<string, string> = {
  npc: 'font-serif text-lg font-semibold text-slate-50',
  combat: 'font-serif text-lg font-semibold text-slate-50',
  secret: `${LABEL} text-red-200`,
};

function Callout({ block: { mark, title, parts } }: { block: Block }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className={twMerge('space-y-1.5', LOOKS[mark] ?? PLAIN)}>
      <p id={id} className={LABELS[mark] ?? LABEL}>{title}</p>
      <Parts parts={parts} />
    </div>
  );
}

/** The document, drawn. */
export function PrepDocumentPage({ markdown }: { markdown: string }) {
  const parts = useMemo(() => readParts(markdown), [markdown]);
  return (
    <article className="surface-inset space-y-4 rounded-xl px-4 py-5 font-serif text-[15px] leading-relaxed text-slate-200 sm:px-6">
      <Parts parts={parts} isTop />
    </article>
  );
}
