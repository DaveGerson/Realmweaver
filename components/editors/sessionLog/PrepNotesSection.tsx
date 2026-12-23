import React, { useState } from 'react';
import { composeStrongStartPrepNotes, parseStrongStartPrepNotes } from '../../../utils/strongStartFormat';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';
import { AiTextarea } from '../../common/Textarea';

interface PrepNotesSectionProps {
  /** The session's stored prep notes: its opening, when it has one, and the rest. */
  prepNotes: string;
  onChange: (prepNotes: string) => void;
  /** The GM has left a box: save what `onChange` last gave. */
  onCommit: () => void;
  onDraft: () => void;
  onCancelDraft: () => void;
  isDrafting: boolean;
}

/** The two boxes as typed, and the stored text they make. Storing trims them, so the boxes keep their own words. */
interface TypedNotes {
  opening: string | null;
  notes: string;
  stored: string;
}

function readStored(prepNotes: string): TypedNotes {
  const { strongStart, rest } = parseStrongStartPrepNotes(prepNotes);
  return { opening: strongStart, notes: rest, stored: prepNotes };
}

/** The session's opening and prep notes, a box each. With no opening there is one box, holding the notes as they are. */
export function PrepNotesSection({ prepNotes, onChange, onCommit, onDraft, onCancelDraft, isDrafting }: PrepNotesSectionProps) {
  const [typed, setTyped] = useState<TypedNotes | null>(null);
  // Text from anywhere else, such as an AI draft, replaces what was typed.
  const shown = typed?.stored === prepNotes ? typed : readStored(prepNotes);
  const type = ({ opening, notes }: Pick<TypedNotes, 'opening' | 'notes'>) => {
    const stored = opening === null ? notes : composeStrongStartPrepNotes(opening, notes);
    setTyped({ opening, notes, stored });
    onChange(stored);
  };
  const leave = () => {
    setTyped(null);
    onCommit();
  };
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-white/[0.06] bg-slate-900/55 p-4 lg:flex-grow">
      {shown.opening !== null && (
        <AiTextarea
          label="Strong Start (DM Eyes Only)" aria-label="Strong Start (DM Eyes Only)" rows={4} className="font-serif text-[15px]"
          value={shown.opening} onChange={(event) => type({ opening: event.target.value, notes: shown.notes })} onBlur={leave}
        />
      )}
      <AiTextarea
        label="Prep Notes (DM Eyes Only)" aria-label="Prep Notes (DM Eyes Only)" className="min-h-[200px]"
        placeholder="Key plot points, NPC motivations, monster tactics, secrets to reveal..."
        value={shown.notes} onChange={(event) => type({ opening: shown.opening, notes: event.target.value })} onBlur={leave}
        onAiGenerate={onDraft} isGenerating={isDrafting}
      />
      {isDrafting && (
        <div className="flex items-center justify-between gap-2" role="status">
          <span className="flex items-center gap-1.5 text-xs text-slate-400">
            <Icons.Sparkles className="h-3.5 w-3.5 animate-ember text-amber-300" aria-hidden="true" />
            Drafting prep notes…
          </span>
          <Button variant="ghost" size="sm" onClick={onCancelDraft}>Cancel</Button>
        </div>
      )}
    </section>
  );
}
