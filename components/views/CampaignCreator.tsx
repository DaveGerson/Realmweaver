
import { twMerge } from 'tailwind-merge';
import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../common/Button';
import { BrandMark } from '../common/BrandMark';
import { TemplateCover } from '../common/TemplateCover';
import { Icons } from '../common/Icons';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import type { SettingType } from '../../types/index';
import type { DmStyle } from '../../types/index';
import { getAllTemplateMeta, loadTemplateData, type TemplateMeta } from '../../data/templates/index';
import type { TestCampaignMeta } from '../../data/testCampaigns';
import { DmStylePicker } from './DmStylePicker';

interface CampaignCreatorProps {
  onCreateCampaign: (title: string, setting: string, settingType: SettingType, officialSetting?: string, dmStyle?: DmStyle) => void;
  onTemplateSelected?: (templateData: Record<string, unknown> | null) => void;
  /**
   * Template picked before the creator opened (e.g. on the Welcome screen).
   * Loaded once on mount through the same path as clicking its card.
   */
  initialTemplateId?: string;
  /**
   * Leave the creator without creating anything — back to the screen it was
   * opened from (the campaign that was open, All Campaigns, or Welcome). The
   * "Back" (template step) and "Cancel" (form step) controls render only when
   * this is provided.
   */
  onCancel?: () => void;
}

const OFFICIAL_SETTINGS = [
  "Forgotten Realms",
  "Ravenloft",
  "Eberron",
  "DragonLance",
  "Crooked Moon",
  "Warhammer Old World"
];

// --- Custom World seed questions ---

/** Clickable prompts that scaffold a Custom World description. Exported for tests. */
export const SEED_QUESTIONS: ReadonlyArray<{ label: string; stub: string }> = [
  { label: 'Central conflict', stub: "What's the central conflict?" },
  { label: 'Tone', stub: "What's the tone?" },
  { label: 'Who holds power', stub: 'Who holds power, and who wants it?' },
  { label: 'First hook', stub: "What's the first adventure hook?" },
  { label: 'Something strange', stub: 'What makes this world strange or unique?' },
  { label: 'Starting place', stub: 'Where do the heroes start?' },
];

/** Thresholds (characters) for the setting-description quality nudge. */
export const SETTING_LENGTH_THRESHOLDS = { minimal: 80, solid: 300 } as const;

/**
 * Appends a question stub to the textarea value on its own line, followed by
 * a space so the GM can type the answer right after it.
 */
export function appendSeedQuestion(current: string, stub: string): string {
  const trimmedEnd = current.replace(/\s+$/, '');
  if (!trimmedEnd) return `${stub} `;
  return `${trimmedEnd}\n${stub} `;
}

function getSettingNudge(length: number): { tone: 'low' | 'mid' | 'good'; text: string } {
  if (length < SETTING_LENGTH_THRESHOLDS.minimal) {
    return { tone: 'low', text: 'A sentence or two gives the AI something to build on — try a seed question.' };
  }
  if (length < SETTING_LENGTH_THRESHOLDS.solid) {
    return { tone: 'mid', text: 'Good start. Answer another seed question or two for richer results.' };
  }
  return { tone: 'good', text: 'Plenty of detail for the AI to work with.' };
}

const NUDGE_TONE_CLASSES: Record<'low' | 'mid' | 'good', string> = {
  low: 'text-slate-400',
  mid: 'text-amber-400',
  good: 'text-emerald-400',
};

const GOOD_EXAMPLE = `Central conflict: The Salt Crown has shattered, and three river cities each hold a shard — whoever reunites it commands the tides.
Tone: Gritty and hopeful; low magic, high stakes, lots of banter.
Who holds power: Merchant-princes of Vessa, the drowned-god priesthood, and a smuggler queen nobody has seen in ten years.
First hook: A shard surfaces in a fishing net, and every faction learns about it the same night.`;

/** The quiet "← Back" / "Cancel" links above a step's heading. */
const NAV_LINK_CLASSES = 'min-h-10 text-slate-400 hover:text-slate-100';
const LABEL_CLASSES = 'block text-sm font-medium text-slate-400 mb-1.5';
const FIELD_CLASSES = `${inputBaseClasses} w-full px-3 py-2.5 text-base`;

