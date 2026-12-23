import React, { useMemo, useState } from 'react';
import { Button } from '@/components/common/Button';
import { SYSTEM_FIELD, SheetSystemPicker, type SheetSystem } from '@/components/editors/SystemSheets';
import { createStoryProfile, readStoryProfile } from '@/utils/storyProfile';
import { createDefaultPlayerCharacter } from '@/utils/entityUtils';
import { initialNativeSheet, importNativeCharacter, type NativeSheet } from '@/utils/nativeSheet';
import { SRD_CLASSES, srdDraft } from '@/utils/build5e/systemConversion';
import { ABILITIES } from '@/utils/build5e/readBuild';
import { srdRef } from '@/utils/build5e/srd';
import type { MechanicalBuild, PlayerCharacter } from '@/types/index';

/** Save through the existing creation dialog so it controls the destination campaign. */
export interface NewSheetProps {
  create: (pc: Omit<PlayerCharacter, 'id'>) => Promise<void>;
}

function restoredStory(file: ReturnType<typeof importNativeCharacter>) {
  const traits = { ...file.traits };
  delete traits.species;
  const profile = readStoryProfile({
    ...createStoryProfile(),
    ...traits,
    background: file.background,
    backstory: file.story,
  });
  if (!profile) throw new Error('Check the length of the story fields before opening this character.');
  return profile;
}

function SrdFields({ build, onChange }: { build: MechanicalBuild; onChange: (b: MechanicalBuild) => void }) {
  const row = build.classes[0];
  const [level, setLevel] = useState(String(row.level));
  const [scores, setScores] = useState(build.abilities);
  const [error, setError] = useState('');
  function update(name: string, next: string, values?: MechanicalBuild['abilities']) {
    setLevel(next);
    try {
      const b = srdDraft(name, Number(next), values);
      setError('');
      setScores(b.abilities);
      onChange(b);
    } catch (e) {
      if (values) setScores(values);
      setError((e as Error).message);
      onChange({ ...build, hpMax: 0 });
    }
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[2fr_1fr] gap-3">
        <label>
          Class
          <select className={SYSTEM_FIELD} value={row.name} onChange={(e) => update(e.target.value, level)}>
            {SRD_CLASSES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Level
          <input
            className={SYSTEM_FIELD}
            type="number"
            min={1}
            max={20}
            value={level}
            onChange={(e) => update(row.name, e.target.value, scores)}
          />
        </label>
      </div>
      <fieldset>
        <legend>Ability scores</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {ABILITIES.map((k) => (
            <label className="min-w-0" key={k}>
              {k.toUpperCase()}
              <input
                type="number"
                min={1}
                max={30}
                className={SYSTEM_FIELD}
                value={scores[k] || ''}
                onChange={(e) => update(row.name, level, { ...scores, [k]: Number(e.target.value) })}
              />
            </label>
          ))}
        </div>
      </fieldset>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <p role="status" className="rounded-lg bg-teal-400/10 p-3 text-teal-100">
          {build.hpMax} HP · AC {build.ac} · {build.hitDice} hit dice · {build.slots.reduce((sum, s) => sum + s.max, 0)}{' '}
          spell slots
        </p>
      )}
      <p className="text-xs leading-relaxed text-slate-300">
        Changing class suggests a new standard array. Starting totals use fixed HP gains and unarmored AC. Finish
        skills, class features, gear, spells and any bonuses on the saved sheet.
      </p>
    </div>
  );
}

/** Start an SRD character or open a single-system character file locally. */
export function NewCharacterSheet({ create }: NewSheetProps) {
  const [system, setSystem] = useState<SheetSystem>('dnd5e-2024');
  const [name, setName] = useState('');
  const [player, setPlayer] = useState('');
  const [species, setSpecies] = useState('');
  const [build, setBuild] = useState(() => srdDraft('Fighter', 1));
  const [file, setFile] = useState<ReturnType<typeof importNativeCharacter>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const native = useMemo(
    () => (system === 'dnd5e-2024' ? null : file?.sheet.system === system ? file.sheet : initialNativeSheet(system)),
    [system, file],
  );
  async function load(input: File) {
    setBusy(true);
    setError('');
    setFile(undefined);
    try {
      if (input.size > 1024 * 1024) throw new Error('Choose a character JSON file up to 1 MB.');
      const next = importNativeCharacter(await input.text());
      restoredStory(next);
      setFile(next);
      setSystem(next.sheet.system);
      setName(next.name);
      setPlayer(next.playerName);
      setSpecies(next.traits?.species ?? '');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(sheet: NativeSheet | null) {
    const pc = createDefaultPlayerCharacter();
    pc.playerName = player.trim();
    pc.characterSocial = {
      ...pc.characterSocial,
      characterName: name.trim(),
      species: sheet ? (file?.traits?.species ?? '') : species.trim(),
    };
    if (file) pc.storyProfile = restoredStory(file);
    if (sheet) {
      pc.nativeSheets = { [sheet.system]: sheet };
    } else {
      pc.mechanicalBuild = {
        ...build,
        species: species.trim()
          ? { id: 'species-1', name: species.trim(), ref: srdRef('species', species.trim()) }
          : null,
      };
    }
    try {
      await create(pc);
      setName('');
      setFile(undefined);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <fieldset disabled={busy} className="space-y-4 text-sm text-slate-200">
      <SheetSystemPicker
        system={system}
        onChange={(s) => {
          setSystem(s);
          setError('');
          if (!build.hpMax) setBuild(srdDraft(build.classes[0].name, build.classes[0].level, build.abilities));
        }}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          Character name
          <input className={SYSTEM_FIELD} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Player name
          <input className={SYSTEM_FIELD} value={player} onChange={(e) => setPlayer(e.target.value)} />
        </label>
      </div>
      {file && (
        <div className="space-y-2 rounded-lg bg-teal-400/10 p-3">
          <p>
            {system === file.sheet.system
              ? 'File loaded with this sheet and its private story.'
              : 'Bringing identity and private story only. This system starts with fresh stats and gear.'}
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setFile(undefined);
              setName('');
              setSpecies('');
              setPlayer('');
            }}
          >
            Clear file
          </Button>
        </div>
      )}
      {native ? (
        <p>Review the name, then edit scores, resources and gear on the saved sheet.</p>
      ) : (
        <>
          <label className="block">
            Species
            <input value={species} onChange={(e) => setSpecies(e.target.value)} className={SYSTEM_FIELD} />
          </label>
          <SrdFields build={build} onChange={setBuild} />
        </>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer py-2 text-amber-200">Open a RealmWeaver character file</summary>
        <label>
          Kids on Bikes, Blades in the Dark or Draw Steel JSON
          <input
            type="file"
            accept=".json,application/json"
            className="block w-full py-3"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void load(f);
            }}
          />
        </label>
      </details>
      {error && (
        <p role="alert" className="text-amber-200">
          {error}
        </p>
      )}
      <Button disabled={!name.trim() || (!native && !build.hpMax)} onClick={() => void submit(native)}>
        Create character
      </Button>
    </fieldset>
  );
}
