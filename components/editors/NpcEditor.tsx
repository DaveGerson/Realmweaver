/**
 * A person's page: an NPC opens as a page you read.
 * The picture and "Ties and threads" on one side; on the other the name, the description, the
 * quote set large, then short paragraphs that each open with an italic lead-in. A double click
 * on a line turns that one line into its field (`components/editors/record/`).
 *
 * Where each field of the record is on the page:
 *   name            the title            aliases         "Also known as…", under the name
 *   description     the first sentence   exampleQuote    the quote, set large
 *   voiceNotes      "How they sound."
 *   traits          "Their manner."      motivations     "What they want."
 *   secrets         the spoiler, "What they hide."
 *   backstory       "Where they come from."               history   "Since then."
 *   stats           "In a fight."        statBlock       sentences under "In a fight."
 *   factionId       "Leads…" / "Belongs to…", in the ties
 *   relationships   one sentence each, in the ties
 *   lifeStatus      "Recorded dead", in the ties (read here; recorded at the table)
 *   pageMood / pageWeather / plateDrawing  "Page atmosphere and plate", in the ties
 * What other records say of them (the form's "Referenced By") is the rest of the ties.
 */
import React, { useMemo, useState } from 'react';
import type { NPC, Faction, PlayerCharacter, Campaign } from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { TextButton, type PageLight } from '../common/page';
import { readPageAtmosphere } from '../../utils/pageAtmosphere';
import { safePortraitUrl } from '../../utils/portraitUrl';
import { buildEntityContext } from '../../utils/entityUtils';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { ClassicNpcEditor } from './ClassicNpcEditor';
import { NpcInAFight } from './npc/NpcInAFight';
import { NpcTies } from './npc/NpcTies';
import { RecordAliases } from './record/RecordAliases';
import { RecordFoot, type AskAiLine } from './record/RecordFoot';
import { RecordHistory } from './record/RecordHistory';
import { RecordPage } from './record/RecordPage';
import { RecordPlate } from './record/RecordPlate';
import { RecordPutBackScope } from './record/RecordPutBack';
import { RecordSecret } from './record/RecordSecret';
import { RecordReworkScope, RecordTextLine, type ReworkScope } from './record/RecordTextLine';
import { midSentence } from './record/recordStyles';
import { useRecordDraft, type RecordDraft } from './record/useRecordDraft';
import { RecordLayout } from '@/components/common/RecordLayout';

interface NpcEditorProps {
  /**
   * Rendered as the live preview of an unsaved draft (chat generator, generator
   * preview dialogs, RealmChat): no page title of its own, no Delete, and nothing that
   * needs a saved person. The synthetic `id: 'preview'` those previews use counts too.
   */
  isPreview?: boolean;
  npc: NPC;
  factions: Faction[];
  allNpcs?: NPC[];
  playerCharacters?: PlayerCharacter[];
  campaign?: Campaign;
  onUpdate: (id: string, updatedData: Partial<NPC>) => void;
  onDelete: (id: string) => void;
  isMockMode: boolean;
  campaignContext?: string;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
  /** Viewer light/dark choice (`"light" | "dark"` only — never a mood name). Defaults to `"light"`. */
  light?: PageLight;
  /** Holds atmosphere motion still on this page. */
  still?: boolean;
}

/** The text fields that take `@` mentions. */
const MENTION_FIELDS = ['description', 'traits', 'motivations', 'secrets', 'backstory'] as const;

/** The lines the AI can rework, as the page's foot offers them. */
const AI_LINES: readonly AskAiLine[] = [
  { field: 'description', label: 'Their description' },
  { field: 'exampleQuote', label: 'Their voice sample' },
  { field: 'traits', label: 'Their manner' },
  { field: 'motivations', label: 'What they want' },
  { field: 'secrets', label: 'What they hide' },
  { field: 'backstory', label: 'Where they come from' },
  { field: 'stats', label: 'In a fight' },
];

/**
 * The line over the name: "A person", or "A creature" for a creature record (the fight build's `kind: 'creature'`, set
 * on the classic stat tab: an unnamed monster kept as setting content; this page reads the stored mark and never
 * edits it), and the faction it belongs to.
 */
function pageKicker(npc: NPC, faction: Faction | undefined): string {
  const kind = npc.kind === 'creature' ? 'A creature' : 'A person';
  return faction ? `${kind} of ${midSentence(faction.name)}` : kind;
}

/** A quote as the page sets it: in curly marks, whatever marks it was stored with. */
const inMarks = (value: string) => `“${value.trim().replace(/^["“”]+|["“”]+$/g, '')}”`;

/** Both presentations edit the same draft, including changes still being saved. */
export interface NpcLayoutProps extends NpcEditorProps {
  draft: RecordDraft<NPC>;
}

