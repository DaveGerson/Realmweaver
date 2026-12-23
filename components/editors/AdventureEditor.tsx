
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { reconcileEntityFormData } from '../../utils/formReconciliation';
import type { Adventure, Campaign } from '../../types/index';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { PageTitle } from '../common/PageHeader';
import { PrepDocumentView } from './PrepDocumentView';
import { SceneOrderButtons, useSceneOrder } from './SceneOrderButtons';
import { RegenerateButton } from '../common/RegenerateButton';
import { buildEntityContext } from '../../utils/entityUtils';
import { generateScene } from '../../services/aiService';
import { sceneLinkResolver } from '@/services/linking/sceneLinks';
import { SceneLinkReview } from '../common/SceneLinkReview';
import { GenerateHerePanel } from '../common/GenerateHerePanel';
import { useGenerateHere } from '../common/useGenerateHere';
import { LinkedTextWell } from '../common/LinkedTextWell';
import { fieldLabelClasses } from '../common/fieldStyles';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { campaignService } from '../../services/campaignService';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { TabLayout } from '../common/TabLayout';
import type { TabDefinition } from '../common/TabLayout';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';

interface AdventureEditorProps {
  /**
   * Rendered as the live preview of an unsaved draft (chat generator, generator
   * preview dialogs, RealmChat): no page header and no Delete. The synthetic
   * `id: 'preview'` those previews use counts too.
   */
  isPreview?: boolean;
  adventure: Adventure;
  campaign: Campaign;
  onUpdate: (id: string, updatedData: Partial<Adventure>) => void;
  onDelete?: (id: string) => void;
  // NOTE (finding #64): the suggested fix drops this default entirely so an
  // omission fails typecheck. Left optional/defaulted here because
  // EvocationWizard.tsx:479 (owned by wp-g2-wizards-coach, out of scope for
  // this package) still renders <AdventureEditor> without isMockMode —
  // making the prop required would break that file's build. Every call site
  // this package owns or could fix (AdventureDashboard.tsx, RealmChatWidget.tsx,
  // AdventureGenerator.tsx, ViewRouter.tsx) now passes it explicitly; only
  // EvocationWizard.tsx still relies on the default and should stop doing so
  // once wp-g2 wires isMockMode/campaignContext through at that call site.
  isMockMode?: boolean;
  campaignContext?: string;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
  /** Adds a blank scene to the adventure and opens it, for a GM who has the words already. Never in a preview. */
  onWriteScene?: (adventureId: string) => void;
}

const ADVENTURE_TABS: TabDefinition[] = [
  { id: 'overview',  label: 'Overview',      icon: Icons.Adventures },
  { id: 'scenes',    label: 'Scenes',        icon: Icons.Scenes },
  { id: 'prepDoc',   label: 'Prep Document', icon: Icons.FileCode },
];

