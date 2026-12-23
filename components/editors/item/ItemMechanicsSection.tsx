import React, { useEffect, useRef, useState } from 'react';
import type { Item, ItemMechanics5e, ItemRarity, StatBlockEntry5e } from '../../../types/index';
import { readItemMechanics } from '../../../utils/mechanicsReaders';
import { fillItemMechanicsFromRulesText, type FillItemMechanicsResult } from '../../../services/aiService';
import { useAiRequest } from '../../../hooks/useAiRequest';
import { Icons } from '../../common/Icons';
import { Button } from '../../common/Button';
import { FoldHeading } from '../../common/FoldHeading';
import { CancelRequestButton } from '../../dialogs/CancelRequestButton';
import {
  ABILITY_LABELS,
  ABILITY_ORDER,
  ItemMechanicsGrids,
  type MechanicsTextDrafts,
} from './ItemMechanicsGrids';
import { ItemSpellsAndAbilitiesFields } from './ItemSpellsAndAbilitiesFields';

const formatWord = (value: string): string => value.replace(/_/g, ' ');
const formatSigned = (value: number): string => (value >= 0 ? `+${value}` : `${value}`);

const SIGNED_CHIP_FIELDS: ReadonlyArray<{
  key: 'attackBonus' | 'damageBonus' | 'acBonus' | 'saveBonus';
  label: string;
}> = [
  { key: 'attackBonus', label: 'attack' },
  { key: 'damageBonus', label: 'damage' },
  { key: 'acBonus', label: 'AC' },
  { key: 'saveBonus', label: 'saves' },
];

export const patchItemMechanics = (
  base: ItemMechanics5e | undefined,
  patch: Partial<ItemMechanics5e>,
): ItemMechanics5e | undefined => {
  const merged: Record<string, unknown> = {
    ...(base ?? {}),
    ...patch,
    format: 'rw.item-5e/1',
  };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete merged[k];
  }
  return readItemMechanics(merged);
};

interface Chip {
  text: string;
  accent?: boolean;
}

function buildBonusChips(mechanics: ItemMechanics5e): Chip[] {
  const chips: Chip[] = [];
  for (const field of SIGNED_CHIP_FIELDS) {
    const val = mechanics[field.key];
    if (val !== undefined) chips.push({ text: `${formatSigned(val)} ${field.label}`, accent: true });
  }
  if (mechanics.setsAbility) {
    const parts = ABILITY_ORDER.filter(ab => mechanics.setsAbility?.[ab] !== undefined).map(
      ab => `${ABILITY_LABELS[ab]} ${mechanics.setsAbility![ab]}`,
    );
    if (parts.length > 0) chips.push({ text: `Sets ${parts.join(', ')}`, accent: true });
  }
  if (mechanics.damageDice) {
    const dtype = mechanics.damageType ? ` ${mechanics.damageType}` : '';
    chips.push({ text: `${mechanics.damageDice}${dtype}` });
  }
  return chips;
}

function buildChargeAndSpellChips(mechanics: ItemMechanics5e): Chip[] {
  const chips: Chip[] = [];
  if (mechanics.chargesMax !== undefined) {
    const when = mechanics.recharge ? formatWord(mechanics.recharge) : '';
    const detail = [mechanics.rechargeAmount, when].filter(Boolean).join(' at ');
    chips.push({ text: `${mechanics.chargesMax} charges${detail ? ` (${detail})` : ''}` });
  }
  if (mechanics.spellDc !== undefined) chips.push({ text: `Spell DC ${mechanics.spellDc}` });
  if (mechanics.spellAttack !== undefined) chips.push({ text: `${formatSigned(mechanics.spellAttack)} spell atk` });
  if (mechanics.actionType) chips.push({ text: formatWord(mechanics.actionType) });
  if (mechanics.grantedSpells?.length) chips.push({ text: `Spells: ${mechanics.grantedSpells.join(', ')}` });
  return chips;
}

const MechanicsChips: React.FC<{ mechanics: ItemMechanics5e }> = ({ mechanics }) => {
  const chips = [...buildBonusChips(mechanics), ...buildChargeAndSpellChips(mechanics)];
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 text-xs">
      {chips.map(chip => (
        <span
          key={chip.text}
          className={
            chip.accent
              ? 'rounded-md border border-amber-400/25 bg-amber-400/[0.07] px-2 py-0.5 text-amber-100'
              : 'rounded-md border border-white/10 bg-slate-900/80 px-2 py-0.5 text-slate-200'
          }
        >
          {chip.text}
        </span>
      ))}
    </div>
  );
};

interface RulesFold {
  open: boolean;
  hasRules: boolean;
  onToggle: () => void;
}

/**
 * Whether the rules are open: they are for an item that has some, and once some arrive. Clearing the last one leaves
 * them open; another item starts afresh.
 */
