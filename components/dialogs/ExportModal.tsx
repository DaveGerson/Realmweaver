
import React, { useState } from 'react';
import { Icons } from '../common/Icons';
import { DialogShell } from '../common/DialogShell';
import { DialogPanel, DialogHeader, DialogBody } from '../common/DialogFrame';
import { useToast } from '@/hooks/useToast';
import type { ExportValidationResult } from '@/services/importExportService';

export interface ExportEntityCounts {
  npcs: number;
  locations: number;
  factions: number;
  items: number;
  adventures: number;
  articles: number;
  sessionLogs: number;
  plots: number;
  playerCharacters: number;
  secrets: number;
  notes: number;
  /** The pictures the records link to on this computer. A file holds the links alone. */
  pictures: number;
}

interface ExportModalProps {
  onClose: () => void;
  onExportJson: () => ExportValidationResult;
  onExportObsidian: () => void;
  campaignTitle: string;
  entityCounts?: ExportEntityCounts;
}

/** "1 adventure", "3 adventures". */
const countLabel = (count: number, singular: string, plural: string) =>
  `${count} ${count === 1 ? singular : plural}`;

/** The parts of the campaign that will travel, in the order a GM thinks of them. */
const COUNT_PARTS: Array<[keyof ExportEntityCounts, string, string]> = [
  ['npcs', 'NPC', 'NPCs'],
  ['locations', 'location', 'locations'],
  ['factions', 'faction', 'factions'],
  ['adventures', 'adventure', 'adventures'],
  ['items', 'item', 'items'],
  ['articles', 'article', 'articles'],
  ['sessionLogs', 'session log', 'session logs'],
  ['plots', 'plot', 'plots'],
  ['playerCharacters', 'PC', 'PCs'],
  ['secrets', 'lead', 'leads'],
  ['notes', 'note', 'notes'],
];

export const ExportModal: React.FC<ExportModalProps> = ({
  onClose,
  onExportJson,
  onExportObsidian,
  campaignTitle,
  entityCounts,
}) => {
  const [loadingFormat, setLoadingFormat] = useState<'json' | 'obsidian' | null>(null);
  const { addToast } = useToast();

  const handleExport = async (format: 'json' | 'obsidian') => {
    setLoadingFormat(format);
    try {
      if (format === 'json') {
        const result = onExportJson();
        if (!result.roundTripOk && result.warning) {
          // Round-trip verification failed — show warning but still close
          // (download already triggered inside exportCampaignAsJson)
          addToast(result.warning, 'error');
        } else {
          addToast(`"${campaignTitle}" exported as a JSON file.`, 'success');
        }
      } else {
        onExportObsidian();
        addToast(`"${campaignTitle}" exported as Obsidian Markdown.`, 'success');
      }
      onClose();
    } catch (err) {
      console.error('Export failed:', err);
      addToast('Export failed. Please try again.', 'error');
    } finally {
      setLoadingFormat(null);
    }
  };

  const totalEntities = entityCounts
    ? COUNT_PARTS.reduce((sum, [key]) => sum + entityCounts[key], 0)
    : null;

  const breakdown = entityCounts
    ? COUNT_PARTS
        .filter(([key]) => entityCounts[key] > 0)
        .map(([key, singular, plural]) => countLabel(entityCounts[key], singular, plural))
        .join(', ')
    : '';

  const isLoading = loadingFormat !== null;
  // An export in flight finishes (and closes the dialog) on its own.
  const handleClose = () => {
    if (!isLoading) onClose();
  };

  return (
    <DialogShell isOpen={true} onClose={handleClose} ariaLabel="Export Campaign">
      <DialogPanel size="sm">
        <DialogHeader
          icon="FileDown"
          title="Export Campaign"
          titleId="export-campaign-title"
          description={
            <>
              Choose a format for <span className="font-semibold text-slate-200">{campaignTitle}</span>.
            </>
          }
          onClose={handleClose}
          closeLabel="Close"
        />
        <DialogBody className="space-y-4">
          {totalEntities !== null && (
            <p className="text-xs leading-relaxed text-slate-400">
              {totalEntities === 0
                ? 'No records yet — the export holds the campaign setting.'
                : `${countLabel(totalEntities, 'record', 'records')} will be included${breakdown ? ` (${breakdown})` : ''}.`}
            </p>
          )}
          {entityCounts && entityCounts.pictures > 0 && (
            <p className="text-xs leading-relaxed text-amber-200">
              {entityCounts.pictures === 1
                ? '1 picture stays on this computer. The JSON file holds a link to it, not the picture.'
                : `${entityCounts.pictures} pictures stay on this computer. The JSON file holds links to them, not the pictures.`}
            </p>
          )}
          <div className="space-y-3">
            <ExportOption
              icon={Icons.FileCode}
              title="JSON file"
              description="A backup of your campaign’s records. Use this to save your work or move it to another device."
              onClick={() => handleExport('json')}
              isLoading={loadingFormat === 'json'}
              disabled={isLoading}
            />
            <ExportOption
              icon={Icons.FileText}
              title="Obsidian Markdown"
              description="One file to read, print or open in Obsidian, with your people, places, leads, plots, notes, characters, house rules and session records. It holds your secrets, so don’t hand it to players. Full character sheets, stat blocks, fight details, dice rolls and your style, voice and table settings are only in the JSON file."
              onClick={() => handleExport('obsidian')}
              isLoading={loadingFormat === 'obsidian'}
              disabled={isLoading}
            />
          </div>
        </DialogBody>
      </DialogPanel>
    </DialogShell>
  );
};

interface ExportOptionProps {
  icon: React.ElementType;
  title: string;
  description: string;
  onClick: () => void;
  isLoading: boolean;
  disabled: boolean;
}

const ExportOption: React.FC<ExportOptionProps> = ({
  icon: Icon,
  title,
  description,
  onClick,
  isLoading,
  disabled,
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-busy={isLoading || undefined}
    className="group flex w-full items-start gap-3.5 rounded-xl border border-white/[0.07] bg-white/[0.025] p-4 text-left transition-colors hover:border-amber-300/30 hover:bg-white/[0.045] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-white/[0.07] disabled:hover:bg-white/[0.025]"
  >
    {isLoading ? (
      <Icons.Loader className="mt-0.5 h-5 w-5 flex-shrink-0 animate-spin text-amber-300" aria-hidden="true" />
    ) : (
      <Icon className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-300" aria-hidden="true" />
    )}
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-semibold text-slate-100">{title}</span>
      <span className="mt-1 block text-sm leading-relaxed text-slate-400">{description}</span>
    </span>
    <Icons.ChevronRight
      className="mt-0.5 h-4 w-4 flex-shrink-0 self-center text-slate-500 transition-[color,transform] group-hover:translate-x-0.5 group-hover:text-amber-200"
      aria-hidden="true"
    />
  </button>
);
