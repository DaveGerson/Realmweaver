/**
 * A place's page: a location opens as a page you read.
 * The picture and "Ties and threads" on one side; on the other the name, the description, the
 * senses, each point of interest as a paragraph that starts with its name, what can be found,
 * what the place hides, and the ways on. A double click on a line turns that one line into its
 * field (`components/editors/record/`).
 *
 * Where each field of the record is on the page:
 *   name                  the title              aliases       "Also known as…", under the name
 *   description           the first sentence     aspects       "The senses."
 *   pointsOfInterest      a paragraph each, with what is tried and found out there and the
 *                         passive Perception that notices it as smaller lines
 *   loot                  "What can be found."   secrets       the spoiler, "What it hides."
 *   connections           "Ways on from here."   history       "What has happened here."
 *   zones / lair          "Edit battlefield"
 *   pictures              "Pictures and maps.", its first view also at the head of the page
 *   parentLocationId      "Part of…", in the ties
 *   controllingFactionId  "Kept by…", in the ties
 *   subLocationIds        "Holds…", in the ties, with every place that names this one as its
 *                         parent (read here; changed on those places' pages)
 *   pageMood / pageWeather / plateDrawing  "Page atmosphere and plate", in the ties
 * What other records say of it (the form's "Connected From" and "Referenced By") is in "Ways
 * on from here" and the rest of the ties.
 */
import React, { useMemo, useState } from 'react';
import type { Location, Faction, SessionLog, Article, Campaign } from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { TextButton, type PageLight } from '../common/page';
import { placeAtmosphere } from '../../utils/pageAtmosphere';
import { buildEntityContext } from '../../utils/entityUtils';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { ClassicLocationEditor } from './ClassicLocationEditor';
import { usePlaceAddPerson } from './place/PlaceAddPerson';
import { PlaceBattlefield } from './place/PlaceBattlefield';
import { PlaceFinds } from './place/PlaceFinds';
import { PlacePictures, PlacePlate } from './place/PlacePictures';
import { PlacePoints } from './place/PlacePoints';
import { PlaceSenses } from './place/PlaceSenses';
import { PlaceTies } from './place/PlaceTies';
import { PlaceWaysOn } from './place/PlaceWaysOn';
import { RecordAliases } from './record/RecordAliases';
import { RecordFoot, type AskAiLine } from './record/RecordFoot';
import { RecordHistory } from './record/RecordHistory';
import { RecordPage } from './record/RecordPage';
import { RecordPutBackScope } from './record/RecordPutBack';
import { RecordSecret } from './record/RecordSecret';
import { RecordReworkScope, RecordTextLine, type ReworkScope } from './record/RecordTextLine';
import { midSentence } from './record/recordStyles';
import { useRecordDraft, type RecordDraft } from './record/useRecordDraft';
import { RecordLayout } from '@/components/common/RecordLayout';

