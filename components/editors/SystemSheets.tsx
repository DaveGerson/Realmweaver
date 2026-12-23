import type { SheetSection } from '@/components/characterLibrary/catalog';
import React, { useState } from 'react';
import { Button } from '@/components/common/Button';
import { inputBaseClasses } from '@/components/common/Textarea';
import type { PlayerCharacter } from '@/types/index';
import {
  initialNativeSheet,
  isNativeSystem,
  nativeSystemName,
  readNativeSheet,
  type NativeSystem,
} from '@/utils/nativeSheet';
import { NativeSheetEditor } from './nativeSheet/NativeSheetEditor';

/** Sheets with local rolls and independent resources. */
export const NATIVE_SYSTEMS: NativeSystem[] = ['kids-on-bikes', 'draw-steel', 'blades-in-the-dark'];
/** Control styles shared by the importer and system picker. */
export const SYSTEM_FIELD = inputBaseClasses + ' block mt-1.5 min-h-11 w-full px-3 text-sm';
/** Systems with an editable character sheet. */
export type SheetSystem = NativeSystem | 'dnd5e-2024';

/** Choose a ruleset for creation or one of the additional sheets on an existing hero. */
export function SheetSystemPicker({
  system,
  onChange,
  nativeOnly,
}: {
  system: SheetSystem;
  onChange: (system: SheetSystem) => void;
  nativeOnly?: boolean;
}) {
  return (
    <label className="block text-sm text-slate-200">
      Game system
      <select
        className={SYSTEM_FIELD}
        value={system}
        onChange={(e) => {
          const id = e.target.value;
          if (isNativeSystem(id) || id === 'dnd5e-2024') onChange(id);
        }}
      >
        {!nativeOnly && <option value="dnd5e-2024">D&amp;D 2024 · SRD 5.2.1</option>}
        {NATIVE_SYSTEMS.map((id) => (
          <option key={id} value={id}>
            {nativeSystemName(id)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A character's identity is shared. Each sheet has its own stats, gear and resources. */
export function SystemSheets({
  pc,
  onUpdate,
  sheetOnly,
  initialSystem,
}: {
  initialSystem?: SheetSection;
  sheetOnly?: boolean;
  pc: PlayerCharacter;
  onUpdate: (id: string, patch: Partial<PlayerCharacter>) => void;
}) {
  const current = pc.nativeSheets ?? {};
  const [system, setSystem] = useState<NativeSystem>(() => isNativeSystem(initialSystem) ? initialSystem : NATIVE_SYSTEMS.find((k) => current[k]) ?? NATIVE_SYSTEMS[0]);
  const raw = current[system];
  const sheet = readNativeSheet(raw);
  const save = (next: NonNullable<typeof sheet>) => onUpdate(pc.id, { nativeSheets: { ...current, [system]: next } });
  return (
    <section className="space-y-4" aria-label="Independent character sheets">
      <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 space-y-3">
        <SheetSystemPicker
          nativeOnly
          system={system}
          onChange={(s) => {
            if (isNativeSystem(s)) setSystem(s);
          }}
        />
        <p className="text-sm text-slate-300">
          Only identity and story carry over. Roll here and track resources separately. AI DM combat uses the D&amp;D
          sheet.
        </p>
        {NATIVE_SYSTEMS.some((k) => current[k]) && (
          <div className="flex flex-wrap gap-2">
            {NATIVE_SYSTEMS.filter((k) => current[k]).map((k) => (
              <Button
                key={k}
                size="sm"
                variant={system === k ? 'primary' : 'secondary'}
                aria-pressed={system === k}
                onClick={() => setSystem(k)}
              >
                {nativeSystemName(k)}
              </Button>
            ))}
          </div>
        )}
        {raw === undefined && (
          <Button onClick={() => save(initialNativeSheet(system))}>Add {nativeSystemName(system)} sheet</Button>
        )}
        {raw !== undefined && (!sheet || sheet.system !== system) && (
          <p role="alert">This saved sheet needs repair. Its original data has been kept.</p>
        )}
      </div>
      {sheet?.system === system && (
        <NativeSheetEditor
          key={pc.id + system}
          sheet={sheet}
          onChange={save}
          sheetOnly={sheetOnly}
          {...(sheetOnly ? { name: pc.characterSocial.characterName } : portableStory(pc))}
        />
      )}
    </section>
  );
}

function portableStory(pc: PlayerCharacter) {
  const social = pc.characterSocial;
  const profile = pc.storyProfile;
  return {
    name: social.characterName,
    playerName: pc.playerName,
    background: profile?.background || social.background,
    story: profile?.backstory || social.backstory,
    traits: {
      origin: profile?.origin,
      allies: profile?.allies,
      notes: profile?.notes,
      details: profile?.details,
      species: social.species || pc.mechanicalBuild?.species?.name,
      personality: profile?.personality || social.personality,
      bonds: profile?.bonds || social.bonds,
      flaws: profile?.flaws || social.flaws,
      ideals: profile?.ideals || social.ideals,
      appearance: profile?.appearance || social.appearance,
    },
  };
}
