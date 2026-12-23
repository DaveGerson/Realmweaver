/**
 * The sheet's Story tab: who the character is, apart from the 5.5e build. Their portrait, identity (the character's
 * and the player's names, and what the player wants more of), the character story profile with the
 * story page's blocks, and any text the character already had in the legacy social fields.
 *
 * Every field commits on blur as the store needs it: `updatePlayerCharacter` merges a patch
 * shallowly, so a change to `characterSocial` sends the whole object, never one key.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import type { CharacterSocial, PlayerCharacter } from '../../../types/index';
import { normalizePlayerCharacter } from '../../../utils/entityUtils';
import { foldCharacterStoryProfile } from '../../../utils/storyProfile';
import { inputBaseClasses, textareaBaseClasses } from '../../common/Textarea';
import { StoryProfileEditor, type StoryEntityChoice } from '../StoryProfileEditor';
import { PcPortraitSection } from '../PcPortraitSection';
import { LABEL, Panel } from './sheetParts';

export interface StoryTabProps {
  pc: PlayerCharacter;
  localEntities: StoryEntityChoice[];
  onUpdate: (id: string, updatedData: Partial<PlayerCharacter>) => void;
}

/**
 * A draft that follows `value` until the owner types in it, and commits on blur only if they did.
 * Focus alone never stops the following, and a blur without a keystroke commits nothing, so a
 * rename made elsewhere while a field is merely focused is not reverted. `commit` may answer the
 * text to show afterwards (a cleaned-up version of what was typed).
 */
function useBlurCommit(value: string, commit: (draft: string) => string | void) {
  const [draft, setDraft] = useState(value);
  const dirty = useRef(false);
  useEffect(() => {
    if (!dirty.current) setDraft(value);
  }, [value]);
  return {
    value: draft,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      dirty.current = true;
      setDraft(event.target.value);
    },
    onBlur: () => {
      if (!dirty.current) return;
      dirty.current = false;
      const shown = commit(draft);
      if (typeof shown === 'string') setDraft(shown);
    },
  };
}

const LEGACY_FIELDS: { key: Exclude<keyof CharacterSocial, 'characterName'>; label: string }[] = [
  { key: 'species', label: 'Species' },
  { key: 'background', label: 'Background' },
  { key: 'personality', label: 'Personality' },
  { key: 'appearance', label: 'Appearance' },
  { key: 'backstory', label: 'Backstory' },
  { key: 'ideals', label: 'Ideals' },
  { key: 'bonds', label: 'Bonds' },
  { key: 'flaws', label: 'Flaws' },
];

const splitLines = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean);

export const StoryTab: React.FC<StoryTabProps> = ({ pc, localEntities, onUpdate }) => {
  const uid = useId();
  // `pc` may predate defensive normalization: read every legacy field through the normalized copy.
  const normalized = normalizePlayerCharacter(pc);
  const social = normalized.characterSocial;
  const committedFlags = Array.isArray(pc.playerFlags) ? pc.playerFlags : [];

  const name = useBlurCommit(social.characterName, (draft) => {
    if (draft !== social.characterName) onUpdate(pc.id, { characterSocial: { ...social, characterName: draft } });
  });
  const player = useBlurCommit(pc.playerName ?? '', (draft) => {
    if (draft !== (pc.playerName ?? '')) onUpdate(pc.id, { playerName: draft });
  });
  const flags = useBlurCommit(committedFlags.join('\n'), (draft) => {
    const cleaned = splitLines(draft);
    if (cleaned.join('\n') !== committedFlags.join('\n')) {
      onUpdate(pc.id, { playerFlags: cleaned.length > 0 ? cleaned : undefined });
    }
    return cleaned.join('\n');
  });

  // A stored legacy field may not be text (null from an AI-parsed sheet, a number in a hand-edited save): show only text.
  const legacy = LEGACY_FIELDS.filter(({ key }) => typeof social[key] === 'string' && social[key].trim() !== '');

  return (
    <div className="space-y-6">
      <PcPortraitSection pc={pc} onUpdate={onUpdate} />

      <Panel title="Identity">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor={`${uid}-name`} className={`${LABEL} mb-1.5 block`}>Character name</label>
            <input id={`${uid}-name`} type="text" {...name} className={`${inputBaseClasses} w-full px-3 py-2 text-sm`} />
          </div>
          <div>
            <label htmlFor={`${uid}-player`} className={`${LABEL} mb-1.5 block`}>Player</label>
            <input id={`${uid}-player`} type="text" {...player} className={`${inputBaseClasses} w-full px-3 py-2 text-sm`} />
          </div>
        </div>
        <div className="mt-4">
          <label htmlFor={`${uid}-flags`} className={`${LABEL} mb-1.5 block`}>What this player wants more of</label>
          <p className="mb-2 text-sm leading-relaxed text-slate-400">
            Optional. One line each, in your own words: what you have noticed this player wants more of at the table.
          </p>
          <textarea
            id={`${uid}-flags`}
            rows={3}
            {...flags}
            placeholder={'e.g.\nwants more tactical combat\nloves it when NPCs remember them'}
            className={`${textareaBaseClasses} w-full px-3 py-2 text-sm leading-relaxed`}
          />
        </div>
      </Panel>

      <StoryProfileEditor
        key={pc.id}
        profile={foldCharacterStoryProfile(pc, pc.storyProfile)}
        seed={social}
        localEntities={localEntities}
        storyPage
        onChange={(storyProfile) => onUpdate(pc.id, { storyProfile })}
      />

      {legacy.length > 0 ? (
        <Panel
          title="From before the sheet"
          description="Text this character had before it had a 5.5e sheet. It is kept as it was."
        >
          <dl className="space-y-3 text-sm">
            {legacy.map(({ key, label }) => (
              <div key={key}>
                <dt className={LABEL}>{label}</dt>
                <dd className="mt-0.5 whitespace-pre-wrap leading-relaxed text-slate-300">{social[key]}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      ) : null}
    </div>
  );
};
