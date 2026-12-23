import React, { useId, useRef, useState } from 'react';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { DialogShell } from '@/components/common/DialogShell';
import { DialogPanel, DialogHeader, DialogBody } from '@/components/common/DialogFrame';
import { SkeletonGeneratorOverlay } from '@/components/common/SkeletonCard';
import { EntityChatGenerator } from '@/components/generators/EntityChatGenerator';
import {
  WideOptionsPicker,
  runWideGeneration,
  type WideOption,
} from '@/components/generators/WideOptionsPicker';
import { useInCreationPanel } from '@/components/common/EntityCreationPanel';
import { useDashboardCreationWorkspace } from '@/components/common/DashboardCreationWorkspace';
import { useAiRequest } from '@/hooks/useAiRequest';
import { campaignService } from '@/services/campaignService';
import { buildCampaignContext } from '@/services/contextBuilder';
import type { Campaign } from '@/types/index';
import { inputBaseClasses, textareaBaseClasses } from '@/components/common/Textarea';
import { fieldLabelClasses, quietChipClasses } from '@/components/common/fieldStyles';
import { recordLabels } from '@/utils/recordLabels';

type ChatEntityType = React.ComponentProps<typeof EntityChatGenerator>['entityType'];

/** Props for the shared quick-generation and wide-options entity form. */
export interface QuickGeneratorFormProps<T> {
  /** Entity type for the "Create via Chat" dialog. */
  entityType: ChatEntityType;
  /** Heading, e.g. "NPC Generator". */
  title: string;
  /** Intro copy under the heading. */
  description: React.ReactNode;
  /** Label of the submit button, e.g. "Generate NPC". */
  generateLabel: string;
  /** Lower-case noun used in the failure message, e.g. "NPC". */
  entityNoun: string;
  /** Console tag for failure diagnostics, e.g. "NpcGenerator". */
  logTag: string;
  placeholder: string;
  rows?: number;
  promptChips: readonly string[];
  /** The words in "Your idea", when the page around the form keeps them. The form keeps its own without `onIdeaChange`. */
  idea?: string;
  onIdeaChange?: (words: string) => void;
  isMockMode: boolean;
  campaignContext?: string;

  /**
   * Bare mode: no heading, no frame and no "Create via Chat" button — for a
   * host that already supplies all three. Defaults to true inside an
   * `EntityCreationPanel` (whose "Switch to chat" is the way into chat) and
   * false elsewhere (the standalone scene generator page).
   */
  embedded?: boolean;

  /**
   * Extra structured fields (CR, rarity, biome, ...) rendered above the
   * prompt textarea. Receives `isLoading` so the fields can disable.
   */
  renderExtraFields?: (isLoading: boolean) => React.ReactNode;
  /**
   * Combines the free-text prompt with the extra fields. Defaults to the
   * trimmed prompt. An empty result disables Generate.
   */
  buildPrompt?: (prompt: string) => string;
  /** Resets the extra fields after a successful generation. */
  onReset?: () => void;

  /**
   * Calls the aiService facade. MUST forward `signal` so Cancel / unmount
   * aborts the real request (and the proxy kills the CLI child).
   */
  generate: (fullPrompt: string, signal: AbortSignal) => Promise<T>;
  /** Commits a completed generation. Never called after cancel/unmount. */
  onGenerated: (data: T) => void;
  /** Optional extra content (e.g. SceneLinkReview) rendered inside each wide-option card. */
  renderWideOptionExtra?: (data: T, onUpdate: (updated: T) => void) => React.ReactNode;

  /** Chat-dialog wiring (EntityChatGenerator). */
  chatInitialData: unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  renderChatPreview: (data: any, onUpdate: (data: any) => void) => React.ReactNode;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onChatEntityCreated: (data: any) => void;
}

const defaultBuildPrompt = (prompt: string) => prompt.trim();

function hasLinkableRecords(campaign: Campaign): boolean {
  return (
    campaign.npcs.length > 0 ||
    campaign.locations.length > 0 ||
    campaign.factions.length > 0 ||
    campaign.items.length > 0 ||
    campaign.articles.length > 0 ||
    campaign.adventures.length > 0 ||
    (campaign.plots?.length ?? 0) > 0 ||
    (campaign.playerCharacters?.length ?? 0) > 0
  );
}

/**
 * Ensures scene/adventure generators always send local record IDs (`sceneLinks: 'roster'`)
 * when given a campaign, without overriding a context that already carries IDs or a
 * specific selected adventure/plot source.
 */
