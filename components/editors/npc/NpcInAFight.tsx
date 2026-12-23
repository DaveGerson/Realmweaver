/**
 * "In a fight.": what a person's page says about fighting them. First the GM's own words (the
 * free-text `stats`), as a line like any other; under it the stored 5.5e stat block, read as
 * sentences, and the one action that has the AI build it from the person's notes. Building needs
 * a saved person, so a draft preview shows the block and offers no build.
 */
import React, { useEffect, useState } from 'react';
import { useKeepRecordLayout } from '@/components/common/RecordLayout';
import type { Campaign, NPC, StatBlock5e } from '@/types/index';
import { QuietLine, TextButton } from '@/components/common/page';
import { campaignService } from '@/services/campaignService';
import { generateNpcStatBlock } from '@/services/aiService';
import { useAiRequest } from '@/hooks/useAiRequest';
import { resolveNpcCombatStats } from '@/utils/npcCombatStats';
import { RecordTextLine } from '../record/RecordTextLine';
import { StatBlockEditor } from '../StatBlockEditor';
import { INLINE_ACTION } from '../record/recordStyles';
import type { RecordDraft } from '../record/useRecordDraft';
import { readPageStatBlock, statSentence } from './statBlock';

interface NpcInAFightProps {
  draft: RecordDraft<NPC>;
  campaign?: Campaign;
  /** A draft that is not saved yet: nothing to build from. */
  isDraftPreview: boolean;
  onUpdate: (id: string, changes: Partial<NPC>) => void;
  isMockMode: boolean;
  campaignContext?: string;
}

function buildError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'Couldn’t build a 5.5e stat block right now. Try again.';
}

function resolvedStatsSummary(npc: NPC): string {
  const resolved = resolveNpcCombatStats(npc);
  if (!resolved.isStructured) return '';
  const parts: string[] = [];
  if (resolved.creatureType) parts.push(resolved.creatureType);
  if (resolved.ac !== null) parts.push(`AC ${resolved.ac}`);
  if (resolved.hp !== null) parts.push(`HP ${resolved.hp}`);
  if (resolved.cr) parts.push(`CR ${resolved.cr}`);
  return parts.join(', ');
}

const FightStatSummary: React.FC<{
  view: ReturnType<typeof readPageStatBlock>;
  sentence: string;
  fallbackSummary: string;
}> = ({ view, sentence, fallbackSummary }) => {
  if (!view && !fallbackSummary) return null;
  return (
    <>
      {sentence && <p className="rw-body">{sentence}</p>}
      {view && view.abilities.length > 0 && (
        <p className="rw-body">
          {view.abilities.map((ability) => `${ability.name} ${ability.score} (${ability.modifier}${ability.save ? `, save ${ability.save}` : ''})`).join(', ')}.
        </p>
      )}
      {view &&
        view.groups.map((group) => (
          <div key={group.label} className="flex flex-col gap-1">
            <p className="rw-label">{group.label}</p>
            {group.items.map((item, index) => (
              <p key={`${item.name}-${index}`} className="rw-body">
                <span className="italic text-rw-soft">{item.name}.</span> {item.description}
              </p>
            ))}
          </div>
        ))}
    </>
  );
};