// --- Template Selector Step ---

interface EntityCountBadgeProps {
  count: number;
  label: string;
  icon: React.ReactNode;
}

const EntityCountBadge: React.FC<EntityCountBadgeProps> = ({ count, label, icon }) => {
  if (count === 0) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] rounded-full border border-white/[0.07] bg-white/[0.04] text-slate-300 px-2 py-0.5">
      {icon}
      {count} {label}
    </span>
  );
};

interface TemplateCardProps {
  meta: TemplateMeta;
  onSelect: (id: string) => void;
  isLoading: boolean;
}

/** A pause for a screen reader between two phrases it reads as one description. */
function Pause(): React.JSX.Element {
  return <span className="sr-only">. </span>;
}

/** The ids of a template card's words that describe it, for those it has: see `TemplateCard`. */
function templateAboutIds(id: string, meta: TemplateMeta): string | undefined {
  const parts = [meta.subtitle && `${id}-subtitle`, meta.playstyle && `${id}-playstyle`, meta.description && `${id}-description`];
  return parts.filter(Boolean).join(' ') || undefined;
}

/**
 * The action's hit area extends across the card. Its name starts with its visible label,
 * and the subtitle, playstyle and synopsis are read as a separate description.
 */
const TemplateCard: React.FC<TemplateCardProps> = ({ meta, onSelect, isLoading }) => {
  const id = useId();
  const isLocal = 'isTestCampaign' in meta && (meta as TestCampaignMeta).isTestCampaign;
  return (
    <div
      className={`group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-slate-900 text-left shadow-card transition-[transform,border-color] duration-200 motion-safe:hover:-translate-y-0.5 hover:border-amber-300/30 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-amber-400/70 ${isLocal ? 'border-amber-300/30' : 'border-white/[0.07]'}`}
    >
      <TemplateCover id={meta.id} title={meta.title} playstyle={meta.playstyle} />
      <span className="flex flex-1 flex-col gap-3 p-5">
        <span className="block">
          <span className="block font-serif font-semibold text-slate-50 text-lg leading-tight">
            {meta.title}
            {isLocal && <span className="ml-2 font-sans text-[10px] font-medium bg-amber-400/15 text-amber-200 border border-amber-300/30 rounded px-1.5 py-0.5 align-middle">Local</span>}
          </span>
          <span id={`${id}-subtitle`} className="block text-amber-300/90 text-[11px] font-semibold uppercase tracking-[0.16em] mt-1">
            {meta.subtitle}
            <Pause />
          </span>
          {meta.playstyle && (
            <span id={`${id}-playstyle`} className="sr-only">
              {meta.playstyle}
              <Pause />
            </span>
          )}
          <span id={`${id}-description`} className="block text-slate-400 text-sm mt-2.5 leading-relaxed line-clamp-3">{meta.description}</span>
        </span>

        <span className="flex flex-wrap gap-1.5">
          <EntityCountBadge
            count={meta.entityCounts.npcs}
            label="NPCs"
            icon={<Icons.NPCs className="w-3 h-3" aria-hidden="true" />}
          />
          <EntityCountBadge
            count={meta.entityCounts.locations}
            label="Locations"
            icon={<Icons.Locations className="w-3 h-3" aria-hidden="true" />}
          />
          <EntityCountBadge
            count={meta.entityCounts.factions}
            label="Factions"
            icon={<Icons.Factions className="w-3 h-3" aria-hidden="true" />}
          />
          <EntityCountBadge
            count={meta.entityCounts.adventures}
            label={meta.entityCounts.adventures === 1 ? 'Adventure' : 'Adventures'}
            icon={<Icons.Adventures className="w-3 h-3" aria-hidden="true" />}
          />
          {meta.entityCounts.scenes > 0 && (
            <EntityCountBadge
              count={meta.entityCounts.scenes}
              label="Scenes"
              icon={<Icons.Scenes className="w-3 h-3" aria-hidden="true" />}
            />
          )}
          <EntityCountBadge
            count={meta.entityCounts.plots}
            label="Plots"
            icon={<Icons.Plot className="w-3 h-3" aria-hidden="true" />}
          />
        </span>

        <button
          type="button"
          onClick={() => onSelect(meta.id)}
          disabled={isLoading}
          aria-busy={isLoading || undefined}
          aria-label={`${isLoading ? 'Loading' : 'Use this template'}: ${meta.title}`}
          aria-describedby={templateAboutIds(id, meta)}
          className="mt-auto inline-flex items-center gap-1.5 pt-1 text-sm font-semibold text-amber-200 transition-colors after:absolute after:inset-0 group-hover:text-amber-100 focus:outline-hidden disabled:cursor-wait"
        >
          {isLoading ? (
            <>
              <Icons.Loader className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Loading…
            </>
          ) : (
            <>
              Use this template
              <Icons.ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </>
          )}
        </button>
      </span>
    </div>
  );
};

