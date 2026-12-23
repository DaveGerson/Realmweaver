/**
 * utils/build5e/mergeReimport.ts — non-destructive 5.5e build re-import and level-up merger.
 *
 * Reads both the existing character's `mechanicalBuild` and the newly imported D&D Beyond PDF or
 * manifest exclusively through `readBuild` (`utils/build5e/readBuild`), updates all leveled numbers,
 * slots, resources, and newly gained class features / feats / traits / spells, and preserves
 * play-earned custom state (Quartermaster / `house.*` lines, manual sheet additions, story items,
 * ambiguous `prepared` / `equipped` switches, settled decisions, and PC narrative/campaign fields).
 *
 * Pure: mutates neither `existingPc` nor `importedResult`.
 */
import type { CharacterSocial, PlayerCharacter, StoryProfile } from '../../types/index';
import type {
  Ability,
  AttackLine,
  BuildIssue,
  BuildLine,
  InventoryLine,
  MechanicalBuild,
  ResourceLine,
  SlotLine,
  SpellLine,
  TextLine,
} from '../../types/MechanicalBuild';
import { readStoryProfile } from '../storyProfile';
import { computed, totalLevel } from './derive';
import type { ManifestDraft } from './import';
import { keepPlayProgress, storyUnreadable } from './importPlan';
import { pcSummary } from './pcSummary';
import { ABILITIES, readBuild } from './readBuild';
import { normName } from './srd';

export type ImportedBuildInput = ManifestDraft | MechanicalBuild;

export interface PlanBuildReimportOptions {
  /**
   * When true, fills blank story/identity fields on the PC from the imported PDF/manifest draft
   * without overwriting any written story text, `ties`, `portraitUrl`, `aliases`, `playerFlags`,
   * or `id`. Defaults to false (leave all narrative/campaign fields untouched).
   */
  overwriteEmptyStory?: boolean;
}

export interface AbilityScoreChange {
  ability: Ability;
  from: number;
  to: number;
  delta: number;
}

export interface ResourceUpdateSummary {
  name: string;
  oldMax: number | null;
  newMax: number;
  recharge: ResourceLine['recharge'];
}

export interface SlotUpdateSummary {
  level: number;
  pact: boolean;
  oldMax: number | null;
  newMax: number;
}

export interface BuildReimportDiff {
  oldLevel: number;
  newLevel: number;
  levelDelta: number;
  oldClassLine: string;
  newClassLine: string;
  oldMaxHp: number;
  newMaxHp: number;
  maxHpDelta: number;
  oldAc: number;
  newAc: number;
  oldProficiencyBonus: number;
  newProficiencyBonus: number;
  abilityChanges: AbilityScoreChange[];
  addedFeatures: string[];
  addedSpells: string[];
  preservedCustomItems: string[];
  preservedCustomFeatures: string[];
  preservedCustomSpells: string[];
  preservedCustomAttacks: string[];
  preservedCustomResources: string[];
  preservedPreparedSpells: string[];
  preservedEquippedItems: string[];
  updatedResources: ResourceUpdateSummary[];
  updatedSlots: SlotUpdateSummary[];
}

export interface BuildReimportPlan {
  mergedBuild: MechanicalBuild;
  mergedPcPatch: Partial<PlayerCharacter>;
  diffSummary: BuildReimportDiff;
}

const PDF_BASELINE_SOURCE = /^p\d+\s+l\d+$/;
const MANUAL_STARTER_FEATURE = /^manual-feature-\d+$/;
const PLACEHOLDER_PLAYER = 'Unknown Player';

const STORY_TEXT_FIELDS = [
  'background',
  'origin',
  'ideals',
  'bonds',
  'flaws',
  'personality',
  'appearance',
  'allies',
  'backstory',
  'notes',
  'details',
] as const;

function isManifestDraft(input: unknown): input is ManifestDraft {
  return (
    typeof input === 'object' &&
    input !== null &&
    !Array.isArray(input) &&
    'build' in input &&
    typeof (input as { build?: unknown }).build === 'object' &&
    (input as { build?: unknown }).build !== null
  );
}

const isBlank = (value: string | undefined): boolean => value === undefined || value.trim() === '';

const sameKey = (a: string, b: string): boolean => normName(a) === normName(b);