const FightActionsToolbar: React.FC<{
  isDraftPreview: boolean;
  isCreature: boolean;
  editorOpen: boolean;
  hasStatBlock: boolean;
  hasView: boolean;
  isLoading: boolean;
  hasCampaign: boolean;
  onToggleCreature: () => void;
  onToggleEditor: () => void;
  onBuild: () => void;
  onCancel: () => void;
}> = ({
  isDraftPreview,
  isCreature,
  editorOpen,
  hasStatBlock,
  hasView,
  isLoading,
  hasCampaign,
  onToggleCreature,
  onToggleEditor,
  onBuild,
  onCancel,
}) => {
  if (isDraftPreview) return null;
  const toggleText = editorOpen ? 'Hide stat block editor' : hasStatBlock ? 'Edit full stat block' : 'Create stat block';
  const buildText = hasView ? 'Build the 5.5e stat block again' : 'Build a 5.5e stat block from these notes';
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-pressed={isCreature}
        onClick={onToggleCreature}
        className={`${INLINE_ACTION} rounded border px-2 py-0.5 text-xs transition-colors ${
          isCreature ? 'border-amber-600/60 bg-amber-500/15 text-rw-ink font-medium' : 'border-rw-rule text-rw-soft hover:text-rw-ink'
        }`}
      >
        Creature record
      </button>
      <TextButton size="inline" underline className={INLINE_ACTION} onClick={onToggleEditor}>
        {toggleText}
      </TextButton>
      {isLoading ? (
        <QuietLine action={<TextButton size="inline" underline className={INLINE_ACTION} onClick={onCancel}>Cancel</TextButton>}>
          <span role="status">Building the stat block…</span>
        </QuietLine>
      ) : (
        <TextButton size="inline" underline className={INLINE_ACTION} disabled={!hasCampaign} onClick={onBuild}>
          {buildText}
        </TextButton>
      )}
    </div>
  );
};

export const NpcInAFight: React.FC<NpcInAFightProps> = ({ draft, campaign, isDraftPreview, onUpdate, isMockMode, campaignContext }) => {
  const npcId = draft.form.id;
  const request = useAiRequest<StatBlock5e>();
  useKeepRecordLayout(request.isLoading);
  const { cancel } = request;
  /** The person the last build's error is about: it is not shown on anyone else's page. */
  const [errorFor, setErrorFor] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  // Another person in the same place: a build still running is the last one's.
  useEffect(() => {
    cancel();
    setErrorFor(null);
  }, [npcId, cancel]);

  const build = async () => {
    if (!campaign || isDraftPreview || request.isLoading) return;
    const docId = campaign.id;
    const target = npcId;
    setErrorFor(target);
    const outcome = await request.run((signal) => generateNpcStatBlock(draft.form, isMockMode, campaignContext, signal));
    if (outcome.status !== 'success') return;
    const statBlock = outcome.data;
    draft.hold({ statBlock });
    campaignService.inDocument(docId, () => onUpdate(target, { statBlock }));
  };

  const view = readPageStatBlock(draft.form.statBlock);
  const fallbackSummary = view ? '' : resolvedStatsSummary(draft.form);
  const leadLine = view?.typeLine ? `${view.typeLine.charAt(0).toUpperCase()}${view.typeLine.slice(1)}.` : '';
  const sentence = view ? [leadLine, statSentence(view)].filter(Boolean).join(' ') : fallbackSummary;
  const error = errorFor === npcId && request.error ? buildError(request.error) : null;
  const isCreature = draft.form.kind === 'creature';

  return (
    <section aria-label="In a fight" className="flex flex-col gap-1.5">
      <RecordTextLine draft={draft} field="stats" label="In a fight" lead="In a fight." prompt="How do they fight?" reworkAs="stats" />
      <div role="group" aria-label="5.5e stat block" className="flex flex-col gap-1.5 pl-8">
        <FightStatSummary view={view} sentence={sentence} fallbackSummary={fallbackSummary} />
        {error && <p role="alert" className="rw-label text-rw-ink">{error}</p>}
        <FightActionsToolbar
          isDraftPreview={isDraftPreview}
          isCreature={isCreature}
          editorOpen={editorOpen}
          hasStatBlock={Boolean(draft.form.statBlock)}
          hasView={Boolean(view)}
          isLoading={request.isLoading}
          hasCampaign={Boolean(campaign)}
          onToggleCreature={() => draft.writeNow({ kind: isCreature ? undefined : 'creature' })}
          onToggleEditor={() => setEditorOpen((v) => !v)}
          onBuild={() => void build()}
          onCancel={cancel}
        />
        {editorOpen && (
          <div className="mt-2 rounded-lg border border-rw-rule bg-slate-950/90 p-3 text-slate-100">
            <StatBlockEditor
              npc={draft.form}
              campaign={campaign}
              onUpdate={(id, updates) => {
                if (id === npcId) draft.hold(updates);
                onUpdate(id, updates);
              }}
              isPreview={isDraftPreview}
            />
          </div>
        )}
      </div>
    </section>
  );
};
