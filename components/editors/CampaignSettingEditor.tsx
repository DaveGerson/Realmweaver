
import React, { useState, useEffect, useRef } from 'react';
import { twMerge } from 'tailwind-merge';
import type { Campaign, SettingType, TableRunMetadata } from '../../types/index';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { analyzeWritingStyle } from '../../services/aiService';
import { campaignService } from '../../services/campaignService';

interface CampaignSettingEditorProps {
  campaign: Campaign;
  onUpdate: (data: Partial<Campaign>) => void;
  isMockMode?: boolean;
  campaignContext?: string;
  onSetStyleProfile?: (profile: string) => void;
  onClearStyleProfile?: () => void;
}

const OFFICIAL_SETTINGS = [
  "Forgotten Realms",
  "Ravenloft",
  "Eberron",
  "DragonLance",
  "Crooked Moon",
  "Warhammer Old World"
];

const STYLE_THRESHOLD = 5;

const SETTING_TYPE_OPTIONS: ReadonlyArray<{ value: SettingType; label: string }> = [
  { value: 'custom', label: 'Custom World' },
  { value: 'official', label: 'Official Setting' },
];

const labelClasses = 'block text-sm font-medium text-slate-400 mb-1.5';
const fieldClasses = `${inputBaseClasses} w-full px-3 py-2 text-base`;

function buildTableRun(
  current: TableRunMetadata | undefined,
  patch: Partial<TableRunMetadata>,
): TableRunMetadata {
  const { scheduleLabel, divergedFromModule, divergenceNote, ...rest } = { ...current, ...patch };
  return {
    ...rest,
    mode: rest.mode ?? 'human',
    ...(scheduleLabel?.trim() && { scheduleLabel: scheduleLabel.trim() }),
    ...(divergedFromModule && { divergedFromModule }),
    ...(divergenceNote?.trim() && { divergenceNote: divergenceNote.trim() }),
  };
}

