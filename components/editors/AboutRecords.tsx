import React, { useMemo } from 'react';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { RecordPickerField } from '@/components/common/RecordPicker';
import { sceneLinkRecords, sceneMentionTargets, type SceneLinkRoster } from '@/services/linking/sceneLinks';

/** What an article can be about. No player characters: a world, which has none, can take the article up. */
export const ARTICLE_TIES: readonly QuickCardEntityType[] = ['npc', 'location', 'faction', 'item'];
/** What an arc can be about. */
export const PLOT_TIES: readonly QuickCardEntityType[] = [...ARTICLE_TIES, 'player-character'];

/**
 * "Who and what this is about": the records an article or a plot is tied to, by name. It shows and offers the given
 * kinds. A tie of another kind, or to a record that is gone, is not shown here and stays in `ids` untouched, because
 * `onToggle` names the one record that was pressed.
 */
export const AboutRecords: React.FC<{
  roster: SceneLinkRoster;
  kinds: readonly QuickCardEntityType[];
  ids: readonly string[] | undefined;
  onToggle: (id: string) => void;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
  empty: string;
}> = ({ roster, kinds, ids = [], onToggle, onNavigate, empty }) => {
  // A tie stores a bare id, so an id two records share names neither of them and is not offered.
  const records = useMemo(
    () => sceneMentionTargets(roster, sceneLinkRecords(roster).map(({ id }) => id)).filter(({ type }) => kinds.includes(type)),
    [roster, kinds],
  );
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
      <RecordPickerField
        heading="Who and what this is about"
        action="Add a tie"
        placeholder="Find by name..."
        records={records}
        isChosen={({ id }) => ids.includes(id)}
        onToggle={({ id }) => onToggle(id)}
        onNavigate={onNavigate}
        empty={empty}
      />
    </div>
  );
};