function useRulesFold(itemId: string, hasRules: boolean): RulesFold {
  const [fold, setFold] = useState({ itemId, hasRules, open: hasRules });
  if (fold.itemId !== itemId) setFold({ itemId, hasRules, open: hasRules });
  else if (fold.hasRules !== hasRules) setFold({ itemId, hasRules, open: fold.open || hasRules });
  return { open: fold.open, hasRules, onToggle: () => setFold(was => ({ ...was, open: !was.open })) };
}

interface MechanicsHeaderProps {
  fold: RulesFold;
  /** The id of the fields it folds. */
  controls: string;
  rarity: ItemRarity;
  attunement: boolean;
  attunementBy?: string;
  canFill: boolean;
  isLoading: boolean;
  onFill: () => void;
  onCancel: () => void;
}

const MechanicsHeader: React.FC<MechanicsHeaderProps> = ({
  fold: { open, hasRules, onToggle },
  controls,
  rarity,
  attunement,
  attunementBy,
  canFill,
  isLoading,
  onFill,
  onCancel,
}) => {
  const fillRef = useRef<HTMLButtonElement>(null);
  const badge = attunement ? (attunementBy ? `Attunement (${attunementBy})` : 'Attunement') : 'No attunement';
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 flex-1 basis-64">
        <FoldHeading
          open={open}
          onToggle={onToggle}
          controls={controls}
          aside={!hasRules && <span className="font-sans text-xs font-normal text-slate-400">Nothing set yet</span>}
          className="gap-2 font-serif text-sm normal-case tracking-normal text-slate-100 hover:text-slate-50"
        >
          <Icons.Combat className="h-4 w-4 flex-shrink-0 text-amber-300" aria-hidden="true" />
          5.5e Item Mechanics
        </FoldHeading>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {open && (
          <>
            <span className="rounded-full border border-white/10 bg-slate-900/70 px-2 py-0.5 capitalize text-slate-300">
              {rarity}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 ${
                attunement
                  ? 'border-amber-400/30 bg-amber-400/[0.08] text-amber-200'
                  : 'border-white/10 bg-slate-900/70 text-slate-400'
              }`}
            >
              {badge}
            </span>
          </>
        )}
        <div className="flex items-center gap-2">
          {/* Both keep their place, so the second click of a double-click never lands on the other one. */}
          <div className="w-16 flex-shrink-0">{isLoading && <CancelRequestButton onCancel={onCancel} focusAfter={fillRef} />}</div>
          <Button
            ref={fillRef}
            type="button"
            variant="secondary"
            size="sm"
            disabled={!canFill || isLoading}
            onClick={onFill}
            className="whitespace-normal" // the label wraps on a narrow phone instead of leaving the card
          >
            {isLoading
              ? <Icons.Loader className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              : <Icons.Wizard className="w-3.5 h-3.5 mr-1.5 text-amber-300" />}
            Fill mechanics from rules text
          </Button>
        </div>
      </div>
    </div>
  );
};

const draftsFromMechanics = (m?: ItemMechanics5e): MechanicsTextDrafts => ({
  damageDice: m?.damageDice ?? '',
  damageType: m?.damageType ?? '',
  rechargeAmount: m?.rechargeAmount ?? '',
  summary: m?.summary ?? '',
});

const describeFillError = (error: unknown): string =>
  error instanceof Error && error.message.trim()
    ? error.message
    : 'Could not extract mechanics right now. Try again.';

interface ItemMechanicsSectionProps {
  item: Item;
  fieldId: (suffix: string) => string;
  parsedMechanics: ItemMechanics5e | undefined;
  rarity: ItemRarity;
  attunement: boolean;
  attunementBy?: string;
  properties: string;
  isMockMode: boolean;
  campaignContext?: string;
  onPatchMechanics: (patch: Partial<ItemMechanics5e>, immediate?: boolean) => void;
  onFlushMechanics: () => void;
  onApplyFilledMechanics: (result: FillItemMechanicsResult) => void;
}

export const ItemMechanicsSection: React.FC<ItemMechanicsSectionProps> = ({
  item,
  fieldId,
  parsedMechanics,
  rarity,
  attunement,
  attunementBy,
  properties,
  isMockMode,
  campaignContext,
  onPatchMechanics,
  onFlushMechanics,
  onApplyFilledMechanics,
}) => {
  const fillRequest = useAiRequest<FillItemMechanicsResult>();
  const [fillError, setFillError] = useState<string | null>(null);
  const [spellDraft, setSpellDraft] = useState('');
  const [textDrafts, setTextDrafts] = useState<MechanicsTextDrafts>(() => draftsFromMechanics(parsedMechanics));
  const [abilityDrafts, setAbilityDrafts] = useState<StatBlockEntry5e[]>(
    () => parsedMechanics?.abilities ?? [],
  );
  const fold = useRulesFold(item.id, parsedMechanics !== undefined);
  const prevItemIdRef = useRef(item.id);
  const prevSummaryRef = useRef(parsedMechanics?.summary ?? '');

  useEffect(() => {
    if (prevItemIdRef.current !== item.id) {
      prevItemIdRef.current = item.id;
      setTextDrafts(draftsFromMechanics(parsedMechanics));
      setAbilityDrafts(parsedMechanics?.abilities ?? []);
      setSpellDraft('');
      setFillError(null);
      prevSummaryRef.current = parsedMechanics?.summary ?? '';
      return;
    }
    const incomingSummary = parsedMechanics?.summary ?? '';
    if (incomingSummary !== prevSummaryRef.current) {
      setTextDrafts(prev => ({
        ...prev,
        summary: prev.summary === prevSummaryRef.current ? incomingSummary : prev.summary,
      }));
      prevSummaryRef.current = incomingSummary;
    }
  }, [item.id, parsedMechanics]);

  const handleTextChange = (field: keyof MechanicsTextDrafts) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setTextDrafts(prev => ({ ...prev, [field]: raw }));
    onPatchMechanics({ [field]: raw.trim() || undefined });
  };

  const handleTextBlur = (field: keyof MechanicsTextDrafts) => () => {
    onFlushMechanics();
    setTextDrafts(prev => ({ ...prev, [field]: parsedMechanics?.[field] ?? '' }));
  };

  const handleAddSpell = () => {
    const trimmed = spellDraft.trim();
    if (!trimmed) return;
    const current = parsedMechanics?.grantedSpells ?? [];
    if (!current.some(s => s.toLowerCase() === trimmed.toLowerCase())) {
      onPatchMechanics({ grantedSpells: [...current, trimmed] }, true);
    }
    setSpellDraft('');
  };

  const commitAbilities = (nextList: StatBlockEntry5e[], immediate = false) => {
    setAbilityDrafts(nextList);
    const nonEmpty = nextList.filter(entry => entry.name.trim() || (entry.text ?? '').trim());
    onPatchMechanics({ abilities: nonEmpty.length > 0 ? nonEmpty : undefined }, immediate);
  };

  const handleFillFromRulesText = async () => {
    if (!properties.trim()) return;
    setFillError(null);
    const outcome = await fillRequest.run(signal =>
      fillItemMechanicsFromRulesText(
        { id: item.id, name: item.name, itemType: item.itemType, rarity: item.rarity, properties },
        isMockMode,
        campaignContext,
        signal,
      ),
    );
    if (outcome.status === 'success') {
      const filled = outcome.data.mechanics;
      setTextDrafts(draftsFromMechanics(filled));
      setAbilityDrafts(filled?.abilities ?? []);
      prevSummaryRef.current = filled?.summary ?? '';
      onApplyFilledMechanics(outcome.data);
    } else if (outcome.status === 'error') {
      setFillError(describeFillError(outcome.error));
    }
  };

  return (
    <section
      aria-label="5.5e Item Mechanics"
      className="rounded-xl border border-white/[0.08] bg-slate-950/40 p-4 space-y-4"
    >
      <MechanicsHeader
        fold={fold}
        controls={fieldId('mechanics')}
        rarity={rarity}
        attunement={attunement}
        attunementBy={attunementBy}
        canFill={Boolean(properties.trim())}
        isLoading={fillRequest.isLoading}
        onFill={handleFillFromRulesText}
        onCancel={fillRequest.cancel}
      />

      {fillError && <p className="text-xs text-red-300">{fillError}</p>}
      {parsedMechanics && <MechanicsChips mechanics={parsedMechanics} />}

      {fold.open && (
        <div id={fieldId('mechanics')} className="space-y-4">
          <ItemMechanicsGrids
            fieldId={fieldId}
            parsedMechanics={parsedMechanics}
            textDrafts={textDrafts}
            onTextChange={handleTextChange}
            onTextBlur={handleTextBlur}
            onPatchMechanics={onPatchMechanics}
            onFlushMechanics={onFlushMechanics}
          />

          <ItemSpellsAndAbilitiesFields
            fieldId={fieldId}
            grantedSpells={parsedMechanics?.grantedSpells}
            spellDraft={spellDraft}
            onSpellDraftChange={setSpellDraft}
            onAddSpell={handleAddSpell}
            onRemoveSpell={spell => {
              const next = (parsedMechanics?.grantedSpells ?? []).filter(s => s !== spell);
              onPatchMechanics({ grantedSpells: next.length > 0 ? next : undefined }, true);
            }}
            abilityDrafts={abilityDrafts}
            onAddAbility={() => setAbilityDrafts(prev => [...prev, { name: '', text: '' }])}
            onEditAbility={(index, key, value) =>
              commitAbilities(abilityDrafts.map((entry, idx) => (idx === index ? { ...entry, [key]: value } : entry)))
            }
            onRemoveAbility={index => commitAbilities(abilityDrafts.filter((_, idx) => idx !== index), true)}
            summaryDraft={textDrafts.summary}
            onSummaryChange={handleTextChange('summary')}
            onSummaryBlur={handleTextBlur('summary')}
            onFlushMechanics={onFlushMechanics}
          />
        </div>
      )}
    </section>
  );
};