interface TemplateSelectorStepProps {
  onTemplateChosen: (templateId: string) => Promise<void>;
  onSkip: () => void;
  onCancel?: () => void;
  loadingTemplateId: string | null;
  error: string | null;
  headingRef: React.Ref<HTMLHeadingElement>;
}

const TemplateSelectorStep: React.FC<TemplateSelectorStepProps> = ({
  onTemplateChosen,
  onSkip,
  onCancel,
  loadingTemplateId,
  error,
  headingRef,
}) => {
  return (
    <div className="w-full max-w-4xl m-auto sm:py-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {onCancel && (
        <div className="mb-2">
          <Button type="button" variant="ghost" onClick={onCancel} className={`-ml-3 ${NAV_LINK_CLASSES}`}>
            <Icons.ArrowLeft className="w-4 h-4 mr-2" aria-hidden="true" />
            Back
          </Button>
        </div>
      )}

      <header className="mb-5 text-center sm:mb-8">
        <span className="hidden sm:inline-flex" aria-hidden="true"><BrandMark size={40} /></span>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-3xl font-semibold leading-tight text-balance text-slate-50 outline-none sm:mt-2 sm:text-5xl"
        >
          Start With a Template?
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-pretty text-sm leading-relaxed text-slate-300">
          Pick a world with characters, places and adventures ready to play, or build your own.
        </p>
        <Button type="button" variant="secondary" onClick={onSkip} className="mt-4">
          <Icons.Edit className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" />
          Start From Scratch
        </Button>
      </header>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-2.5 rounded-xl border border-red-400/25 bg-red-500/[0.08] px-4 py-3 text-sm text-red-200"
        >
          <Icons.AlertTriangle className="w-4 h-4 shrink-0 text-red-300" aria-hidden="true" />
          {error}
        </div>
      )}

      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-8">
        {getAllTemplateMeta().map(meta => (
          <li key={meta.id}>
            <TemplateCard
              meta={meta}
              onSelect={onTemplateChosen}
              isLoading={loadingTemplateId === meta.id}
            />
          </li>
        ))}
      </ul>

    </div>
  );
};

// --- Main Campaign Creator ---

