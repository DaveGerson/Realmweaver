
import React, { useState, useEffect, useMemo, useRef, useSyncExternalStore, useId } from 'react';
import { reconcileEntityFormData } from '../../utils/formReconciliation';
import type { Campaign, Item, ItemHolderKind, ItemRarity, ItemType, ItemMechanics5e } from '../../types/index';
import { readItemMechanics } from '../../utils/mechanicsReaders';
import { useDebouncedFieldCommit } from '../../hooks/useDebouncedFieldCommit';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { PageTitle } from '../common/PageHeader';
import { AiTextarea, inputBaseClasses, textareaBaseClasses } from '../common/Textarea';
import { fieldLabelClasses } from '../common/fieldStyles';
import { RegenerateButton } from '../common/RegenerateButton';
import { buildEntityContext } from '../../utils/entityUtils';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { campaignService } from '@/services/campaignService';
import type { FillItemMechanicsResult } from '@/services/aiService';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { EntityAliasesField } from './EntityAliasesField';
import { ItemHolderPicker } from './item/ItemHolderPicker';
import { ItemMechanicsSection, patchItemMechanics } from './item/ItemMechanicsSection';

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

// ─── Constants ────────────────────────────────────────────────────────────────

const rarityOptions: ItemRarity[] = ['common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'];
const itemTypeOptions: ItemType[] = ['weapon', 'armor', 'potion', 'scroll', 'wondrous', 'tool', 'other'];

// ─── Props ────────────────────────────────────────────────────────────────────

