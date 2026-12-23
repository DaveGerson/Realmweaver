
import React, { useState, useEffect, useId, useSyncExternalStore } from 'react';
import type { Note } from '../../types/index';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { PageTitle } from '../common/PageHeader';
import { inputBaseClasses } from '../common/Textarea';
import { MentionInput } from '../common/MentionInput';
import { LinkedTextWell } from '../common/LinkedTextWell';
import { fieldLabelClasses } from '../common/fieldStyles';
import { RegenerateButton } from '../common/RegenerateButton';
import { buildEntityContext } from '../../utils/entityUtils';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { NoteRecords } from './NoteRecords';
import { useRecordDraft } from './record/useRecordDraft';
import { campaignService } from '@/services/campaignService';
import { UNTITLED_NOTE } from '@/utils/backlinkUtils';
import type { QuickCardEntityType } from '../common/EntityQuickCard';

// ─── Save Status Indicator ────────────────────────────────────────────────────

const SaveStatusIndicator: React.FC = () => {
  const { saveStatus } = useSyncExternalStore(
    campaignService.subscribe,
    campaignService.getState,
  );
  const [showSaved, setShowSaved] = useState(false);

  useEffect(() => {
    if (saveStatus === 'saved') {
      setShowSaved(true);
      const t = setTimeout(() => setShowSaved(false), 2000);
      return () => clearTimeout(t);
    }
  }, [saveStatus]);

  if (saveStatus === 'saving') {
    return (
      <span className="flex items-center gap-1 text-xs text-slate-400">
        <Icons.Loader className="w-3 h-3 animate-spin" />
        Saving…
      </span>
    );
  }
  if (saveStatus === 'error') {
    return <span className="text-xs text-red-400">Save error</span>;
  }
  if (showSaved) {
    return <span className="text-xs text-slate-400 transition-opacity duration-500">Saved</span>;
  }
  return null;
};

// ─── Props ────────────────────────────────────────────────────────────────────

interface NoteEditorProps {
  /**
   * Rendered as the live preview of an unsaved draft: no page header and no
   * Delete. The synthetic `id: 'preview'` counts too.
   */
  isPreview?: boolean;
  note: Note;
  onUpdate: (id: string, updatedData: Partial<Note>) => void;
  onDelete: (id: string) => void;
  isMockMode: boolean;
  campaignContext?: string;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

// ─── Editor ───────────────────────────────────────────────────────────────────

const NOTE_MENTION_FIELDS = ['content'] as const;

export const NoteEditor: React.FC<NoteEditorProps> = ({ note, onUpdate, onDelete, isMockMode, campaignContext, onNavigate, isPreview = false }) => {
  const isDraftPreview = isPreview || note.id === 'preview';
  const { confirm } = useConfirmDialog();
  const contentId = useId();
  const { campaigns, activeCampaignId } = useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  const campaign = campaigns.find(({ id }) => id === activeCampaignId);

  // The words save themselves a moment after the GM stops, and always before another note opens or
  // the page closes. The title and tags save when their box is left.
  const { form, write, writeNow, hold, mentionCandidates, onMentionedIds } =
    useRecordDraft<Note>({ record: note, onUpdate, campaign, mentionFields: NOTE_MENTION_FIELDS });

  const handleTitleBlur = () => {
    if (form.title !== note.title) writeNow({ title: form.title });
  };

  // The raw split shows while typing, so a trailing comma can be typed. What is kept is trimmed,
  // without empty or repeated tags, and the box shows that list even when it is what was saved.
  const handleTagsBlur = () => {
    const tags = Array.from(new Set(form.tags.map(t => t.trim()).filter(Boolean)));
    if (tags.join(',') === note.tags.join(',')) hold({ tags });
    else writeNow({ tags });
  };

  const handleDelete = async () => {
    const confirmed = await confirm('Delete Note', 'Are you sure you want to delete this note?', { variant: 'danger' });
    if (confirmed) {
      onDelete(note.id);
    }
  };

  const noteEntityContext = buildEntityContext('note', form);

  return (
    <div className="p-6 md:p-8 h-full overflow-y-auto custom-scrollbar space-y-8 animate-fade-in">
      {!isDraftPreview && (
        <header className="flex flex-wrap justify-between items-start gap-x-4 gap-y-3">
          <div className="min-w-0 space-y-1">
            <PageTitle eyebrow="Campaign note" icon="Notes" title={form.title || UNTITLED_NOTE} />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-xs text-slate-500">Last modified: {new Date(note.lastModified).toLocaleString()}</p>
              <SaveStatusIndicator />
            </div>
          </div>
          <Button variant="danger" size="sm" onClick={handleDelete}>
            <Icons.Trash className="w-3.5 h-3.5 mr-2" />
            Delete Note
          </Button>
        </header>
      )}

      <div className="space-y-6 bg-slate-900/55 p-4 sm:p-6 rounded-2xl border border-white/[0.06] shadow-card">
        <div>
          <label className={`${fieldLabelClasses} mb-1.5`}>Title</label>
          <input
            type="text"
            name="title"
            value={form.title}
            onChange={e => hold({ title: e.target.value })}
            onBlur={handleTitleBlur}
            className={`${inputBaseClasses} w-full px-3 py-2 text-lg font-semibold`}
            placeholder="Note Title..."
          />
        </div>

        <div>
          <label className={`${fieldLabelClasses} mb-1.5`}>Tags (comma separated)</label>
          <input
            type="text"
            name="tags"
            value={form.tags.join(', ')}
            onChange={e => hold({ tags: e.target.value.split(',').map(t => t.trim()) })}
            onBlur={handleTagsBlur}
            className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
            placeholder="e.g. Plot, Idea, ToDo"
          />
        </div>

        <div>
          <div className="flex items-center mb-1.5">
            <label htmlFor={contentId} className={fieldLabelClasses}>Content</label>
            <RegenerateButton entityId={note.id} fieldName="content" currentValue={form.content} entityType="Note" entityContext={noteEntityContext} onRegenerate={content => writeNow({ content })} isMockMode={isMockMode} campaignContext={campaignContext} />
          </div>
          <MentionInput
            id={contentId}
            value={form.content}
            onChange={content => write('content', content)}
            onMentionedIdsChange={onMentionedIds('content')}
            initialMentions={mentionCandidates}
            rows={15}
            placeholder="Write your notes here... (type @ to mention someone or somewhere)"
          />
        </div>
        <LinkedTextWell className="-mt-3" text={form.content} onNavigate={onNavigate} />
      </div>

      {!isDraftPreview && <NoteRecords note={note} onUpdate={onUpdate} onNavigate={onNavigate} />}

      {/* Backlinks Panel */}
      <BacklinksPanel entityId={note.id} entityType="note" onNavigate={onNavigate} />
    </div>
  );
};