function nonEmptyText(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

/** What a template fills in on the form. `officialSetting` only when it is one the creator offers. */
function templatePrefill(templateData: Record<string, unknown>) {
  const official = templateData.settingType === 'official' ? nonEmptyText(templateData.officialSetting) : undefined;
  return {
    title: nonEmptyText(templateData.title),
    setting: nonEmptyText(templateData.setting),
    officialSetting: official && OFFICIAL_SETTINGS.includes(official) ? official : undefined,
  };
}

type CreatorStep = 'template-select' | 'campaign-form';

function CampaignFormHeader({ headingRef }: { headingRef: React.Ref<HTMLHeadingElement> }) {
  return (
    <header className="mb-4 text-center sm:mb-6">
      <span className="hidden sm:inline-flex" aria-hidden="true"><BrandMark size={40} /></span>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="font-display text-3xl font-semibold leading-tight text-balance text-slate-50 outline-none sm:mt-2 sm:text-5xl"
      >
        Create Your Campaign
      </h1>
      <p className="mt-2 text-pretty text-sm text-slate-300">
        Choose a name and a setting. You can add adventures later.
      </p>
    </header>
  );
}

export const CampaignCreator: React.FC<CampaignCreatorProps> = ({
  onCreateCampaign,
  onTemplateSelected,
  initialTemplateId,
  onCancel,
}) => {
  const [step, setStep] = useState<CreatorStep>('template-select');
  const [title, setTitle] = useState('');
  const [settingType, setSettingType] = useState<SettingType>('official');
  const [officialSetting, setOfficialSetting] = useState(OFFICIAL_SETTINGS[0]);
  const [settingDescription, setSettingDescription] = useState('');
  const [dmStyle, setDmStyle] = useState<DmStyle>('standard');
  const [loadingTemplateId, setLoadingTemplateId] = useState<string | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const settingTextareaRef = useRef<HTMLTextAreaElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // True once the creator is gone (Back/Cancel, or unmounted): a template load
  // still in flight must not hand its data to App after that.
  const cancelledRef = useRef(false);
  // Invalidated on a newer template pick, Skip, Back or Cancel so a slow
  // template load never overwrites a blank form or later choice.
  const templateLoadTokenRef = useRef(0);
  useEffect(() => {
    // Set here, not only at the start: React's development double mount
    // (StrictMode) runs the clean-up and mounts the same creator again, and the
    // template load its first mount began is still wanted.
    cancelledRef.current = false;
    return () => {
      cancelledRef.current = true;
    };
  }, []);
  // A step change swaps the whole screen: hand focus to the new step's heading
  // so keyboard and screen-reader users start at its top (the control they
  // clicked is gone). Keyed on the previous step, so mount — StrictMode's
  // double-invoked effect included — never steals focus.
  const previousStepRef = useRef(step);
  useEffect(() => {
    if (previousStepRef.current === step) return;
    previousStepRef.current = step;
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  /** Pre-fills the form from the template and moves on to it, with the template's data attached. */
  function openFormWithTemplate(templateData: Record<string, unknown>) {
    const prefill = templatePrefill(templateData);
    if (prefill.title) setTitle(prefill.title);
    if (prefill.setting) setSettingDescription(prefill.setting);
    if (prefill.officialSetting) setOfficialSetting(prefill.officialSetting);
    setSettingType(prefill.officialSetting ? 'official' : 'custom');
    onTemplateSelected?.(templateData);
    setStep('campaign-form');
  }

  const handleTemplateChosen = async (templateId: string) => {
    const token = ++templateLoadTokenRef.current;
    const isStale = () => cancelledRef.current || templateLoadTokenRef.current !== token;
    setLoadingTemplateId(templateId);
    setTemplateError(null);
    try {
      const templateData = await loadTemplateData(templateId);
      if (isStale()) return;
      if (templateData) openFormWithTemplate(templateData);
      else setTemplateError('Failed to load template. Please try again.');
    } catch (err) {
      if (isStale()) return;
      console.error('Template load error:', err);
      setTemplateError('Failed to load template. Please try again.');
    } finally {
      if (templateLoadTokenRef.current === token) {
        setLoadingTemplateId(null);
      }
    }
  };

  // Auto-load a template chosen before the creator opened (Welcome screen).
  // The ref guard keeps StrictMode's double-invoked effect from loading twice.
  const initialTemplateHandledRef = useRef(false);
  useEffect(() => {
    if (initialTemplateId && !initialTemplateHandledRef.current) {
      initialTemplateHandledRef.current = true;
      void handleTemplateChosen(initialTemplateId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only by design
  }, []);

  const handleInsertSeedQuestion = (stub: string) => {
    const next = appendSeedQuestion(settingDescription, stub);
    setSettingDescription(next);
    // Put the caret at the end so the GM can answer straight away.
    requestAnimationFrame(() => {
      const el = settingTextareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(next.length, next.length);
      }
    });
  };

  // onTemplateSelected(null) stops the
  // bulk-import, but it does not undo the form pre-fill handleTemplateChosen
  // performed (title/settingDescription/settingType/officialSetting). Without
  // this, a GM who backs out of a template and picks "Start From Scratch"
  // still submits with the template's title and world description attached.
  const resetTemplatePrefill = () => {
    setTitle('');
    setSettingDescription('');
    setSettingType('official');
    setOfficialSetting(OFFICIAL_SETTINGS[0]);
  };

  const handleSkipTemplate = () => {
    templateLoadTokenRef.current += 1;
    setLoadingTemplateId(null);
    if (onTemplateSelected) {
      onTemplateSelected(null);
    }
    resetTemplatePrefill();
    setStep('campaign-form');
  };

  const handleBackToTemplates = () => {
    templateLoadTokenRef.current += 1;
    setLoadingTemplateId(null);
    if (onTemplateSelected) {
      onTemplateSelected(null);
    }
    resetTemplatePrefill();
    setStep('template-select');
  };

  // Leaving the creator must retract a picked template too for the
  // same reason: App imports pending template data into whichever campaign
  // next reaches 'editing' — which, after a cancel, is the one the GM returns to.
  const handleCancel = onCancel
    ? () => {
      cancelledRef.current = true;
      templateLoadTokenRef.current += 1;
      setLoadingTemplateId(null);
        if (onTemplateSelected) {
        onTemplateSelected(null);
      }
      onCancel();
    }
    : undefined;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onCreateCampaign(title, settingDescription, settingType, settingType === 'official' ? officialSetting : undefined, dmStyle);
  };

  if (step === 'template-select') {
    return (
      // A scroll container of its own; `m-auto` on the content centres it when it
      // fits and lets it scroll from the top when it doesn't (justify-center
      // pushed an overflowing form above the reachable scroll area). Keyed by
      // step so each step opens scrolled to its top, not where the last one was.
      <div key="template-select" data-workspace-main="" className="flex-1 overflow-y-auto flex flex-col items-center p-4">
        <TemplateSelectorStep
          onTemplateChosen={handleTemplateChosen}
          onSkip={handleSkipTemplate}
          onCancel={handleCancel}
          loadingTemplateId={loadingTemplateId}
          error={templateError}
          headingRef={headingRef}
        />
      </div>
    );
  }

  // Campaign form step
  return (
    <div key="campaign-form" data-workspace-main="" className="flex-1 overflow-y-auto flex flex-col items-center p-4">
      <div className="w-full max-w-2xl m-auto sm:py-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="ghost" onClick={handleBackToTemplates} className={`-ml-3 ${NAV_LINK_CLASSES}`}>
            <Icons.ArrowLeft className="w-4 h-4 mr-2" aria-hidden="true" />
            <span><span className="max-sm:sr-only">Back to</span> Templates</span>
          </Button>
          {handleCancel && (
            <Button type="button" variant="ghost" onClick={handleCancel} className={`-mr-3 ${NAV_LINK_CLASSES}`}>
              Cancel
            </Button>
          )}
        </div>

        <CampaignFormHeader headingRef={headingRef} />

        <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-white/[0.07] bg-slate-900 p-3 shadow-card sm:p-8">
          {/* Campaign Title */}
          <div>
            <label htmlFor="campaign-creator-title" className={LABEL_CLASSES}>Campaign Title</label>
            <input
              id="campaign-creator-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={FIELD_CLASSES}
              placeholder="The Sundered Crown"
              required
            />
          </div>

          {/* Setting Type */}
          <fieldset className="min-w-0">
            <legend className={LABEL_CLASSES}>Setting Type</legend>
            <div className="flex flex-wrap gap-x-6">
              <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-300">
                <input
                  type="radio"
                  name="settingType"
                  value="official"
                  checked={settingType === 'official'}
                  onChange={() => setSettingType('official')}
                  className="h-4 w-4 cursor-pointer"
                />
                Official Setting
              </label>
              <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-300">
                <input
                  type="radio"
                  name="settingType"
                  value="custom"
                  checked={settingType === 'custom'}
                  onChange={() => setSettingType('custom')}
                  className="h-4 w-4 cursor-pointer"
                />
                Custom World
              </label>
            </div>
          </fieldset>

          {settingType === 'official' && (
            <div className="animate-in fade-in slide-in-from-top-2 duration-200">
              <label htmlFor="campaign-creator-official-setting" className={LABEL_CLASSES}>Select Setting</label>
              <select
                id="campaign-creator-official-setting"
                value={officialSetting}
                onChange={(e) => setOfficialSetting(e.target.value)}
                className={FIELD_CLASSES}
              >
                {OFFICIAL_SETTINGS.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <p className="text-xs text-slate-400 mt-1.5 flex items-center gap-1.5">
                <Icons.Sparkles className="w-3 h-3 flex-shrink-0 text-amber-300" aria-hidden="true" />
                Official settings use AI-assisted canon knowledge for lore generation.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="campaign-setting-description" className={LABEL_CLASSES}>
              {settingType === 'official' ? 'Supplemental Lore & Artifacts' : 'World Setting Description'}
            </label>
            {settingType === 'custom' && (
              <div className="mb-2 animate-in fade-in duration-200">
                    <p id="seed-questions-hint" className="text-xs text-slate-400 mb-1.5">
                      Not sure where to start? Add a question, then answer it:
                    </p>
                <div role="group" aria-label="Seed questions" className="flex flex-wrap gap-1.5">
                  {SEED_QUESTIONS.map(q => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => handleInsertSeedQuestion(q.stub)}
                          aria-label={`${q.label}. Add question: ${q.stub}`}
                          className="inline-flex min-h-8 pointer-coarse:min-h-11 items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1 text-xs text-slate-300 transition-colors hover:border-amber-300/30 hover:bg-amber-400/[0.06] hover:text-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                    >
                      <Icons.Plus className="w-3 h-3" aria-hidden="true" />
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <textarea
              id="campaign-setting-description"
              ref={settingTextareaRef}
              value={settingDescription}
              onChange={(e) => setSettingDescription(e.target.value)}
              rows={settingType === 'custom' ? 7 : 5}
              aria-describedby={settingType === 'custom' ? 'setting-length-nudge' : undefined}
              className={twMerge(textareaBaseClasses, 'w-full px-3 py-2.5 text-base leading-relaxed resize-y')}
              placeholder={settingType === 'official'
                ? "Add your own homebrew lore, artifacts, or deviations from the official canon here..."
                : "A high-level description of the world, its history, and its current state..."}
            />
            {settingType === 'custom' && (() => {
              const nudge = getSettingNudge(settingDescription.trim().length);
              return (
                <>
                  <p
                    id="setting-length-nudge"
                    className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs"
                  >
                    <span className={NUDGE_TONE_CLASSES[nudge.tone]} aria-live="polite" data-testid="setting-quality-nudge">{nudge.text}</span>
                        <span className="text-slate-400 tabular-nums" data-testid="setting-char-count">
                          {settingDescription.length} characters
                        </span>
                  </p>
                  <details className="mt-2 group rounded-xl border border-white/[0.07] bg-white/[0.025]">
                    <summary className="flex min-h-10 cursor-pointer select-none list-none items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-400 hover:text-amber-200 [&::-webkit-details-marker]:hidden">
                      <Icons.ChevronRight className="w-3.5 h-3.5 transition-transform group-open:rotate-90" aria-hidden="true" />
                      What good looks like
                    </summary>
                    <div className="px-3 pb-3">
                      <p className="text-xs text-slate-400 mb-1.5">
                        Short, specific answers beat long history lessons. Something like:
                      </p>
                      <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed border-l-2 border-amber-300/30 pl-2.5">
                        {GOOD_EXAMPLE}
                      </p>
                    </div>
                  </details>
                </>
              );
            })()}
          </div>

          <DmStylePicker value={dmStyle} onChange={setDmStyle} />

          <Button type="submit" size="lg" className="w-full">
            <Icons.Campaign className="w-4 h-4 mr-2" aria-hidden="true" />
            Weave Campaign
          </Button>
        </form>
      </div>
    </div>
  );
};