export const CampaignSettingEditor: React.FC<CampaignSettingEditorProps> = ({
  campaign,
  onUpdate,
  isMockMode = false,
  campaignContext,
  onSetStyleProfile,
  onClearStyleProfile,
}) => {
  const [formData, setFormData] = useState({
    title: campaign.title,
    setting: campaign.setting,
    settingType: campaign.settingType,
    officialSetting: campaign.officialSetting || OFFICIAL_SETTINGS[0],
    gcpApiKey: campaign.gcpApiKey || '',
  });
  const [tableScheduleLabel, setTableScheduleLabel] = useState(campaign.tableRun?.scheduleLabel ?? '');
  const [tableDivergenceNote, setTableDivergenceNote] = useState(campaign.tableRun?.divergenceNote ?? '');

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  // Tracks the last `campaign` prop we've reconciled against, so incoming prop
  // updates can be merged field-by-field instead of overwriting formData wholesale.
  const prevCampaignRef = useRef(campaign);

  useEffect(() => {
    const prevCampaign = prevCampaignRef.current;
    if (prevCampaign !== campaign) {
      // The campaign object changed (e.g. an async action elsewhere mutated it).
      // Only adopt fields the user hasn't started editing since the last sync —
      // any field where formData still matches what we last derived from
      // `campaign`. Fields the user has locally changed (unblurred edits) are preserved.
      setFormData(prev => {
        const merged = { ...prev };
        if (prev.title === prevCampaign.title) merged.title = campaign.title;
        if (prev.setting === prevCampaign.setting) merged.setting = campaign.setting;
        if (prev.settingType === prevCampaign.settingType) merged.settingType = campaign.settingType;
        if (prev.officialSetting === (prevCampaign.officialSetting || OFFICIAL_SETTINGS[0])) {
          merged.officialSetting = campaign.officialSetting || OFFICIAL_SETTINGS[0];
        }
        if (prev.gcpApiKey === (prevCampaign.gcpApiKey || '')) merged.gcpApiKey = campaign.gcpApiKey || '';
        return merged;
      });
      setTableScheduleLabel(prev =>
        prev === (prevCampaign.tableRun?.scheduleLabel ?? '')
          ? (campaign.tableRun?.scheduleLabel ?? '')
          : prev,
      );
      setTableDivergenceNote(prev =>
        prev === (prevCampaign.tableRun?.divergenceNote ?? '')
          ? (campaign.tableRun?.divergenceNote ?? '')
          : prev,
      );
    }
    prevCampaignRef.current = campaign;
  }, [campaign]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleBlur = () => {
    if (
      formData.title !== campaign.title ||
      formData.setting !== campaign.setting ||
      formData.settingType !== campaign.settingType ||
      formData.officialSetting !== (campaign.officialSetting || OFFICIAL_SETTINGS[0]) ||
      formData.gcpApiKey !== (campaign.gcpApiKey || '')
    ) {
      const { officialSetting, ...rest } = formData;
      onUpdate(formData.settingType === 'official' ? formData : rest);
    }
  };

  const toggleSettingType = (type: SettingType) => {
    // Re-pressing the active segment is not an edit — no phantom store write.
    if (type === formData.settingType) return;
    setFormData(prev => ({ ...prev, settingType: type }));
    const { officialSetting, ...rest } = formData;
    onUpdate(type === 'official' ? { ...formData, settingType: type } : { ...rest, settingType: type });
  };

  const totalEntities =
    campaign.npcs.length +
    campaign.locations.length +
    campaign.factions.length +
    campaign.items.length +
    campaign.articles.length +
    campaign.adventures.length;

  const canGenerateStyle = totalEntities >= STYLE_THRESHOLD;

  const handleRegenerateStyle = async () => {
    if (!onSetStyleProfile) return;
    // The profile is this document's, whichever one is open when the answer arrives.
    const docId = campaign.id;
    setIsAnalyzing(true);
    setAnalyzeError(null);
    try {
      const samples: string[] = [
        ...campaign.npcs.slice(0, 10).map(n => n.description).filter(Boolean),
        ...campaign.locations.slice(0, 5).map(l => l.description).filter(Boolean),
        ...campaign.adventures.slice(0, 3).map(a => a.hook).filter(Boolean),
      ] as string[];

      if (samples.length === 0) {
        setAnalyzeError('No descriptive text found in entities. Add descriptions to NPCs, locations, or adventures first.');
        return;
      }

      const profile = await analyzeWritingStyle(samples, isMockMode, campaignContext);
      if (profile) {
        campaignService.inDocument(docId, () => onSetStyleProfile(profile));
      } else {
        setAnalyzeError('Analysis returned an empty result. Try again after adding more content.');
      }
    } catch (err) {
      console.error('[StyleMatching] Regeneration failed:', err);
      setAnalyzeError('Analysis failed. Check your connection or try again.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleClearStyle = () => {
    if (onClearStyleProfile) {
      onClearStyleProfile();
    }
    setAnalyzeError(null);
  };

  return (
    <div className="space-y-6 bg-slate-900/55 p-5 sm:p-6 rounded-2xl border border-white/[0.06] shadow-card max-w-3xl">
      <div>
        <label htmlFor="campaign-setting-title" className={labelClasses}>Campaign Title</label>
        <input
          id="campaign-setting-title"
          type="text"
          name="title"
          value={formData.title}
          onChange={handleChange}
          onBlur={handleBlur}
          className={fieldClasses}
        />
      </div>

      <div>
        <p id="campaign-setting-type-label" className={labelClasses}>Setting Configuration</p>
        {/* A segmented control: one pressed segment, lifted — not two amber buttons. */}
        <div
          role="group"
          aria-labelledby="campaign-setting-type-label"
          className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-white/[0.08] bg-slate-950/50 p-1"
        >
          {SETTING_TYPE_OPTIONS.map(option => {
            const isActive = formData.settingType === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isActive}
                onClick={() => toggleSettingType(option.value)}
                className={`min-h-9 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                  isActive
                    ? 'bg-white/[0.08] text-slate-50 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {formData.settingType === 'official' && (
        <div className="animate-in fade-in slide-in-from-top-2 duration-200">
          <label htmlFor="campaign-setting-official" className={labelClasses}>Official Setting</label>
          <select
            id="campaign-setting-official"
            name="officialSetting"
            value={formData.officialSetting}
            onChange={handleChange}
            onBlur={handleBlur}
            className={fieldClasses}
          >
            {OFFICIAL_SETTINGS.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <p className="text-xs text-slate-400 mt-1.5 flex items-center gap-1.5">
            <Icons.Sparkles className="w-3 h-3 flex-shrink-0 text-amber-300" aria-hidden="true" />
            Generators will use official setting context to ensure accuracy with {formData.officialSetting} lore.
          </p>
        </div>
      )}

      <div>
        <label htmlFor="campaign-setting-synopsis" className={labelClasses}>
          {formData.settingType === 'official' ? 'Supplemental Lore & Artifacts (Overrides Canon)' : 'World Setting Synopsis'}
        </label>
        <textarea
          id="campaign-setting-synopsis"
          name="setting"
          value={formData.setting}
          onChange={handleChange}
          onBlur={handleBlur}
          rows={12}
          className={twMerge(textareaBaseClasses, 'w-full px-3 py-2 text-base leading-relaxed resize-y')}
          placeholder={formData.settingType === 'official' ? "Add your own homebrew lore, artifacts, or deviations from the official canon here..." : "A high-level description of the world, its history, and its current state..."}
        />
      </div>

      {/* Google Cloud API Key (for audio transcription only) */}
      <div className="border-t border-white/[0.06] pt-6">
        <div className="flex items-center gap-2 mb-3">
          <Icons.Mic className="w-4 h-4 text-amber-300" aria-hidden="true" />
          <h3 id="campaign-setting-gcp-label" className="text-sm font-semibold text-slate-200">Google Cloud API Key (optional)</h3>
        </div>
        <input
          type="password"
          name="gcpApiKey"
          value={formData.gcpApiKey}
          onChange={handleChange}
          onBlur={handleBlur}
          aria-labelledby="campaign-setting-gcp-label"
          aria-describedby="campaign-setting-gcp-help"
          placeholder="Paste your GCP API key here..."
          className={`${inputBaseClasses} w-full px-3 py-2 font-mono text-sm`}
        />
        <p id="campaign-setting-gcp-help" className="text-xs text-slate-500 mt-1.5">
          Enables real-time audio transcription in Session Logs. Your key is stored locally and never sent to our servers.
        </p>
      </div>

      {/* Writing Style Section */}
      <div className="border-t border-white/[0.06] pt-6">
        <div className="flex items-center gap-2 mb-3">
          <Icons.Edit className="w-4 h-4 text-amber-300" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-200">Writing Style Profile</h3>
        </div>

        {campaign.styleProfile ? (
          <div className="space-y-3">
            <blockquote className="border-l-2 border-amber-300/40 pl-4 pr-3 py-2 bg-white/[0.025] rounded-r-lg font-serif text-sm text-slate-300 italic leading-relaxed">
              {campaign.styleProfile}
            </blockquote>
            <p className="text-xs text-slate-500">
              This profile is injected into all AI generation prompts to match your writing voice.
            </p>
            {analyzeError && (
              <p className="text-xs text-red-300 flex items-center gap-1.5">
                <Icons.AlertTriangle className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                {analyzeError}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleRegenerateStyle}
                disabled={isAnalyzing || !canGenerateStyle}
              >
                {isAnalyzing ? (
                  <Icons.Loader className="w-3 h-3 animate-spin mr-1.5" />
                ) : (
                  <Icons.Sparkles className="w-3 h-3 mr-1.5" />
                )}
                {isAnalyzing ? 'Analyzing...' : 'Regenerate'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleClearStyle}
                disabled={isAnalyzing}
              >
                <Icons.X className="w-3 h-3 mr-1.5" />
                Clear
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {canGenerateStyle ? (
              <p className="text-sm text-slate-400">
                No style profile yet. Generate one to have the AI match your writing voice in all future content.
              </p>
            ) : (
              <p className="text-sm text-slate-500 italic">
                Style profile will generate automatically after {STYLE_THRESHOLD}+ entities are created.
                You currently have {totalEntities}.
              </p>
            )}
            {analyzeError && (
              <p className="text-xs text-red-300 flex items-center gap-1.5">
                <Icons.AlertTriangle className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                {analyzeError}
              </p>
            )}
            {canGenerateStyle && (
              <Button
                variant="primary"
                size="sm"
                onClick={handleRegenerateStyle}
                disabled={isAnalyzing}
              >
                {isAnalyzing ? (
                  <Icons.Loader className="w-3 h-3 animate-spin mr-1.5" />
                ) : (
                  <Icons.Sparkles className="w-3 h-3 mr-1.5" />
                )}
                {isAnalyzing ? 'Analyzing your writing...' : 'Generate Style Profile'}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* This table: the group this copy of the campaign is run for */}
      <div className="border-t border-white/[0.06] pt-6 space-y-5">
        <div>
          <div className="flex items-center gap-2">
            <Icons.PlayerCharacters className="w-4 h-4 text-amber-300" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-200">This table</h3>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Which group you run this campaign for, and where they have left the written story.
          </p>
        </div>

          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="table-run-schedule" className={labelClasses}>
                  When you play <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="table-run-schedule"
                  type="text"
                  maxLength={120}
                  value={tableScheduleLabel}
                  onChange={(e) => setTableScheduleLabel(e.target.value)}
                  onBlur={() => {
                    if (tableScheduleLabel.trim() !== (campaign.tableRun?.scheduleLabel ?? '').trim()) {
                      onUpdate({
                        tableRun: buildTableRun(campaign.tableRun, {
                          scheduleLabel: tableScheduleLabel,
                          divergenceNote: tableDivergenceNote,
                        }),
                      });
                    }
                  }}
                  placeholder="e.g. Tuesdays 7pm"
                  className={fieldClasses}
                />
              </div>

              <div className="flex flex-col justify-end">
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-white/[0.08] bg-slate-950/45 px-3.5 py-2 text-sm text-slate-200 transition-colors hover:border-amber-300/30">
                  <input
                    type="checkbox"
                    checked={campaign.tableRun?.divergedFromModule === true}
                    onChange={(e) =>
                      onUpdate({
                        tableRun: buildTableRun(campaign.tableRun, {
                          divergedFromModule: e.target.checked,
                          scheduleLabel: tableScheduleLabel,
                          divergenceNote: tableDivergenceNote,
                        }),
                      })
                    }
                    className="h-4 w-4 rounded border-white/20 bg-slate-900 text-amber-300 focus:ring-amber-400/70"
                  />
                  <span>Off the written path</span>
                </label>
              </div>
            </div>

            {(campaign.tableRun?.divergedFromModule === true || Boolean(tableDivergenceNote.trim())) && (
              <div>
                <label htmlFor="table-run-divergence-note" className={labelClasses}>
                  Where they went off it <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <textarea
                  id="table-run-divergence-note"
                  rows={2}
                  maxLength={500}
                  value={tableDivergenceNote}
                  onChange={(e) => setTableDivergenceNote(e.target.value)}
                  onBlur={() => {
                    if (tableDivergenceNote.trim() !== (campaign.tableRun?.divergenceNote ?? '').trim()) {
                      onUpdate({
                        tableRun: buildTableRun(campaign.tableRun, {
                          scheduleLabel: tableScheduleLabel,
                          divergenceNote: tableDivergenceNote,
                        }),
                      });
                    }
                  }}
                  placeholder="Where did this table leave the written module or forge its own path?"
                  className={twMerge(textareaBaseClasses, 'w-full px-3 py-2 text-sm leading-relaxed resize-y')}
                />
              </div>
            )}
          </div>
      </div>
    </div>
  );
};
