import React, { useId, useMemo, useState } from 'react';
import { Button } from '@/components/common/Button';
import { Icons } from '@/components/common/Icons';
import { LINK_CONFIDENCE_THRESHOLD } from '@/components/common/linkSuggestions';
import { inputBaseClasses } from '@/components/common/Textarea';
import { getMatchingEngine } from '@/services/linking/engineRegistry';
import { expandAmbiguousMatch } from '@/services/linking/matchingEngine';
import { sceneLinkRecords, type SceneLinkRoster } from '@/services/linking/sceneLinks';
import type { AdventureForBatchAdd, Scene } from '@/types';

type SceneLinks = Pick<Scene, 'npcIds' | 'locationId' | 'mentionedEntityIds'>;

interface SceneLinkReviewProps {
  scene: AdventureForBatchAdd['scenes'][number];
  roster: SceneLinkRoster;
  onChange: (links: SceneLinks) => void;
}

/** A roster longer than this lists only its linked and suggested names, with a search for the rest. */
const SEARCHABLE_ABOVE = 10;

function choices(roster: SceneLinkRoster) {
  const labels = {
    npc: 'NPC', location: 'Location', faction: 'Faction', item: 'Item', plot: 'Plot',
    article: 'Article', adventure: 'Adventure', secret: 'Secret', 'player-character': 'Player character',
  };
  const records = sceneLinkRecords(roster).map(row => ({ ...row, type: labels[row.type] }));
  const names = new Map<string, number>();
  const ids = new Map<string, number>();
  return records.map(({ id, ...record }) => {
    const key = record.name.trim().toLowerCase();
    const order = (names.get(key) ?? 0) + 1;
    names.set(key, order);
    ids.set(id, (ids.get(id) ?? 0) + 1);
    // Imported records can share an id across collections. Keep the type for
    // matching and for cast/place edits. A bare mention cannot express it.
    return { ...record, id: record.type + ':' + id, recordId: id, key, order };
  }).map(record => ({
    ...record,
    sharedId: ids.get(record.recordId)! > 1,
    label: (record.name.trim() || 'Unnamed ' + record.type)
      + (names.get(record.key)! > 1 ? ' #' + record.order : ''),
  })).filter(o => !o.sharedId || o.type === 'NPC' || o.type === 'Location');
}

type Choice = ReturnType<typeof choices>[number];

type DraftScene = SceneLinkReviewProps['scene'];

function roleOf(scene: DraftScene, option: Choice) {
  if (option.type === 'Location' && option.recordId === scene.locationId) return 'location';
  if (option.type === 'NPC' && scene.npcIds?.includes(option.recordId)) return 'cast';
  if (!option.sharedId && scene.mentionedEntityIds?.includes(option.recordId)) return 'mention';
  return 'none';
}

function withMember(ids: string[], id: string, include: boolean) {
  if (!include) return ids.filter(other => other !== id);
  return ids.includes(id) ? ids : [...ids, id];
}

function placeWithRole(locationId: string | undefined, id: string, role: string) {
  if (role === 'location') return id;
  return locationId === id ? undefined : locationId;
}

function withRole(scene: DraftScene, { type, recordId: id, sharedId }: Choice, role: string): SceneLinks {
  const { npcIds = [], locationId, mentionedEntityIds = [] } = scene;
  const mentions = sharedId ? mentionedEntityIds : withMember(mentionedEntityIds, id, role === 'mention');
  return {
    npcIds: type === 'NPC' ? withMember(npcIds, id, role === 'cast') : npcIds,
    locationId: type === 'Location' ? placeWithRole(locationId, id, role) : locationId,
    mentionedEntityIds: mentions.length ? mentions : undefined,
  };
}

/** How the scene's prose names a record: whether another record shares the name, and the best score of its matches. */
interface NameMatch {
  ambiguous: boolean;
  confidence: number;
}

type Row = Choice & NameMatch & { role: ReturnType<typeof roleOf>; suggested: boolean };

function findNameMatches(text: string, options: Choice[]) {
  const found = new Map<string, NameMatch>();
  for (const match of getMatchingEngine().findMatches(text, options).flatMap(expandAmbiguousMatch)) {
    const before = found.get(match.entityId);
    const ambiguous = Boolean(match.ambiguous || (match.candidates && match.candidates.length > 1));
    found.set(match.entityId, {
      ambiguous: ambiguous || Boolean(before?.ambiguous),
      confidence: Math.max(match.confidence, before?.confidence ?? 0),
    });
  }
  return found;
}