const isPdfBaselineSource = (source: string | undefined): boolean =>
  typeof source === 'string' && PDF_BASELINE_SOURCE.test(source.trim());

const isHouseLine = (line: BuildLine): boolean =>
  line.id.startsWith('house.') || (typeof line.ref === 'string' && line.ref.startsWith('house.'));

const isNonPdfBaselineLine = (line: BuildLine): boolean => !isPdfBaselineSource(line.source) || isHouseLine(line);

/** Mints an id absent from `taken` and adds it to `taken`, so `readBuild` never drops a kept line on collision. */
function claimUniqueId(preferred: string, taken: Set<string>, fallbackStem: string): string {
  const base = preferred.trim() || `${fallbackStem}-kept`;
  if (!taken.has(base)) {
    taken.add(base);
    return base;
  }
  const kept = `${base}-kept`;
  if (!taken.has(kept)) {
    taken.add(kept);
    return kept;
  }
  let n = 2;
  while (taken.has(`${kept}-${n}`)) n += 1;
  const minted = `${kept}-${n}`;
  taken.add(minted);
  return minted;
}

/** Strips any stale PDF `source` on a preserved custom/story line and marks `edited: true` for future re-imports. */
function preservedCopy<T extends BuildLine>(line: T, taken: Set<string>, stem: string): T {
  const { source: _staleSource, ...rest } = line;
  return {
    ...(rest as T),
    id: claimUniqueId(line.id, taken, stem),
    edited: true,
  };
}

function legacyClassLine(pc: Partial<Pick<PlayerCharacter, 'characterStatistics'>>): string {
  const cls = pc.characterStatistics?.classes;
  if (!cls) return '';
  const name = typeof cls.charClass === 'string' ? cls.charClass.trim() : '';
  if (!name || name === 'Unknown') return '';
  const level = typeof cls.level === 'number' && Number.isFinite(cls.level) && cls.level > 0 ? ` ${cls.level}` : '';
  const sub = typeof cls.subclass === 'string' && cls.subclass.trim() ? ` (${cls.subclass.trim()})` : '';
  return `${name}${level}${sub}`;
}

