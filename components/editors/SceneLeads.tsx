import React, { useMemo } from 'react';
import { LeadsGroup } from '@/components/common/BacklinksPanel';
import { Button } from '@/components/common/Button';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { RecordPickerField } from '@/components/common/RecordPicker';
import type { Campaign, Scene } from '@/types/index';
import { leadsForScene, UNTITLED_LEAD, type SceneLead } from '@/utils/leadTies';
import { readSecrets } from '@/utils/secretAdapter';

/** How a scene has a lead: "through The Quay, through Bram Holt, tied to this scene". */
const howHere = ({ through, tied }: SceneLead): string =>
  [...through.map((name) => `through ${name}`), ...(tied ? ['tied to this scene'] : [])].join(', ');

interface SceneLeadsProps {
  campaign: Campaign;
  scene: Pick<Scene, 'locationId' | 'npcIds' | 'mentionedEntityIds'>;
  /** Ties a lead to the scene, or takes the tie away. */
  onToggle: (leadId: string) => void;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

/**
 * "Leads here": the leads linked to a scene's place and people, and those the GM tied to the scene itself. A tie is a
 * reminder for the GM and a hint to the AI, never a rule about what the party finds. Key it by the scene, so the
 * next one starts covered. Nothing without a campaign, whose leads they are.
 */
export const SceneLeads = ({ campaign, ...rest }: Omit<SceneLeadsProps, 'campaign'> & { campaign?: Campaign }) =>
  (campaign ? <LeadsHere campaign={campaign} {...rest} /> : null);

const LeadsHere: React.FC<SceneLeadsProps> = ({ campaign, scene, onToggle, onNavigate }) => {
  const leads = useMemo(() => leadsForScene(campaign, scene), [campaign, scene]);
  const offered = useMemo(
    () => readSecrets(campaign).items.map(({ id, title }) => ({ type: 'secret' as const, id, name: title || UNTITLED_LEAD })),
    [campaign],
  );
  const tied = new Set(leads.filter((lead) => lead.tied).map(({ id }) => id));

  return (
    <section aria-label="Leads here">
      <RecordPickerField
        heading="Leads here"
        action="Tie a lead to this scene"
        placeholder="Find a lead..."
        nothing="No leads yet. Write one in Leads & Lore first."
        records={offered}
        isChosen={({ id }) => tied.has(id)}
        onToggle={({ id }) => onToggle(id)}
        showChosen={(remove) => (leads.length === 0
          ? <p className="text-sm italic text-slate-400">No leads name this place or anyone here yet.</p>
          : (
            <LeadsGroup
              bare
              leads={leads}
              onNavigate={onNavigate}
              beside={(lead) => (
                <>
                  <span className="text-xs text-slate-400">{howHere(lead)}</span>
                  {lead.tied && (
                    <Button
                      type="button" variant="ghost" size="sm" aria-label={`Remove ${lead.title} from this scene`}
                      onClick={() => remove({ type: 'secret', id: lead.id, name: lead.title })}
                    >
                      Remove
                    </Button>
                  )}
                </>
              )}
            />
          ))}
      />
    </section>
  );
};