function reviewRows(scene: DraftScene, options: Choice[], matches: Map<string, NameMatch>): Row[] {
  return options.map(option => {
    const role = roleOf(scene, option);
    const match = matches.get(option.id);
    return {
      ...option, role,
      suggested: role === 'none' && match !== undefined,
      ambiguous: match?.ambiguous ?? false,
      confidence: match?.confidence ?? 0,
    };
  });
}

/**
 * A name the bulk action may link: the prose clearly means this one record. A shared name and an
 * ordinary word that is also a name stay with the GM.
 */
function isClearName(row: Row) {
  return row.suggested && !row.ambiguous && !row.sharedId && row.confidence >= LINK_CONFIDENCE_THRESHOLD;
}

/** Being named is all the prose proves. Who is on stage and where the scene happens stay per-row picks. */
function withMentions(scene: DraftScene, rows: Row[]): SceneLinks {
  return {
    npcIds: scene.npcIds ?? [],
    locationId: scene.locationId,
    mentionedEntityIds: [...new Set([...scene.mentionedEntityIds ?? [], ...rows.map(row => row.recordId)])],
  };
}

function linkSummary(rows: Row[]) {
  const names = (role: Row['role']) => rows.filter(o => o.role === role).map(o => o.label).join(', ');
  const location = names('location');
  const people = names('cast');
  const references = names('mention');
  const suggested = rows.filter(o => o.suggested);
  return [
    location && 'At ' + location, people && 'Cast · ' + people, references && 'Mentions · ' + references,
    suggested.length && suggested.length + (suggested.length === 1 ? ' suggestion' : ' suggestions'),
    suggested.some(o => o.ambiguous) && 'Check shared names',
  ].filter(Boolean).join(' / ');
}

function ChoiceLabel({ row }: { row: Row }) {
  const { ambiguous } = row;
  const showDescription = ambiguous || row.label !== row.name;
  return (
    <span className="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">
      <span className="text-slate-100">{row.label}</span>{' '}
      <span className="ml-1 text-slate-400">{row.type}</span>{' '}
      {ambiguous ? <span className="ml-2 text-amber-300">Ambiguous name</span>
        : row.suggested && <span className="ml-2 text-slate-300">Suggested</span>}
      {row.sharedId && <span className="block text-slate-400">Shared ID. Mention only is unavailable.</span>}
      {showDescription && row.description && (
        <span className="block text-slate-400">{row.description}</span>
      )}
    </span>
  );
}

type RowChange = (row: Row, role: string) => void;

function RoleField({ row, onChange }: { row: Row; onChange: RowChange }) {
  return (
    <label className="flex flex-wrap items-center justify-between gap-2">
      <ChoiceLabel row={row} />
      <select
        className={`${inputBaseClasses} max-w-full px-2 py-1.5 text-sm pointer-coarse:min-h-11`}
        value={row.role} onChange={e => onChange(row, e.target.value)}
      >
        <option value="none">No link</option>
        {row.type === 'NPC' && <option value="cast">In scene</option>}
        {row.type === 'Location' && <option value="location">Scene location</option>}
        {!row.sharedId && <option value="mention">Mention only</option>}
      </select>
    </label>
  );
}

function LinkClearNames({ count, hasSharedNames, onLink }: {
  count: number; hasSharedNames: boolean; onLink: () => void;
}) {
  if (count === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="secondary" size="sm" onClick={onLink}>
        <Icons.Check className="mr-1.5 size-3.5 text-amber-300" aria-hidden="true" />
        {count === 1 ? 'Link 1 clear name as a mention' : `Link ${count} clear names as mentions`}
      </Button>
      {hasSharedNames && (
        <span className="text-amber-200/90">
          Shared names stay unlinked until you choose.
        </span>
      )}
    </div>
  );
}

function SharedNames({ rows, onChange }: { rows: Row[]; onChange: RowChange }) {
  const headingId = useId();
  if (!rows.length) return null;
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="space-y-2 rounded-lg border border-amber-400/25 bg-amber-400/[0.05] p-2.5"
    >
      <div className="space-y-0.5">
        <p id={headingId} className="flex items-center gap-1.5 font-semibold text-amber-200">
          <Icons.AlertTriangle className="size-3.5 shrink-0 text-amber-300" aria-hidden="true" />
          Shared names — choose manually
        </p>
        <p className="text-slate-300">
          Multiple records share a name in this scene. Pick the right one or leave it unlinked.
        </p>
      </div>
      {rows.map(row => <RoleField key={row.id} row={row} onChange={onChange} />)}
    </div>
  );
}