/** One adventure's page: what it is about, its scenes in order, and the whole of it to read. */
export const AdventureEditor: React.FC<AdventureEditorProps> = ({ adventure, campaign, onUpdate, onDelete, isMockMode = false, campaignContext, onNavigate, isPreview = false, onWriteScene }) => {
  // Chat-generator/EvocationWizard preview panels render this editor against
  // an unsaved draft with the synthetic id 'preview' — campaignService has no
  // such adventure, so campaignService.createScene('preview', ...) silently
  // no-ops (the adventure-side twin of finding #71). Disable scene generation
  // there instead of letting the GM click a button that does nothing.
  const isDraftPreview = isPreview || adventure.id === 'preview';
  const [formData, setFormData] = useState(adventure);
  const [activeTab, setActiveTab] = useState<string>('overview');
  const sceneRequest = useGenerateHere<Awaited<ReturnType<typeof generateScene>>>(adventure.id);
  const { confirm } = useConfirmDialog();

  // Tracks the last `adventure` prop we've reconciled against, so incoming prop
  // updates can be merged field-by-field instead of overwriting formData wholesale.
  const prevAdventureRef = useRef(adventure);

  // Reset to first tab when the adventure changes
  useEffect(() => {
    setActiveTab('overview');
  }, [adventure.id]);

  useEffect(() => {
    const prevAdventure = prevAdventureRef.current;
    if (prevAdventure !== adventure) {
      setFormData(prev => reconcileEntityFormData(prev, prevAdventure, adventure));
    }
    prevAdventureRef.current = adventure;
  }, [adventure]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    const isNumber = e.target.type === 'number';
    setFormData(prev => ({ ...prev, [name]: isNumber ? parseInt(value) || 0 : value }));
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (JSON.stringify(formData) !== JSON.stringify(adventure)) {
        const { name, value } = e.target;
        const isNumber = e.target.type === 'number';
        onUpdate(adventure.id, { [name]: isNumber ? parseInt(value) || 0 : value });
    }
  };

  const handleDelete = async () => {
    if (!onDelete) return;
    const confirmed = await confirm(
      'Delete Adventure',
      `Are you sure you want to delete "${adventure.title}"? All its scenes will also be removed. This cannot be undone.`,
      { variant: 'danger' },
    );
    if (confirmed) onDelete(adventure.id);
  };

  const handleFieldRegenerate = (field: 'hook') => (newValue: string) => {
    setFormData(prev => ({ ...prev, [field]: newValue }));
    onUpdate(adventure.id, { [field]: newValue });
  };

  const adventureEntityContext = buildEntityContext('adventure', formData);

  // --- Generate Next Scene ---
  const sceneCount = adventure.scenes.length;

  const handleGenerateNextScene = (prompt: string) => sceneRequest.generate({
    ask: signal => generateScene(prompt, isMockMode, campaignContext, signal),
    add: sceneData => campaignService.createScene(adventure.id, sceneData),
    failure: 'Failed to generate the next scene. Please try again.',
  });

  return (
    <div className={isDraftPreview ? 'h-full overflow-y-auto custom-scrollbar px-4 py-4 sm:px-5' : 'p-4 sm:p-6 md:p-8 h-full flex flex-col overflow-y-auto custom-scrollbar animate-fade-in'}>
      {!isDraftPreview && (
        <header className="flex flex-wrap justify-between items-start mb-6 gap-x-4 gap-y-3">
          <div className="space-y-2">
            <PageTitle eyebrow="Adventure" icon="Adventures" title={adventure.title || 'Untitled adventure'} />
            <p className="text-sm text-slate-400">
              Level {adventure.level} · {sceneCount} {sceneCount === 1 ? 'scene' : 'scenes'}
            </p>
          </div>
          {onDelete && (
            <div className="flex flex-shrink-0 flex-wrap items-center gap-2">
              {onDelete && (
                <Button variant="danger" size="sm" onClick={handleDelete} className="flex-shrink-0">
                  <Icons.Trash className="w-3.5 h-3.5 mr-2" />
                  Delete Adventure
                </Button>
              )}
            </div>
          )}
        </header>
      )}

      {/* In a draft preview the host (chat generator, preview dialog) is the frame. */}
      <div className={isDraftPreview ? undefined : 'max-w-6xl'}>
        <TabLayout tabs={ADVENTURE_TABS} activeTab={activeTab} onTabChange={setActiveTab} label="Adventure editor sections">

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-2">
                  <label className={`${fieldLabelClasses} mb-1.5`}>Adventure Title</label>
                  <input
                    type="text"
                    name="title"
                    value={formData.title}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    className={`${inputBaseClasses} w-full px-3 py-2`}
                    placeholder="The Sunken City of Zylos"
                  />
                </div>
                <div>
                  <label className={`${fieldLabelClasses} mb-1.5`}>Target Level</label>
                  <input
                    type="number"
                    name="level"
                    min={1}
                    max={20}
                    value={formData.level}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    className={`${inputBaseClasses} w-full px-3 py-2 tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center mb-1.5">
                  <label className={fieldLabelClasses}>One-Sentence Hook</label>
                  <RegenerateButton
                    entityId={adventure.id}
                    fieldName="hook"
                    currentValue={formData.hook}
                    entityType="Adventure"
                    entityContext={adventureEntityContext}
                    onRegenerate={handleFieldRegenerate('hook')}
                    isMockMode={isMockMode}
                    campaignContext={campaignContext}
                  />
                </div>
                <textarea
                  name="hook"
                  value={formData.hook}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  rows={2}
                  className={`${textareaBaseClasses} w-full px-3 py-2`}
                  placeholder="A mysterious artifact is discovered, but it's part of a key to an ancient, powerful prison..."
                />
                <LinkedTextWell className="mt-2" text={formData.hook} onNavigate={onNavigate} />
              </div>

              <div>
                <label className={`${fieldLabelClasses} mb-1.5`}>Themes & Mood</label>
                <input
                  type="text"
                  name="theme"
                  value={formData.theme}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={`${inputBaseClasses} w-full px-3 py-2`}
                  placeholder="Cosmic Horror, Investigation, Desperate Survival"
                />
              </div>

              {/* Backlinks Panel */}
              {!isDraftPreview && <BacklinksPanel entityId={adventure.id} entityType="adventure" onNavigate={onNavigate} />}
            </div>
          )}

          {/* Scenes Tab */}
          {activeTab === 'scenes' && (
            <AdventureScenesTab
              adventure={adventure} campaign={campaign} isPreview={isDraftPreview} request={sceneRequest}
              onGenerate={handleGenerateNextScene} onWriteScene={onWriteScene} onNavigate={onNavigate} onUpdate={onUpdate}
            />
          )}

          {/* Prep Document Tab */}
          {activeTab === 'prepDoc' && (
            <PrepDocumentView adventure={adventure} campaign={campaign} />
          )}

        </TabLayout>
      </div>
    </div>
  );
};

/** The adventure's scenes in order, with the ways to add one. */
function AdventureScenesTab({ adventure, campaign, isPreview, request, onGenerate, onWriteScene, onNavigate, onUpdate }:
  Pick<AdventureEditorProps, 'adventure' | 'campaign' | 'isPreview' | 'onWriteScene' | 'onNavigate' | 'onUpdate'> & {
    /** Held by the editor, so a scene being written survives a look at another tab. */
    request: Pick<ReturnType<typeof useGenerateHere>, 'isGenerating' | 'cancel' | 'error'>;
    onGenerate: (prompt: string) => void;
  }) {
  const writeScene = isPreview ? undefined : onWriteScene;
  const sceneCount = adventure.scenes.length;
  // Keep saved titles, hooks and scene prose out of the human prompt. Record
  // identities and supporting campaign detail travel in the GM context.
  const sceneGenerationDefaultPrompt = sceneCount
    ? 'Generate the next scene for the selected adventure. Follow its most recent scene and give the players something compelling to do.'
    : 'Generate the first scene for the selected adventure. Build on its hook and give the players something compelling to do.';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Icons.Scenes className="w-4 h-4" aria-hidden="true" />
          <span>{sceneCount} scene{sceneCount !== 1 ? 's' : ''}</span>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {writeScene && (
            <Button variant="secondary" size="sm" onClick={() => writeScene(adventure.id)}>
              Write or paste it yourself
            </Button>
          )}
          <GenerateHerePanel
            buttonLabel="Generate next scene"
            defaultPrompt={sceneGenerationDefaultPrompt}
            isGenerating={request.isGenerating}
            onCancel={request.cancel}
            onGenerate={onGenerate}
            disabled={isPreview}
            disabledReason={isPreview ? 'Save this adventure before generating scenes.' : undefined}
          />
        </div>
      </div>
      {request.error && (
        <p role="alert" className="text-xs text-red-400">{request.error}</p>
      )}

      {sceneCount === 0 ? (
        <p className="text-sm text-slate-400 italic">
          No scenes yet.{writeScene && ' Write or paste one yourself, or generate one above.'}
        </p>
      ) : (
        <AdventureSceneList
          adventure={adventure} campaign={campaign} isPreview={isPreview}
          onNavigate={onNavigate} onUpdate={onUpdate}
        />
      )}
    </div>
  );
}

function AdventureSceneList({
  adventure, campaign, isPreview: isDraftPreview, onNavigate, onUpdate,
}: Pick<AdventureEditorProps, 'adventure' | 'campaign' | 'isPreview' | 'onNavigate' | 'onUpdate'>) {
  // A chat response may still use names. Review the same IDs the store will
  // save so a GM choosing "Mention only" also removes a name from the cast.
  const normalizeDraft = useMemo(() => isDraftPreview ? sceneLinkResolver(campaign) : null, [isDraftPreview, campaign]);
  // Scene rows open the scene editor. A draft preview has no stored scenes to
  // open, and a host without `onNavigate` has nowhere to send the click, so
  // those render the same rows as plain, non-interactive items.
  const canOpenScenes = !isDraftPreview && !!onNavigate;
  const order = useSceneOrder(adventure, campaign.id);
  const canMove = !isDraftPreview && adventure.scenes.length > 1;

  return (
    <>
      <p role="status" className="sr-only">{order.said}</p>
      <ol className="space-y-2">
        {adventure.scenes.map((scene, index) => {
          const title = scene.title || 'Untitled scene';
          const rowContent = (
            <>
              <span className="w-5 flex-shrink-0 text-right text-xs tabular-nums text-slate-400">{index + 1}</span>
              <Icons.Scenes className="h-4 w-4 flex-shrink-0 text-blue-300/80" aria-hidden="true" />
              <span className="min-w-0 flex-grow font-serif text-[15px] leading-snug text-slate-100">{title}</span>
              {scene.type && (
                <span className="flex-shrink-0 rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[11px] capitalize text-slate-300">
                  {scene.type}
                </span>
              )}
              {canOpenScenes && (
                <Icons.ChevronRight
                  className="h-4 w-4 flex-shrink-0 text-slate-500 transition-colors group-hover:text-slate-300"
                  aria-hidden="true"
                />
              )}
            </>
          );
          return (
            <li key={scene.id ?? index}>
              <div className="flex items-center gap-1">
                {canOpenScenes ? (
                  <button
                    type="button"
                    onClick={() => onNavigate!('scene', scene.id)}
                    title={`Open “${title}”`}
                    className="group flex min-h-[44px] min-w-0 flex-1 items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-left transition-colors hover:border-white/[0.14] hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                  >
                    {rowContent}
                  </button>
                ) : (
                  <div className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5">
                    {rowContent}
                  </div>
                )}
                {canMove && (
                  <SceneOrderButtons order={order} sceneId={scene.id} title={title} index={index} count={adventure.scenes.length} />
                )}
              </div>
              <SceneLinkReview
                scene={normalizeDraft ? normalizeDraft(scene) : scene}
                roster={campaign}
                onChange={links => {
                  if (isDraftPreview) {
                    const scenes = adventure.scenes.map((s, i) => i === index ? { ...s, ...links } : s);
                    onUpdate(adventure.id, { scenes });
                  } else {
                    campaignService.inDocument(campaign.id, () => campaignService.updateScene(adventure.id, scene.id, links));
                  }
                }}
              />
            </li>
          );
        })}
      </ol>
    </>
  );
}