function multisetAdded<T>(
  prior: readonly T[],
  next: readonly T[],
  keyOf: (item: T) => string,
  labelOf: (item: T) => string,
): string[] {
  const counts = new Map<string, number>();
  for (const item of prior) {
    const key = keyOf(item);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const added: string[] = [];
  for (const item of next) {
    const key = keyOf(item);
    const label = labelOf(item).trim();
    if (!key || !label) continue;
    const remaining = counts.get(key) ?? 0;
    if (remaining > 0) {
      counts.set(key, remaining - 1);
    } else {
      added.push(label);
    }
  }
  return added;
}

function fillEmptyStory(
  current: StoryProfile | undefined,
  draftStory: StoryProfile,
): { profile: StoryProfile; changed: boolean } {
  if (!current) {
    const hasAnyText = STORY_TEXT_FIELDS.some((field) => !isBlank(draftStory[field]));
    return {
      profile: { ...draftStory, ties: [...draftStory.ties] },
      changed: hasAnyText,
    };
  }
  const merged: StoryProfile = {
    ...current,
    ties: current.ties.map((tie) => ({
      ...tie,
      ...(tie.loreRef ? { loreRef: { ...tie.loreRef } } : {}),
    })),
  };
  let wrote = false;
  for (const field of STORY_TEXT_FIELDS) {
    const imported = draftStory[field];
    if (imported === undefined || isBlank(imported)) continue;
    if (isBlank(current[field])) {
      merged[field] = imported;
      wrote = true;
    }
  }
  if (wrote) merged.sharedWithDm = true;
  return { profile: merged, changed: wrote };
}

/**
 * Plans a non-destructive 5.5e character re-import / level-up from a D&D Beyond PDF or manifest.
 *
 * Both `existingPc.mechanicalBuild` and `importedResult` are read strictly through `readBuild`.
 */
function priorNonSrdIdentityRef(prior: InventoryLine): string | undefined {
  if (typeof prior.ref === 'string' && prior.ref && !prior.ref.startsWith('srd521.')) {
    return prior.ref;
  }
  return /^(?:house\.|item\.|loot:|rec:items\/)/.test(prior.id) ? prior.id : undefined;
}

function preserveFlag(incomingFlag: boolean, priorFlag: boolean, canPreserve: boolean): boolean {
  return !incomingFlag && priorFlag && canPreserve;
}

function buildMergedInventoryLine(
  item: InventoryLine,
  keepEquipped: boolean,
  keepAttuned: boolean,
  keepStory: boolean,
  priorIdentityRef: string | undefined,
): InventoryLine {
  const next: InventoryLine = { ...item };
  if (keepEquipped) {
    next.equipped = true;
    next.edited = true;
  }
  if (keepAttuned) {
    next.attuned = true;
    next.edited = true;
  }
  if (keepStory) {
    next.storyItem = true;
    next.edited = true;
  }
  if (priorIdentityRef !== undefined) next.ref = priorIdentityRef;
  return next;
}

function mergeMatchedInventoryLine(
  item: InventoryLine,
  prior: InventoryLine,
  pdfEquippedAmbiguous: boolean,
): { line: InventoryLine; keepEquipped: boolean; keepCustom: boolean } {
  const canPreserveGear = pdfEquippedAmbiguous || Boolean(prior.edited);
  const keepEquipped = preserveFlag(item.equipped, prior.equipped, canPreserveGear);
  const keepAttuned = preserveFlag(item.attuned, prior.attuned, canPreserveGear);
  const keepStory = preserveFlag(item.storyItem, prior.storyItem, true);
  const priorIdentityRef = item.ref === undefined ? priorNonSrdIdentityRef(prior) : undefined;
  const keepCustom = keepStory || priorIdentityRef !== undefined;
  if (!keepEquipped && !keepAttuned && !keepCustom) {
    return { line: item, keepEquipped: false, keepCustom: false };
  }
  return {
    keepEquipped,
    keepCustom,
    line: buildMergedInventoryLine(item, keepEquipped, keepAttuned, keepStory, priorIdentityRef),
  };
}

type ExistingSheet = Partial<Pick<PlayerCharacter, 'mechanicalBuild' | 'characterStatistics' | 'playerName' | 'characterSocial' | 'storyProfile'>>;

function fillSocial(social: CharacterSocial, draft: ManifestDraft) {
  let socialChanged = false;
  const nextSocial: CharacterSocial = { ...social };
  if (isBlank(social.characterName) && !isBlank(draft.identity.characterName)) {
    nextSocial.characterName = draft.identity.characterName;
    socialChanged = true;
  }
  const socialStoryFields: ReadonlyArray<
    readonly [keyof CharacterSocial, keyof StoryProfile]
  > = [
    ['personality', 'personality'],
    ['appearance', 'appearance'],
    ['backstory', 'backstory'],
    ['ideals', 'ideals'],
    ['bonds', 'bonds'],
    ['flaws', 'flaws'],
  ];
  for (const [socialField, storyField] of socialStoryFields) {
    const importedText = draft.story[storyField];
    if (typeof importedText === 'string' && !isBlank(importedText) && isBlank(nextSocial[socialField])) {
      nextSocial[socialField] = importedText;
      socialChanged = true;
    }
  }
  return socialChanged ? nextSocial : undefined;
}

function storyPatch(existingPc: ExistingSheet, draft: ManifestDraft): Partial<PlayerCharacter> {
  const patch: Partial<PlayerCharacter> = {};
  const currentPlayer = existingPc.playerName ?? '';
  if ((isBlank(currentPlayer) || currentPlayer === PLACEHOLDER_PLAYER) && !isBlank(draft.identity.playerName)) {
    patch.playerName = draft.identity.playerName;
  }
  if (existingPc.characterSocial) {
    const social = fillSocial(existingPc.characterSocial, draft);
    if (social) patch.characterSocial = social;
  }
  if (!storyUnreadable(existingPc)) {
    const currentProfile = existingPc.storyProfile ? readStoryProfile(existingPc.storyProfile) : undefined;
    const { profile, changed } = fillEmptyStory(currentProfile, draft.story);
    if (changed) patch.storyProfile = profile;
  }
  return patch;
}

function levelSummary(existingPc: ExistingSheet, current: MechanicalBuild | null, mergedBuild: MechanicalBuild) {
  const oldSummary = current ? pcSummary({ mechanicalBuild: current }) : null;
  const newSummary = pcSummary({ mechanicalBuild: mergedBuild });
  const oldLevel = oldSummary
    ? oldSummary.totalLevel
    : Math.max(0, existingPc.characterStatistics?.classes?.level ?? 0);
  const newLevel = newSummary ? newSummary.totalLevel : totalLevel(mergedBuild);
  const oldClassLine = oldSummary ? oldSummary.classLine : legacyClassLine(existingPc);
  const newClassLine = newSummary ? newSummary.classLine : '';
  return { oldLevel, newLevel, oldClassLine, newClassLine, levelDelta: newLevel - oldLevel };
}

function combatSummary(current: MechanicalBuild | null, mergedBuild: MechanicalBuild) {
  const oldMaxHp = current ? current.hpMax : 0;
  const newMaxHp = mergedBuild.hpMax;
  const oldAc = current ? current.ac : 0;
  const newAc = mergedBuild.ac;
  const oldProficiencyBonus = current ? computed(current).proficiencyBonus : 0;
  const newProficiencyBonus = computed(mergedBuild).proficiencyBonus;

  const abilityChanges: AbilityScoreChange[] = current
    ? ABILITIES.flatMap((ability) => {
      const from = current.abilities[ability];
      const to = mergedBuild.abilities[ability];
      return from === to ? [] : [{ ability, from, to, delta: to - from }];
    })
    : [];
  return {
    oldMaxHp, newMaxHp, maxHpDelta: newMaxHp - oldMaxHp, oldAc, newAc,
    oldProficiencyBonus, newProficiencyBonus, abilityChanges,
  };
}

function keepCustomRows<T extends AttackLine | ResourceLine>(
  prior: T[] | undefined, incoming: T[], stem: 'attack' | 'resource', kept: string[],
): T[] {
  const ids = new Set(incoming.map((line) => line.id));
  const merged = [...incoming];
  for (const line of prior ?? []) {
    if (!isNonPdfBaselineLine(line)) continue;
    if (merged.some((candidate) => sameKey(candidate.name, line.name))) continue;
    merged.push(preservedCopy(line, ids, stem));
    kept.push(line.name);
  }
  return merged;
}

export function planBuildReimport(
  existingPc: ExistingSheet,
  importedResult: ImportedBuildInput,
  options: PlanBuildReimportOptions = {},
): BuildReimportPlan {
  const { overwriteEmptyStory = false } = options;
  const draft = isManifestDraft(importedResult) ? importedResult : null;
  const incoming = readBuild(draft ? draft.build : importedResult);
  if (!incoming) {
    throw new Error('Imported sheet does not contain a readable 5.5e build (rw.pc-build-5e/1).');
  }
  const current = readBuild(existingPc.mechanicalBuild);

  const preservedCustomItems: string[] = [];
  const preservedCustomFeatures: string[] = [];
  const preservedCustomSpells: string[] = [];
  const preservedCustomAttacks: string[] = [];
  const preservedCustomResources: string[] = [];
  const preservedPreparedSpells: string[] = [];
  const preservedEquippedItems: string[] = [];

  // ---- 1. Inventory: update baseline gear, preserve ambiguous `equipped` & custom/Quartermaster/story items ----
  const pdfEquippedAmbiguous =
    incoming.issues.some((issue) => issue.path === 'inventory.equipped') ||
    !incoming.inventory.some((item) => item.equipped);

  const matchedPriorItemIds = new Set<string>();
  const inventoryIds = new Set<string>(incoming.inventory.map((item) => item.id));

  const mergedInventory: InventoryLine[] = incoming.inventory.map((item) => {
    if (!current) return item;
    const prior = current.inventory.find(
      (candidate) => !matchedPriorItemIds.has(candidate.id) && sameKey(candidate.name, item.name),
    );
    if (!prior) return item;
    matchedPriorItemIds.add(prior.id);
    const merged = mergeMatchedInventoryLine(item, prior, pdfEquippedAmbiguous);
    if (merged.keepEquipped) preservedEquippedItems.push(item.name);
    if (merged.keepCustom) preservedCustomItems.push(item.name);
    return merged.line;
  });

  if (current) {
    for (const prior of current.inventory) {
      if (matchedPriorItemIds.has(prior.id)) continue;
      if (isNonPdfBaselineLine(prior) || prior.storyItem) {
        mergedInventory.push(preservedCopy(prior, inventoryIds, 'item'));
        preservedCustomItems.push(prior.name);
      }
    }
  }

  // ---- 2. Spells: respect newly prepared/always PDF spells, preserve `prepared` on ambiguous (`listed`), keep custom ----
  const matchedPriorSpellIds = new Set<string>();
  const spellIds = new Set<string>(incoming.spells.map((spell) => spell.id));
  const classesWithPreservedPrep = new Set<string>();

  const mergedSpells: SpellLine[] = incoming.spells.map((spell) => {
    if (!current) return spell;
    const priorExact = current.spells.find(
      (candidate) =>
        !matchedPriorSpellIds.has(candidate.id) &&
        candidate.level === spell.level &&
        sameKey(candidate.name, spell.name) &&
        sameKey(candidate.from, spell.from),
    );
    const priorFallback =
      priorExact ??
      current.spells.find(
        (candidate) =>
          !matchedPriorSpellIds.has(candidate.id) &&
          candidate.level === spell.level &&
          sameKey(candidate.name, spell.name),
      );
    if (!priorFallback) return spell;
    matchedPriorSpellIds.add(priorFallback.id);

    // Newly prepared or always-prepared spells from the PDF are always respected.
    if (spell.state === 'prepared' || spell.state === 'always') {
      return spell;
    }

    // `listed` in a D&D Beyond PDF is ambiguous (`O`): preserve prior `prepared` (or custom `always`) state.
    if (spell.level >= 1 && spell.state === 'listed') {
      if (priorFallback.state === 'prepared') {
        preservedPreparedSpells.push(spell.name);
        if (spell.from.trim()) classesWithPreservedPrep.add(normName(spell.from));
        return { ...spell, state: 'prepared', edited: true };
      }
      if (priorFallback.state === 'always' && isNonPdfBaselineLine(priorFallback)) {
        return { ...spell, state: 'always', edited: true };
      }
    }
    return spell;
  });

  if (current) {
    for (const prior of current.spells) {
      if (matchedPriorSpellIds.has(prior.id)) continue;
      if (isNonPdfBaselineLine(prior)) {
        mergedSpells.push(preservedCopy(prior, spellIds, 'spell'));
        preservedCustomSpells.push(prior.name);
      }
    }
  }

  // ---- 3. Features: add newly gained class features / feats / traits, preserve custom / Quartermaster / manual notes ----
  const featureIds = new Set<string>(incoming.features.map((feature) => feature.id));
  const mergedFeatures: TextLine[] = [...incoming.features];

  if (current) {
    for (const prior of current.features) {
      if (MANUAL_STARTER_FEATURE.test(prior.id)) continue;
      const isCustomFeature =
        isNonPdfBaselineLine(prior) || (prior.group === 'other' && Boolean(prior.edited));
      if (!isCustomFeature) continue;
      const alreadyPresent = mergedFeatures.some(
        (candidate) =>
          sameKey(candidate.name, prior.name) &&
          (candidate.group === prior.group || prior.group === 'other'),
      );
      if (!alreadyPresent) {
        mergedFeatures.push(preservedCopy(prior, featureIds, 'feature'));
        preservedCustomFeatures.push(prior.name);
      }
    }
  }

  // ---- 4. Attacks: update weapon attacks from new sheet, preserve custom / Quartermaster weapon rows ----
  const mergedAttacks = keepCustomRows(current?.attacks, incoming.attacks, 'attack', preservedCustomAttacks);

  // ---- 5. Resources: update leveled pools, preserve custom / Quartermaster resource pools ----
  const mergedResources = keepCustomRows(current?.resources, incoming.resources, 'resource', preservedCustomResources);

  // ---- 6. Issues & dismissed checks: preserve settled decisions so caster admission stays ready ----
  const mergedIssues: BuildIssue[] = incoming.issues.map((issue) => {
    if (!current || issue.status === 'settled') return issue;
    const priorExact = current.issues.find(
      (prior) =>
        prior.kind === issue.kind &&
        sameKey(prior.path, issue.path) &&
        (prior.detail === issue.detail || issue.kind === 'prepared'),
    );
    if (priorExact) {
      if (priorExact.status !== 'settled') return issue;
      if (issue.kind === 'unplaced') {
        const accepted = current.features.find((f) => f.group === 'other' && f.text === priorExact.detail);
        if (accepted && !mergedFeatures.some((f) => f.group === 'other' && f.text === accepted.text)) {
          mergedFeatures.push(preservedCopy(accepted, featureIds, 'feature'));
        }
      }
      return { ...issue, status: 'settled' };
    }
    if (issue.kind === 'prepared') {
      const classMatch = /^spells\.(.+)$/i.exec(issue.path.trim());
      const casterKey = classMatch ? normName(classMatch[1]) : '';
      if (casterKey && classesWithPreservedPrep.has(casterKey)) {
        return { ...issue, status: 'settled' };
      }
    }
    return issue;
  });

  const existingChecks = new Set(incoming.dismissedChecks.map((d) => d.check));
  const mergedDismissals = current
    ? [
        ...incoming.dismissedChecks,
        ...current.dismissedChecks.filter((d) => !existingChecks.has(d.check)).map((d) => ({ ...d })),
      ]
    : incoming.dismissedChecks;

  // ---- 7. Carry over progress the new PDF cannot report. ----
  const rawMerged = keepPlayProgress(current, {
    ...incoming,
    features: mergedFeatures,
    attacks: mergedAttacks,
    spells: mergedSpells,
    resources: mergedResources,
    inventory: mergedInventory,
    issues: mergedIssues,
    dismissedChecks: mergedDismissals,
  });
  const mergedBuild = readBuild(rawMerged) ?? rawMerged;

  // ---- 8. Diff summary (`BuildReimportDiff`) ----
  const addedFeatures = current
    ? multisetAdded(
        current.features,
        incoming.features,
        (f) => `${f.group}:${normName(f.name)}`,
        (f) => f.name,
      )
    : incoming.features.map((f) => f.name).filter((name) => name.trim() !== '');

  const addedSpells = current
    ? multisetAdded(
        current.spells,
        incoming.spells,
        (s) => `${s.level}:${normName(s.name)}:${normName(s.from)}`,
        (s) => s.name,
      )
    : incoming.spells.map((s) => s.name).filter((name) => name.trim() !== '');

  const updatedResources: ResourceUpdateSummary[] = incoming.resources.flatMap((res) => {
    const prior = current?.resources.find((r) => sameKey(r.name, res.name));
    if (!prior) {
      return [{ name: res.name, oldMax: null, newMax: res.max, recharge: res.recharge }];
    }
    if (prior.max !== res.max || prior.recharge !== res.recharge) {
      return [{ name: res.name, oldMax: prior.max, newMax: res.max, recharge: res.recharge }];
    }
    return [];
  });

  const updatedSlots: SlotUpdateSummary[] = incoming.slots.flatMap((slot: SlotLine) => {
    const prior = current?.slots.find((s) => s.level === slot.level && s.pact === slot.pact);
    if (!prior) {
      return [{ level: slot.level, pact: slot.pact, oldMax: null, newMax: slot.max }];
    }
    if (prior.max !== slot.max) {
      return [{ level: slot.level, pact: slot.pact, oldMax: prior.max, newMax: slot.max }];
    }
    return [];
  });

  const diffSummary: BuildReimportDiff = {
    ...levelSummary(existingPc, current, mergedBuild),
    ...combatSummary(current, mergedBuild),
    addedFeatures,
    addedSpells,
    preservedCustomItems,
    preservedCustomFeatures,
    preservedCustomSpells,
    preservedCustomAttacks,
    preservedCustomResources,
    preservedPreparedSpells,
    preservedEquippedItems,
    updatedResources,
    updatedSlots,
  };

  // ---- 9. `PlayerCharacter` patch: preserve narrative/campaign fields & `id` ----
  const mergedPcPatch: Partial<PlayerCharacter> = {
    mechanicalBuild: mergedBuild,
  };

  if (overwriteEmptyStory && draft) Object.assign(mergedPcPatch, storyPatch(existingPc, draft));

  return {
    mergedBuild,
    mergedPcPatch,
    diffSummary,
  };
}