function NameSearch({ query, onQuery }: { query: string; onQuery: (query: string) => void }) {
  return (
    <input
      type="search" aria-label="Find another name" placeholder="Find another name"
      value={query} onChange={e => onQuery(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Escape' && query) {
          e.preventDefault();
          onQuery('');
        }
      }}
      className={`${inputBaseClasses} w-full px-3 py-2 text-sm pointer-coarse:min-h-11`}
    />
  );
}

/** In a large campaign, start with the linked and suggested names. The rest are found by search. */
function visibleRows(rows: Row[], search: string) {
  if (rows.length <= SEARCHABLE_ABOVE) return rows;
  return rows.filter(row => row.role !== 'none' || row.suggested
    || (search && [row.name, ...row.aliases ?? []].some(name => name.toLowerCase().includes(search))));
}

interface OpenReviewProps {
  id: string;
  scene: DraftScene;
  rows: Row[];
  /** More than one place to choose from, so a new choice replaces the current one. */
  severalPlaces: boolean;
  query: string;
  onQuery: (query: string) => void;
  onChange: SceneLinkReviewProps['onChange'];
}

/** The open panel. It remembers which names the GM set to "No link", so the bulk action leaves them alone. */
function OpenReview({ id, scene, rows, severalPlaces, query, onQuery, onChange }: OpenReviewProps) {
  const [declined, setDeclined] = useState<readonly string[]>([]);
  const clearNames = rows.filter(row => isClearName(row) && !declined.includes(row.id));
  const search = query.trim().toLowerCase();
  const visible = visibleRows(rows, search);
  const isSharedName = (row: Row) => row.suggested && row.ambiguous;

  function chooseRole(row: Row, role: string) {
    setDeclined(prev => withMember([...prev], row.id, role === 'none'));
    onChange(withRole(scene, row, role));
  }

  return (
    <div id={id} className="space-y-2 py-1">
      <p className="text-slate-400">
        Use “Mention only” for names that come up in conversation or notes.
        {severalPlaces && ' Choosing a new location replaces the current one.'}
      </p>
      <LinkClearNames
        count={clearNames.length}
        hasSharedNames={rows.some(isSharedName)}
        onLink={() => onChange(withMentions(scene, clearNames))}
      />
      {rows.length > SEARCHABLE_ABOVE && <NameSearch query={query} onQuery={onQuery} />}
      <SharedNames rows={visible.filter(isSharedName)} onChange={chooseRole} />
      {visible.filter(row => !isSharedName(row)).map(row => (
        <RoleField key={row.id} row={row} onChange={chooseRole} />
      ))}
      {search && !visible.length && <p className="text-slate-400">No matching names.</p>}
    </div>
  );
}

/** Suggestions never change a scene until the GM acts. Clear names can be linked together as mentions. Casting a
 * person, choosing the location and picking between shared names are the GM's, one row at a time. */
export function SceneLinkReview({ scene, roster, onChange }: SceneLinkReviewProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const panelId = useId();
  const options = useMemo(() => choices(roster), [roster]);
  const text = [scene.title, scene.readAloudText, scene.gmNotes, scene.rewards].filter(Boolean).join('\n');
  const matches = useMemo(() => findNameMatches(text, options), [text, options]);

  if (!options.length) return null;
  const rows = reviewRows(scene, options, matches);
  const summary = linkSummary(rows);

  return (
    <div className="mt-1 min-w-0 text-xs leading-relaxed">
      <Button
        type="button" variant="ghost" size="sm"
        className="-ml-2 flex max-w-full items-start justify-start gap-1 whitespace-normal text-left"
        aria-expanded={open} aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        <Icons.ChevronRight className={`mt-0.5 size-3.5 shrink-0 ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="text-amber-300">Scene links <span className="sr-only">for {scene.title}</span></span>
          {summary && <span className="ml-1 font-normal text-slate-300">{' '}{summary}</span>}
        </span>
      </Button>
      {open && (
        <OpenReview
          id={panelId} scene={scene} rows={rows}
          severalPlaces={roster.locations.length > 1}
          query={query} onQuery={setQuery} onChange={onChange}
        />
      )}
    </div>
  );
}