export function ensureSceneLinksContext(
  campaign: Campaign | undefined,
  campaignContext: string | undefined,
): string | undefined {
  if (!campaign) return campaignContext;
  const buildRoster = () =>
    buildCampaignContext({
      variant: 'generation',
      campaign,
      activeSceneId: campaign.activeSceneId,
      activeSessionId: campaign.activeSessionId,
      sceneLinks: 'roster',
    });
  if (!campaignContext) return buildRoster();
  if (
    hasLinkableRecords(campaign) &&
    campaignContext.startsWith('Campaign: ') &&
    !campaignContext.includes('[id=')
  ) {
    return buildRoster();
  }
  return campaignContext;
}

function commitToDocument<T>(documentId: string | null, data: T, add: (data: T) => void): boolean {
  if (campaignService.getState().activeCampaignId !== documentId) return false;
  if (documentId) campaignService.inDocument(documentId, () => add(data));
  else add(data);
  return true;
}

/** "Official setting" hint appended to a generator's description. */
export const OfficialSettingNote: React.FC<{ show: boolean }> = ({ show }) =>
  show ? (
    <span className="block mt-1 text-amber-300 text-xs">Official setting context will be used for canon accuracy.</span>
  ) : null;

/**
 * Dropdown options for records the new one can link to, after the empty "none" option. Records that share a name are
 * numbered, so the GM can tell them apart.
 */
export function recordOptions(records: readonly { id: string; name: string }[]): GeneratorSelectOption[] {
  const labels = recordLabels(records);
  return ['', ...records.map(({ id, name }) => ({ value: id, label: labels.get(id) ?? name }))];
}

/** Option item for `GeneratorSelectField`: a plain string or an explicit `{ value, label }` pair. */
export type GeneratorSelectOption = string | { value: string; label: string };

interface GeneratorSelectFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Options; the empty string (or `{ value: '' }`) is the "any" option. */
  options: readonly GeneratorSelectOption[];
  /** Label for the empty option, e.g. "Any CR". */
  anyLabel: string;
  formatOption?: (option: string) => string;
  disabled?: boolean;
}

function optionLabel(option: GeneratorSelectOption, formatOption?: (option: string) => string): string {
  if (typeof option !== 'string') return option.label;
  return formatOption ? formatOption(option) : option;
}

/** Labelled dropdown used for a generator's structured prompt fields. */
export const GeneratorSelectField: React.FC<GeneratorSelectFieldProps> = ({
  label, value, onChange, options, anyLabel, formatOption, disabled,
}) => {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={`${fieldLabelClasses} mb-1.5`}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={`${inputBaseClasses} w-full min-w-0 px-3 py-2 text-sm`}
      >
        {options.map((opt) => {
          const optValue = typeof opt === 'string' ? opt : opt.value;
          return (
            <option key={optValue} value={optValue}>
              {optValue === '' ? anyLabel : optionLabel(opt, formatOption)}
            </option>
          );
        })}
      </select>
    </div>
  );
};

function PromptFields({ prompt, onPrompt, placeholder, rows, chips, disabled }: {
  prompt: string;
  onPrompt: (prompt: string) => void;
  placeholder: string;
  rows: number;
  chips: readonly string[];
  disabled: boolean;
}) {
  const id = useId();
  return (
    <>
      <div>
        <label htmlFor={id} className={`${fieldLabelClasses} mb-1.5`}>Your idea</label>
        <textarea
          id={id}
          data-creation-first-field="true"
          value={prompt}
          onChange={(e) => onPrompt(e.target.value)}
          placeholder={placeholder}
          rows={rows}
          className={`${textareaBaseClasses} w-full resize-y px-3 py-2 text-sm leading-relaxed`}
          disabled={disabled}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {chips.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => onPrompt(chip)}
            disabled={disabled}
            className={quietChipClasses}
          >
            {chip}
          </button>
        ))}
      </div>
    </>
  );
}

interface QuickGeneratorActionsProps {
  generateLabel: string;
  entityNoun: string;
  isLoading: boolean;
  isSingleLoading: boolean;
  isWideLoading: boolean;
  canSubmit: boolean;
  onGenerate: () => void;
  onWideGenerate: () => void;
  onCancel: () => void;
}

const QuickGeneratorActions: React.FC<QuickGeneratorActionsProps> = ({
  generateLabel,
  entityNoun,
  isLoading,
  isSingleLoading,
  isWideLoading,
  canSubmit,
  onGenerate,
  onWideGenerate,
  onCancel,
}) => (
  <div className="relative z-20 flex flex-wrap items-center gap-2">
    <Button
      onClick={onGenerate}
      disabled={isLoading || !canSubmit}
      className="w-full sm:w-auto min-h-10"
    >
      <Icons.Sparkles className="w-4 h-4 mr-2" aria-hidden="true" />
      {isSingleLoading ? 'Generating...' : generateLabel}
    </Button>
    <Button
      variant="secondary"
      onClick={onWideGenerate}
      disabled={isLoading || !canSubmit}
      className="w-full sm:w-auto min-h-10"
    >
      <Icons.Sparkles className="w-4 h-4 mr-2" aria-hidden="true" />
      {isWideLoading ? 'Drafting 3 options...' : 'Generate 3 Options'}
    </Button>
    {isLoading && (
      <Button
        variant="secondary"
        onClick={onCancel}
        aria-label={`Cancel ${entityNoun} generation`}
        className="w-full sm:w-auto min-h-10"
      >
        Cancel
      </Button>
    )}
  </div>
);

