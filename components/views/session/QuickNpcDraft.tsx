/**
 * A person Quick NPC has drafted and not saved yet: what the GM reads before saving them, and the
 * form for changing them. Between the open lines and the fold, every text the draft holds is on
 * screen, so nothing reaches the record unseen. The fold reads the draft's own fields, so a new
 * one a generator sends shows up without a change here.
 */
import React, { useRef } from 'react';
import { twMerge } from 'tailwind-merge';
import type { NPC } from '@/types';
import { Button } from '@/components/common/Button';
import { Icons } from '@/components/common/Icons';
import { inputBaseClasses, textareaBaseClasses } from '@/components/common/Textarea';

/** A drafted person, before they have an id. */
export type NpcDraft = Omit<NPC, 'id' | 'factionId'>;

/** The folded fields' names, as the person's page has them, in the order the fold lists them. */
const FIELD_NAMES: Record<string, string> = {
  exampleQuote: 'Voice sample',
  backstory: 'Where they come from',
  secrets: 'Secrets',
  stats: 'Stats',
};

/** A field with no name above, in plain words: `placeOfBirth` reads "Place of birth". */
const plainName = (field: string): string => {
  const words = field.replace(/([A-Z])/g, ' $1').toLowerCase().trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const hasWords = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** The draft's text fields that `shown` does not already put on screen, named and in order. */
function otherFields(draft: NpcDraft, shown: readonly string[]): { field: string; name: string; words: string }[] {
  const values = draft as unknown as Record<string, unknown>;
  const fields = [...Object.keys(FIELD_NAMES), ...Object.keys(values).filter(field => !(field in FIELD_NAMES))];
  return fields.flatMap(field => {
    const words = values[field];
    if (shown.includes(field) || !hasWords(words)) return [];
    return [{ field, name: FIELD_NAMES[field] ?? plainName(field), words }];
  });
}

/** The draft's past, a line at a time, each with the draft as it would be without it. */
function pastLines(draft: NpcDraft): { words: string; without: NpcDraft }[] {
  const history = draft.history ?? [];
  const known = draft.knowsPlayerHistory ?? [];
  return [
    ...history.map(row => ({ words: row.summary, without: { ...draft, history: history.filter(each => each !== row) } })),
    ...known.map(row => ({ words: row.details, without: { ...draft, knowsPlayerHistory: known.filter(each => each !== row) } })),
  ].filter(line => hasWords(line.words));
}

const FOLD = 'group rounded-lg border border-white/[0.07] px-2.5';
const FOLD_HEADING = 'flex min-h-10 cursor-pointer items-center text-xs text-slate-400 hover:text-slate-200 ' +
  'rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70';
const NAME = 'block text-[11px] font-semibold text-slate-400';

/** The fold's heading, which opens and closes it. */
const FoldSummary: React.FC<{ headingRef?: React.Ref<HTMLElement> }> = ({ headingRef }) => (
  <summary ref={headingRef} className={FOLD_HEADING}>
    Also saved with them
    <Icons.ChevronDown className="ml-auto h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
  </summary>
);

/** A short line with its name in front, left out when there is nothing to say. */
const NamedLine: React.FC<{ name: string; words?: string }> = ({ name, words }) => hasWords(words)
  ? <p className="text-xs leading-relaxed text-slate-300"><span className="font-semibold text-slate-400">{name}</span> {words}</p>
  : null;

const READ_OPENLY = ['name', 'traits', 'description', 'exampleQuote', 'motivations', 'voiceNotes'];

/** The draft to read before saving: what their card on stage will show, then the rest in a fold. */
export const NpcDraftPreview: React.FC<{ draft: NpcDraft }> = ({ draft }) => {
  const others = otherFields(draft, READ_OPENLY);
  const past = pastLines(draft);
  return (
    <>
      <p className="font-serif text-base font-semibold leading-snug text-amber-200">{draft.name}</p>
      {draft.traits && <p className="text-xs italic leading-snug text-amber-100/80">{draft.traits}</p>}
      {draft.description && <p className="text-xs leading-relaxed text-slate-300">{draft.description}</p>}
      {draft.exampleQuote && <p className="font-serif text-xs italic leading-snug text-amber-100/70">"{draft.exampleQuote}"</p>}
      <NamedLine name="Wants" words={draft.motivations} />
      <NamedLine name="Sounds like" words={draft.voiceNotes} />
      {others.length + past.length > 0 && (
        <details className={FOLD}>
          <FoldSummary />
          <dl className="space-y-2 pb-2.5 text-xs leading-relaxed text-slate-300">
            {others.map(({ field, name, words }) => (
              <div key={field}><dt className={NAME}>{name}</dt><dd className="whitespace-pre-wrap">{words}</dd></div>
            ))}
            {past.length > 0 && (
              <div><dt className={NAME}>Past</dt>{past.map(({ words }, index) => <dd key={index} className="mt-1 first-of-type:mt-0">{words}</dd>)}</div>
            )}
          </dl>
        </details>
      )}
    </>
  );
};

const TEXT_BOX = twMerge(textareaBaseClasses, 'w-full px-3 py-2 text-xs');

/** A text box under its own name. */
const NamedBox: React.FC<{ name: string; value: string; onChange: (value: string) => void }> = ({ name, value, onChange }) => (
  <label className="block space-y-1">
    <span className={NAME}>{name}</span>
    <textarea value={value} onChange={e => onChange(e.target.value)} rows={3} className={TEXT_BOX} />
  </label>
);

const EDITED_OPENLY = ['name', 'traits', 'description', 'motivations', 'voiceNotes'];

interface NpcDraftFormProps {
  /** The draft as it was generated: it decides which boxes the fold holds, so one being emptied stays. */
  original: NpcDraft;
  draft: NpcDraft;
  onChange: (draft: NpcDraft) => void;
}

/** The draft to change before saving. What it holds is what is saved: a box left empty saves empty. */
export const NpcDraftForm: React.FC<NpcDraftFormProps> = ({ original, draft, onChange }) => {
  const foldHeading = useRef<HTMLElement>(null);
  const others = otherFields(original, EDITED_OPENLY);
  const set = (field: string) => (value: string) => onChange({ ...draft, [field]: value });
  const valueOf = (field: string): string => String((draft as unknown as Record<string, unknown>)[field] ?? '');
  const leaveOut = (without: NpcDraft) => {
    onChange(without);
    foldHeading.current?.focus();
  };
  return (
    <>
      <input
        type="text"
        value={draft.name}
        onChange={e => set('name')(e.target.value)}
        placeholder="Name"
        aria-label="NPC name"
        className={twMerge(inputBaseClasses, 'h-10 w-full px-3 font-serif text-sm')}
      />
      <textarea value={draft.traits} onChange={e => set('traits')(e.target.value)} placeholder="Traits" aria-label="NPC traits" rows={2} className={TEXT_BOX} />
      <textarea value={draft.description} onChange={e => set('description')(e.target.value)} placeholder="Description" aria-label="NPC description" rows={3} className={TEXT_BOX} />
      <NamedBox name="What they want" value={valueOf('motivations')} onChange={set('motivations')} />
      <NamedBox name="How they sound" value={valueOf('voiceNotes')} onChange={set('voiceNotes')} />
      {others.length + pastLines(original).length > 0 && (
        <details className={FOLD}>
          <FoldSummary headingRef={foldHeading} />
          <div className="space-y-2 pb-2.5">
            {others.map(({ field, name }) => <NamedBox key={field} name={name} value={valueOf(field)} onChange={set(field)} />)}
            <PastLines draft={draft} onLeaveOut={leaveOut} />
          </div>
        </details>
      )}
    </>
  );
};

/** The draft's past, each line with a button that leaves it out. */
const PastLines: React.FC<{ draft: NpcDraft; onLeaveOut: (without: NpcDraft) => void }> = ({ draft, onLeaveOut }) => {
  const lines = pastLines(draft);
  if (lines.length === 0) return null;
  return (
    <div>
      <p className={NAME}>Past</p>
      <ul>
        {lines.map(({ words, without }, index) => (
          <li key={index} className="flex items-start gap-1 text-xs leading-relaxed text-slate-300">
            <span className="min-w-0 flex-1 py-2.5">{words}</span>
            <Button variant="icon" size="sm" onClick={() => onLeaveOut(without)} aria-label={`Leave this out: ${words}`} title="Leave this out" className="h-10 w-10 flex-shrink-0">
              <Icons.X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
};