interface LocationEditorProps {
  /**
   * Rendered as the live preview of an unsaved draft (chat generator, generator
   * preview dialogs, RealmChat): no page title of its own, no Delete, and nothing that
   * needs a saved place. The synthetic `id: 'preview'` those previews use counts too.
   */
  isPreview?: boolean;
  location: Location;
  allLocations: Location[];
  allFactions?: Faction[];
  sessionLogs?: SessionLog[];
  articles?: Article[];
  campaign?: Campaign;
  onUpdate: (id: string, updatedData: Partial<Location>) => void;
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
const MENTION_FIELDS = ['description', 'secrets'] as const;

/** The lines the AI can rework, as the page's foot offers them. */
const AI_LINES: readonly AskAiLine[] = [
  { field: 'description', label: 'Its description' },
  { field: 'secrets', label: 'What it hides' },
];

/** Both presentations edit the same draft, including changes still being saved. */
export interface LocationLayoutProps extends LocationEditorProps {
  draft: RecordDraft<Location>;
}

const IllustratedLocationEditor: React.FC<LocationLayoutProps> = ({
  draft,
  location,
  allLocations,
  allFactions = [],
  campaign,
  onDelete,
  isMockMode,
  campaignContext,
  onNavigate,
  isPreview = false,
  light = 'light',
  still,
}) => {
  // The chat generator's unsaved draft (synthetic id 'preview') counts as a preview too: a
  // person made "here" would be written against a place that does not exist yet.
  const isDraftPreview = isPreview || location.id === 'preview';
  const form = draft.form;
  const { confirm } = useConfirmDialog();

  const atmosphere = useMemo(
    () => placeAtmosphere(form, allLocations),
    [form, allLocations],
  );

  /** The line the foot's "Ask the AI…" sent the reader to, for this place. */
  const [ask, setAsk] = useState<{ id: string; field: string; count: number } | null>(null);
  const locationEntityContext = buildEntityContext('location', form);
  const reworkScope = useMemo<ReworkScope>(
    () => ({
      entityId: location.id,
      entityType: 'Location',
      entityContext: locationEntityContext,
      isMockMode,
      campaignContext,
      ask: ask && ask.id === location.id ? { field: ask.field, count: ask.count } : null,
    }),
    [location.id, locationEntityContext, isMockMode, campaignContext, ask],
  );

  const addPerson = usePlaceAddPerson({ place: location, isMockMode, campaignContext, isDraftPreview });

  const handleDelete = async () => {
    const confirmed = await confirm('Delete Location', `Are you sure you want to delete ${location.name}? This action cannot be undone.`, { variant: 'danger' });
    if (confirmed) {
      onDelete(location.id);
    }
  };

  const parent = allLocations.find((other) => other.id === form.parentLocationId);

  return (
    <RecordReworkScope value={reworkScope}>
      <RecordPutBackScope resetOn={location.id}>
        <RecordPage
          kind="place"
          light={light}
          mood={atmosphere.pageMood ?? 'paper'}
          weather={atmosphere.pageWeather}
          still={still}
          picture={<PlacePlate place={form} drawing={atmosphere.plateDrawing} />}
          ties={
            <PlaceTies
              draft={draft}
              allLocations={allLocations}
              allFactions={allFactions}
              campaign={campaign}
              onNavigate={onNavigate}
              isDraftPreview={isDraftPreview}
            />
          }
          kicker={parent ? `A place in ${midSentence(parent.name)}` : 'A place'}
          title={
            <RecordTextLine
              draft={draft}
              field="name"
              label="Name"
              prompt="What is this place called?"
              // A preview sits under its host's own title: the name is a line here, not the page's heading.
              as={isDraftPreview ? 'h2' : 'h1'}
              textClass="rw-title rw-title-xs @min-[60rem]:rw-title-xl"
              promptClass="rw-title rw-title-xs"
              singleLine
            />
          }
          underTitle={<RecordAliases draft={draft} primaryName={form.name} />}
          foot={
            <RecordFoot
              below={addPerson.below}
              askAi={{ label: 'Ask the AI to rework it', lines: AI_LINES, onAsk: (field) => setAsk((was) => ({ id: location.id, field, count: (was?.count ?? 0) + 1 })) }}
            >
              {addPerson.link}
              {!isDraftPreview && (
                <TextButton onClick={handleDelete} aria-label="Delete Location">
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
            prompt="What does it look like?"
            textClass="rw-lede"
            mentions
            onNavigate={onNavigate}
            reworkAs="description"
          />
          <PlaceSenses draft={draft} isMockMode={isMockMode} campaignContext={campaignContext} />
          <PlacePictures draft={draft} isDraftPreview={isDraftPreview} roster={campaign} onNavigate={onNavigate} />
          <PlacePoints draft={draft} />
          <PlaceFinds draft={draft} isMockMode={isMockMode} campaignContext={campaignContext} />
          <RecordSecret
            draft={draft}
            field="secrets"
            lead="What it hides."
            label="What it hides"
            prompt="What does it hide?"
            onNavigate={onNavigate}
            reworkAs="secrets"
          />
          <PlaceWaysOn draft={draft} allLocations={allLocations} onNavigate={onNavigate} />
          <PlaceBattlefield key={location.id} draft={draft} campaign={campaign} isMockMode={isMockMode} campaignContext={campaignContext} />
          <RecordHistory draft={draft} campaign={campaign} lead="What has happened here." prompt="What has happened here so far?" />
        </RecordPage>
      </RecordPutBackScope>
    </RecordReworkScope>
  );
};

/** Keep active edits on the place while the workspace changes layout. */
export const LocationEditor: React.FC<LocationEditorProps> = (props) => {
  const draft = useRecordDraft<Location>({
    record: props.location, onUpdate: props.onUpdate, campaign: props.campaign, mentionFields: MENTION_FIELDS,
  });
  return (
    <RecordLayout
      classic={<ClassicLocationEditor {...props} draft={draft} />}
      illustrated={<IllustratedLocationEditor {...props} draft={draft} />}
    />
  );
};