const IllustratedNpcEditor: React.FC<NpcLayoutProps> = ({
  draft,
  npc,
  factions,
  allNpcs = [],
  playerCharacters = [],
  campaign,
  onUpdate,
  onDelete,
  isMockMode,
  campaignContext,
  onNavigate,
  isPreview = false,
  light = 'light',
  still,
}) => {
  const isDraftPreview = isPreview || npc.id === 'preview';
  const form = draft.form;
  const { confirm } = useConfirmDialog();

  const atmosphere = readPageAtmosphere(form);

  /** The line the foot's "Ask the AI…" sent the reader to, for this person. */
  const [ask, setAsk] = useState<{ id: string; field: string; count: number } | null>(null);
  const npcEntityContext = buildEntityContext('npc', form, { factions });
  const reworkScope = useMemo<ReworkScope>(
    () => ({
      entityId: npc.id,
      entityType: 'NPC',
      entityContext: npcEntityContext,
      isMockMode,
      campaignContext,
      ask: ask && ask.id === npc.id ? { field: ask.field, count: ask.count } : null,
    }),
    [npc.id, npcEntityContext, isMockMode, campaignContext, ask],
  );

  const handleDelete = async () => {
    const confirmed = await confirm('Delete NPC', `Are you sure you want to delete ${npc.name}? This action cannot be undone.`, { variant: 'danger' });
    if (confirmed) {
      onDelete(npc.id);
    }
  };

  const faction = factions.find((f) => f.id === form.factionId);
  const name = form.name || 'Unnamed NPC';
  const portraitSrc = safePortraitUrl(form.portraitUrl);
  const portraitImage = portraitSrc ? { src: portraitSrc, alt: `${name} portrait` } : undefined;

  return (
    <RecordReworkScope value={reworkScope}>
      <RecordPutBackScope resetOn={npc.id}>
        <RecordPage
        kind="person"
        light={light}
        mood={atmosphere.pageMood ?? 'paper'}
        weather={atmosphere.pageWeather}
        still={still}
        picture={
          <RecordPlate
            kind="person"
            name={form.name}
            drawing={atmosphere.plateDrawing}
            image={portraitImage}
          />
        }
        ties={
          <NpcTies
            draft={draft}
            factions={factions}
            allNpcs={allNpcs}
            playerCharacters={playerCharacters}
            campaign={campaign}
            onNavigate={onNavigate}
            isDraftPreview={isDraftPreview}
            recordedLife={npc.lifeStatus}
          />
        }
        kicker={pageKicker(npc, faction)}
        title={
          <RecordTextLine
            draft={draft}
            field="name"
            label="Name"
            prompt="What are they called?"
            // A preview sits under its host's own title: the name is a line here, not the page's heading.
            as={isDraftPreview ? 'h2' : 'h1'}
            textClass="rw-title rw-title-xs @min-[60rem]:rw-title-xl"
            promptClass="rw-title rw-title-xs"
            singleLine
          />
        }
        underTitle={<RecordAliases draft={draft} primaryName={form.name} />}
        foot={
          <RecordFoot askAi={{ label: 'Ask the AI to rework them', lines: AI_LINES, onAsk: (field) => setAsk((was) => ({ id: npc.id, field, count: (was?.count ?? 0) + 1 })) }}>
            {!isDraftPreview && (
              <TextButton onClick={handleDelete} aria-label="Delete NPC">
                Delete
              </TextButton>
            )}
          </RecordFoot>
        }
      >
        <RecordTextLine
          draft={draft}
          field="description"
          label="Description"
          prompt="What do they look like?"
          textClass="rw-lede"
          mentions
          onNavigate={onNavigate}
          reworkAs="description"
        />
        <RecordTextLine
          draft={draft}
          field="exampleQuote"
          label="Voice sample"
          prompt="Add an optional example of how they sound."
          as="blockquote"
          textClass="rw-quote py-1 pl-4 @min-[60rem]:pl-7"
          promptClass="rw-body-lg"
          read={inMarks}
          reworkAs="exampleQuote"
        />
        <RecordTextLine
          draft={draft}
          field="voiceNotes"
          label="How they sound"
          lead="How they sound."
          prompt="How do they sound?"
          hint="What happens to their pace or wording when they know the listener, need help, or are pressed for time?"
        />
        <RecordTextLine
          draft={draft}
          field="traits"
          label="Their manner"
          lead="Their manner."
          prompt="What do you notice about them?"
          mentions
          onNavigate={onNavigate}
          reworkAs="traits"
        />
        <RecordTextLine
          draft={draft}
          field="motivations"
          label="What they want"
          lead="What they want."
          prompt="What do they want?"
          mentions
          onNavigate={onNavigate}
          reworkAs="motivations"
        />
        <RecordSecret
          draft={draft}
          field="secrets"
          lead="What they hide."
          label="What they hide"
          prompt="What do they hide?"
          onNavigate={onNavigate}
          reworkAs="secrets"
        />
        <RecordTextLine
          draft={draft}
          field="backstory"
          label="Where they come from"
          lead="Where they come from."
          prompt="Where do they come from?"
          mentions
          onNavigate={onNavigate}
          reworkAs="backstory"
        />
        <RecordHistory draft={draft} campaign={campaign} lead="Since then." prompt="What has happened to them so far?" />
        <NpcInAFight draft={draft} campaign={campaign} isDraftPreview={isDraftPreview} onUpdate={onUpdate} isMockMode={isMockMode} campaignContext={campaignContext} />
        </RecordPage>
      </RecordPutBackScope>
    </RecordReworkScope>
  );
};

/** Keep active edits on the person while the workspace changes layout. */
export const NpcEditor: React.FC<NpcEditorProps> = (props) => {
  const draft = useRecordDraft<NPC>({
    record: props.npc, onUpdate: props.onUpdate, campaign: props.campaign, mentionFields: MENTION_FIELDS,
  });
  return (
    <RecordLayout
      classic={<ClassicNpcEditor {...props} draft={draft} />}
      illustrated={<IllustratedNpcEditor {...props} draft={draft} />}
    />
  );
};