interface QuickGeneratorStandaloneProps {
  title: string;
  description: React.ReactNode;
  entityType: ChatEntityType;
  isMockMode: boolean;
  campaignContext?: string;
  chatInitialData: unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  renderChatPreview: (data: any, onUpdate: (data: any) => void) => React.ReactNode;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onChatEntityCreated: (data: any) => void;
  mode: 'quick' | 'chat';
  onModeChange: (mode: 'quick' | 'chat') => void;
  children: React.ReactNode;
}

const QuickGeneratorStandalone: React.FC<QuickGeneratorStandaloneProps> = ({
  title,
  description,
  entityType,
  isMockMode,
  campaignContext,
  chatInitialData,
  renderChatPreview,
  onChatEntityCreated,
  mode,
  onModeChange,
  children,
}) => (
  <>
    <DialogShell
      isOpen={mode === 'chat'}
      onClose={() => onModeChange('quick')}
      ariaLabel="Conversational Creator"
    >
      <DialogPanel size="full" className="md:h-[min(88vh,880px)]">
        <DialogHeader
          icon="Chat"
          eyebrow={title}
          title="Conversational Creator"
          onClose={() => onModeChange('quick')}
          closeLabel="Back to Quick Generator"
        />
        <DialogBody className="p-0 sm:p-0 md:overflow-hidden">
          <EntityChatGenerator
            entityType={entityType}
            isMockMode={isMockMode}
            campaignContext={campaignContext}
            onEntityCreated={(data) => {
              onChatEntityCreated(data);
              onModeChange('quick');
            }}
            initialData={chatInitialData}
            renderPreview={renderChatPreview}
          />
        </DialogBody>
      </DialogPanel>
    </DialogShell>

    {mode === 'quick' && (
      <section className="relative max-w-3xl space-y-4 rounded-2xl border border-white/[0.07] bg-slate-900/45 p-4 shadow-card sm:p-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300/90">
              <Icons.Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Quick generate
            </p>
            <h2 className="font-serif text-xl font-semibold text-slate-50">{title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-400">{description}</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onModeChange('chat')}
            className="min-h-10 sm:min-h-0"
          >
            <Icons.Chat className="w-4 h-4 mr-2" /> Create via Chat
          </Button>
        </header>
        {children}
      </section>
    )}
  </>
);

/**
 * Shared "quick generate" form behind the seven entity generators
 * (roadmap L1). Owns the prompt text, the chat dialog toggle, and the AI
 * request lifecycle via `useAiRequest`: an in-flight generation is aborted
 * on unmount and via the visible Cancel button, and a result that arrives
 * after that is dropped rather than creating an entity through a stale
 * closure.
 *
 * Inside an `EntityCreationPanel` it renders bare (see `embedded`); on its own
 * it is one quiet panel with a small heading and a "Create via Chat" button
 * that opens the Conversational Creator dialog.
 */
export function QuickGeneratorForm<T>(props: QuickGeneratorFormProps<T>): React.ReactElement {
  const {
    entityType,
    title,
    description,
    generateLabel,
    entityNoun,
    logTag,
    placeholder,
    rows = 4,
    promptChips,
    isMockMode,
    campaignContext,
    renderExtraFields,
    buildPrompt = defaultBuildPrompt,
    renderWideOptionExtra,
    chatInitialData,
    renderChatPreview,
    onChatEntityCreated,
  } = props;

  const inCreationPanel = useInCreationPanel();
  const isEmbedded = props.embedded ?? inCreationPanel;
  const workspace = useDashboardCreationWorkspace();

  const [mode, setMode] = useState<'quick' | 'chat'>('quick');
  const [ownPrompt, setOwnPrompt] = useState('');
  const prompt = props.onIdeaChange ? props.idea ?? '' : ownPrompt;
  const setPrompt = props.onIdeaChange ?? setOwnPrompt;
  const [error, setError] = useState<string | null>(null);
  const [wideOptions, setWideOptions] = useState<WideOption<T>[]>([]);
  const singleRequest = useAiRequest<T>();
  const wideRequest = useAiRequest<WideOption<T>[]>();
  const isLoading = singleRequest.isLoading || wideRequest.isLoading;
  const requestSerialRef = useRef(0);
  const generationDocumentRef = useRef<string | null>(null);

  // Read callbacks through a ref at commit time so a completed request always
  // reports to the latest parent handlers, never a closure captured at click.
  const latestPropsRef = useRef(props);
  latestPropsRef.current = props;

  const fullPrompt = buildPrompt(prompt);

  const commitGenerated = (data: T) => {
    if (!commitToDocument(generationDocumentRef.current, data, latestPropsRef.current.onGenerated)) return;
    setWideOptions([]);
    setPrompt('');
    latestPropsRef.current.onReset?.();
  };

  const runTracked = async <R,>(
    start: (signal: AbortSignal) => Promise<R>,
    activeRequest: ReturnType<typeof useAiRequest<R>>,
    onSuccess: (data: R) => void,
    errorTag: string,
    errorMessage: string,
  ) => {
    if (!fullPrompt.trim()) {
      setError('Please enter a prompt.');
      return;
    }
    setError(null);
    setWideOptions([]);
    singleRequest.cancel();
    wideRequest.cancel();
    const requestSerial = ++requestSerialRef.current;
    const documentId = campaignService.getState().activeCampaignId;
    generationDocumentRef.current = documentId;
    workspace?.reportBusy(true);
    try {
      const outcome = await activeRequest.run(start);
      if (campaignService.getState().activeCampaignId !== documentId) return;
      if (outcome.status === 'success') {
        onSuccess(outcome.data);
      } else if (outcome.status === 'error') {
        console.error(`[${logTag}] ${errorTag}`, outcome.error);
        setError(errorMessage);
      }
    } finally {
      if (requestSerial === requestSerialRef.current) workspace?.reportBusy(false);
    }
  };

  const handleQuickGenerate = () => {
    void runTracked(
      (signal) => latestPropsRef.current.generate(fullPrompt, signal),
      singleRequest,
      commitGenerated,
      'generation failed',
      `Failed to generate ${entityNoun}. Please check your API key and try again.`,
    );
  };

  const handleWideGenerate = () => {
    void runTracked(
      (signal) =>
        runWideGeneration(fullPrompt, entityNoun, latestPropsRef.current.generate, signal),
      wideRequest,
      setWideOptions,
      'wide generation failed',
      `Failed to generate ${entityNoun} options. Please check your API key and try again.`,
    );
  };

  const handleCancel = () => {
    requestSerialRef.current += 1;
    singleRequest.cancel();
    wideRequest.cancel();
    workspace?.reportBusy(false);
  };

  const formBody = (
    <>
      {isLoading && <SkeletonGeneratorOverlay />}

      {renderExtraFields?.(isLoading)}

      <PromptFields
        prompt={prompt}
        onPrompt={setPrompt}
        placeholder={placeholder}
        rows={rows}
        chips={promptChips}
        disabled={isLoading}
      />

      {error && (
        <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}
      <p className="text-xs leading-relaxed text-slate-400">
        Quick generation creates and saves this {entityNoun.toLowerCase()} as soon as it finishes, or draft 3 directions side by side to pick your favorite.
      </p>
      {/* z-20 lifts the actions above the z-10 loading overlay so Cancel stays clickable. */}
      <QuickGeneratorActions
        generateLabel={generateLabel}
        entityNoun={entityNoun}
        isLoading={isLoading}
        isSingleLoading={singleRequest.isLoading}
        isWideLoading={wideRequest.isLoading}
        canSubmit={Boolean(fullPrompt.trim())}
        onGenerate={handleQuickGenerate}
        onWideGenerate={handleWideGenerate}
        onCancel={handleCancel}
      />
      <WideOptionsPicker
        entityNoun={entityNoun}
        options={wideOptions}
        onSelect={commitGenerated}
        onDismiss={() => setWideOptions([])}
        onUpdateOption={(index, updated) =>
          setWideOptions((prev) =>
            prev.map((opt, i) => (i === index ? { ...opt, data: updated } : opt)),
          )
        }
        renderOptionExtra={renderWideOptionExtra}
      />
    </>
  );

  if (isEmbedded) {
    return (
      <div className="relative space-y-4">
        <p className="text-sm leading-relaxed text-slate-400">{description}</p>
        {formBody}
      </div>
    );
  }

  return (
    <QuickGeneratorStandalone
      title={title}
      description={description}
      entityType={entityType}
      isMockMode={isMockMode}
      campaignContext={campaignContext}
      chatInitialData={chatInitialData}
      renderChatPreview={renderChatPreview}
      onChatEntityCreated={onChatEntityCreated}
      mode={mode}
      onModeChange={setMode}
    >
      {formBody}
    </QuickGeneratorStandalone>
  );
}