interface ItemEditorProps {
  /**
   * Rendered as the live preview of an unsaved draft (chat generator, generator
   * preview dialogs, RealmChat): no page header and no Delete. The synthetic
   * `id: 'preview'` those previews use counts too.
   */
  isPreview?: boolean;
  item: Item;
  campaign?: Campaign;
  onUpdate: (id: string, updatedData: Partial<Item>) => void;
  onDelete: (id: string) => void;
  isMockMode: boolean;
  campaignContext?: string;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

/** The item page's top: its title, save state and Delete. */
function ItemPageHeader({ title, onDelete }: { title: string; onDelete: () => void }) {
  return (
    <header className="flex flex-wrap justify-between items-start gap-x-4 gap-y-3">
      <div className="space-y-1">
        <PageTitle eyebrow="Item" icon="Items" title={title} />
        <SaveStatusIndicator />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="danger" size="sm" onClick={onDelete}>
          <Icons.Trash className="w-3.5 h-3.5 mr-2" />
          Delete Item
        </Button>
      </div>
    </header>
  );
}

/** What the item hides: the GM's alone, never sent to players. */
function ItemSecretField({ id, value, onChange, onBlur }: {
  id: string;
  value: string | undefined;
  onChange: React.ChangeEventHandler<HTMLTextAreaElement>;
  onBlur: React.FocusEventHandler<HTMLTextAreaElement>;
}) {
  return (
    <div className="rounded-xl border border-amber-400/20 bg-amber-950/[0.12] p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className={`${fieldLabelClasses} flex items-center gap-1.5 text-amber-200`}>
          <Icons.Lock className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
          What it hides
        </label>
        <span className="text-[11px] text-amber-200/75">GM only — never shown to players</span>
      </div>
      <textarea
        id={id}
        name="hidden"
        rows={3}
        value={value ?? ''}
        onChange={onChange}
        onBlur={onBlur}
        placeholder="Secret curse, true identity, latent power, or hidden cost..."
        className={`${textareaBaseClasses} w-full px-3 py-2 text-sm`}
      />
    </div>
  );
}

// ─── Editor ───────────────────────────────────────────────────────────────────

/** One item's page: its details, rules and holder. Text saves on blur; choices save at once. */
export const ItemEditor: React.FC<ItemEditorProps> = ({ item, campaign, onUpdate, onDelete, isMockMode, campaignContext, onNavigate, isPreview = false }) => {
  const isDraftPreview = isPreview || item.id === 'preview';
  const [formData, setFormData] = useState(item);
  const { confirm } = useConfirmDialog();
  const fieldIds = useId();
  const fieldId = (field: string) => `${fieldIds}-${field}`;
  const { commit: commitMechanicsField, flush: flushMechanicsField } = useDebouncedFieldCommit<Item>(
    item.id,
    onUpdate,
  );

  const parsedMechanics = useMemo(() => readItemMechanics(formData.mechanics), [formData.mechanics]);

  const handlePatchMechanics = (patch: Partial<ItemMechanics5e>, immediate = false) => {
    const nextMechanics = patchItemMechanics(parsedMechanics, patch);
    setFormData(prev => ({ ...prev, mechanics: nextMechanics }));
    if (immediate) {
      onUpdate(item.id, { mechanics: nextMechanics });
    } else {
      commitMechanicsField('mechanics', nextMechanics);
    }
  };

  const handleApplyFilledMechanics = (filled: FillItemMechanicsResult) => {
    const updates: Partial<Item> = {};
    if (filled.attunement !== undefined) updates.attunement = filled.attunement;
    if (filled.attunementBy !== undefined) updates.attunementBy = filled.attunementBy;
    if (filled.mechanics !== undefined) updates.mechanics = filled.mechanics;
    if (Object.keys(updates).length === 0) return;
    setFormData(prev => ({ ...prev, ...updates }));
    onUpdate(item.id, updates);
  };

  // Tracks the last `item` prop we've reconciled against, so incoming prop
  // updates can be merged field-by-field instead of overwriting formData wholesale.
  const prevItemRef = useRef(item);

  useEffect(() => {
    const prevItem = prevItemRef.current;
    if (prevItem !== item) {
      setFormData(prev => reconcileEntityFormData(prev, prevItem, item));
    }
    prevItemRef.current = item;
  }, [item]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const field = e.target.name as keyof Item;
    const raw = e.target.value;
    const normalized =
      field === 'attunementBy' || field === 'hidden' || field === 'weight' || field === 'value'
        ? raw.trim() || undefined
        : raw;
    if (normalized !== item[field]) {
      setFormData(prev => ({ ...prev, [field]: normalized }));
      onUpdate(item.id, { [field]: normalized });
    }
  };

  const handleRarityChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value as ItemRarity }));
    onUpdate(item.id, { [name]: value as ItemRarity });
  };

  const handleItemTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const value = (e.target.value || undefined) as ItemType | undefined;
    setFormData(prev => ({ ...prev, itemType: value }));
    onUpdate(item.id, { itemType: value });
  };

  const handleAttunementToggle = () => {
    const newValue = !formData.attunement;
    const updates: Partial<Item> = newValue
      ? { attunement: true }
      : { attunement: false, attunementBy: undefined };
    setFormData(prev => ({ ...prev, ...updates }));
    onUpdate(item.id, updates);
  };

  const handleHolderChange = (holderId: string | undefined, holderKind: ItemHolderKind | undefined) => {
    setFormData(prev => ({ ...prev, holderId, holderKind }));
    onUpdate(item.id, { holderId, holderKind });
  };

  const handleDelete = async () => {
    const confirmed = await confirm('Delete Item', `Are you sure you want to delete ${item.name}? This action cannot be undone.`, { variant: 'danger' });
    if (confirmed) {
      onDelete(item.id);
    }
  };

  const handleFieldRegenerate = (field: keyof Omit<Item, 'id' | 'rarity' | 'itemType' | 'attunement' | 'weight' | 'value'>) => (newValue: string) => {
    setFormData(prev => ({ ...prev, [field]: newValue }));
    onUpdate(item.id, { [field]: newValue });
  };

  const itemEntityContext = buildEntityContext('item', formData);

  return (
    <div className={isDraftPreview ? 'h-full overflow-y-auto custom-scrollbar px-4 py-4 sm:px-5' : 'p-4 sm:p-6 md:p-8 h-full overflow-y-auto custom-scrollbar space-y-8 animate-fade-in'}>
      {!isDraftPreview && (
        <ItemPageHeader title={formData.name || 'Unnamed item'} onDelete={handleDelete} />
      )}

      {/* In a draft preview the host (chat generator, preview dialog) is the frame. */}
      <div className={isDraftPreview ? '@container space-y-6' : '@container space-y-6 bg-slate-900/55 p-4 sm:p-6 rounded-2xl border border-white/[0.06] shadow-card'}>
        <div>
          <label htmlFor={fieldId('name')} className={`${fieldLabelClasses} mb-1.5`}>Item Name</label>
          <input
            id={fieldId('name')}
            type="text"
            name="name"
            value={formData.name}
            onChange={handleChange}
            onBlur={handleBlur}
            className={`${inputBaseClasses} w-full px-3 py-2`}
          />
        </div>

        {/* Description */}
        <AiTextarea
          label="Description"
          name="description"
          value={formData.description}
          onChange={handleChange}
          onBlur={handleBlur}
          rows={4}
          placeholder="A detailed description of the item's appearance and history."
          regenerateButton={<RegenerateButton entityId={item.id} fieldName="description" currentValue={formData.description} entityType="Item" entityContext={itemEntityContext} onRegenerate={handleFieldRegenerate('description')} isMockMode={isMockMode} campaignContext={campaignContext} />}
        />

        <ItemSecretField id={fieldId('hidden')} value={formData.hidden} onChange={handleChange} onBlur={handleBlur} />

        {/* Properties & Abilities */}
        <AiTextarea
          label="Properties & Abilities"
          name="properties"
          value={formData.properties}
          onChange={handleChange}
          onBlur={handleBlur}
          rows={4}
          placeholder="The item's mechanical properties, abilities, and rules for use."
          regenerateButton={<RegenerateButton entityId={item.id} fieldName="properties" currentValue={formData.properties} entityType="Item" entityContext={itemEntityContext} onRegenerate={handleFieldRegenerate('properties')} isMockMode={isMockMode} campaignContext={campaignContext} />}
        />

        {/* Rarity + Aliases */}
        <div className="grid grid-cols-1 @xl:grid-cols-2 gap-6">
          <div>
            <label htmlFor={fieldId('rarity')} className={`${fieldLabelClasses} mb-1.5`}>Rarity</label>
            <select
              id={fieldId('rarity')}
              name="rarity"
              value={formData.rarity}
              onChange={handleRarityChange}
              className={`${inputBaseClasses} w-full px-3 py-2 capitalize`}
            >
              {rarityOptions.map(r => (
                <option key={r} value={r} className="capitalize">{r}</option>
              ))}
            </select>
          </div>
          <EntityAliasesField
            entityId={item.id}
            primaryName={formData.name}
            aliases={formData.aliases}
            onChange={(next) => {
              setFormData((prev) => ({ ...prev, aliases: next }));
              onUpdate(item.id, { aliases: next });
            }}
          />
        </div>

        {/* Item Type + Attunement + Weight + Value — sized by the panel, not the
            viewport, so the row also fits the narrow chat-preview column. */}
        <div className="grid grid-cols-1 @sm:grid-cols-2 @3xl:grid-cols-4 gap-4">
          <div>
            <label className={`${fieldLabelClasses} mb-1.5`}>Item Type</label>
            <select
              value={formData.itemType ?? ''}
              onChange={handleItemTypeChange}
              className={`${inputBaseClasses} w-full px-3 py-2 capitalize`}
            >
              <option value="">-- Select --</option>
              {itemTypeOptions.map(t => (
                <option key={t} value={t} className="capitalize">{t}</option>
              ))}
            </select>
          </div>

          <div>
            <label className={`${fieldLabelClasses} mb-1.5`}>Weight</label>
            <input
              type="text"
              name="weight"
              value={formData.weight ?? ''}
              onChange={handleChange}
              onBlur={handleBlur}
              placeholder="e.g. 4 lbs"
              className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
            />
          </div>

          <div>
            <label className={`${fieldLabelClasses} mb-1.5`}>Value</label>
            <input
              type="text"
              name="value"
              value={formData.value ?? ''}
              onChange={handleChange}
              onBlur={handleBlur}
              placeholder="e.g. 50 gp"
              className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
            />
          </div>

          <div className="flex flex-col justify-end">
            <label className={`${fieldLabelClasses} mb-1.5`}>Requires Attunement</label>
            <button
              type="button"
              onClick={handleAttunementToggle}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${
                formData.attunement
                  ? 'bg-amber-400/[0.08] border-amber-300/40 text-amber-100'
                  : 'bg-slate-950/70 border-white/10 text-slate-400 hover:border-white/[0.16] hover:text-slate-200'
              }`}
            >
              {formData.attunement ? (
                <><Icons.CheckCircle className="w-4 h-4" /> Yes</>
              ) : (
                <><Icons.X className="w-4 h-4" /> No</>
              )}
            </button>
          </div>
        </div>

        {/* Attunement Requirement + Starting Placement */}
        <div className="grid grid-cols-1 @xl:grid-cols-2 gap-4">
          {formData.attunement && (
            <div>
              <label htmlFor={fieldId('attunement-by')} className={`${fieldLabelClasses} mb-1.5`}>
                Attunement Requirement
              </label>
              <input
                id={fieldId('attunement-by')}
                type="text"
                name="attunementBy"
                value={formData.attunementBy ?? ''}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="e.g. by a spellcaster"
                className={`${inputBaseClasses} w-full px-3 py-2 text-sm`}
              />
            </div>
          )}
          <ItemHolderPicker
            id={fieldId('holder')}
            holderId={formData.holderId}
            holderKind={formData.holderKind}
            campaign={campaign}
            onChange={handleHolderChange}
          />
        </div>

        {/* Structured 5.5e Item Mechanics (`rw.item-5e/1`) */}
        <ItemMechanicsSection
          item={formData}
          fieldId={fieldId}
          parsedMechanics={parsedMechanics}
          rarity={formData.rarity}
          attunement={Boolean(formData.attunement)}
          attunementBy={formData.attunementBy}
          properties={formData.properties}
          isMockMode={isMockMode}
          campaignContext={campaignContext}
          onPatchMechanics={handlePatchMechanics}
          onFlushMechanics={flushMechanicsField}
          onApplyFilledMechanics={handleApplyFilledMechanics}
        />

        {/* Backlinks Panel — nothing can reference an unsaved draft yet */}
        {!isDraftPreview && <BacklinksPanel entityId={item.id} entityType="item" onNavigate={onNavigate} />}
      </div>
    </div>
  );
};
