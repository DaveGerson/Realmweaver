import React from 'react';
import type { DormantPiece } from '@/utils/dormantMaterial';
import { TwistCard, TwistProblem, TwistWait, type Twist } from './TwistCard';

/**
 * P2, the Callback Machine ("Complicate This"). DM Coach looks forward from a situation the GM
 * types; this looks back into the campaign's own dormant inventory and spends it, with nothing
 * typed. See `docs/design/storyteller-first-design.md` P2 and `lazy-dm-lens.md` §5.
 */
export interface Complication {
  /** The dormant pieces it spent. */
  material: DormantPiece[];
  twist: Twist;
}

interface ComplicationResultProps {
  /** The last complication. It is kept while another is on its way, so neither Cancel nor a failure loses it. */
  complication: Complication | null;
  /** The last press found nothing dormant. */
  nothingToSpend: boolean;
  isLoading: boolean;
  /** What went wrong with the last run, if anything did. */
  error: string | null;
  onTwist: (twist: Twist) => void;
  onAnother: () => void;
  onClose: () => void;
  onCancel: () => void;
  /** Takes the focus when Cancel or the card goes away. */
  focusAfter: React.RefObject<HTMLButtonElement | null>;
}

/** The spent pieces that the words do not already name. */
const UnnamedPieces: React.FC<{ complication: Complication }> = ({ complication: { material, twist } }) => {
  const unnamed = material.filter(piece => !twist.words.includes(piece.label));
  if (unnamed.length === 0) return null;
  return (
    <ul className="space-y-1">
      {unnamed.map(piece => (
        <li key={piece.id} className="text-[11px] leading-snug text-slate-400">
          <span className="text-slate-200 font-medium">{piece.label}</span>
          {' — '}{piece.reason}
        </li>
      ))}
    </ul>
  );
};

/** What "Complicate This" has to say: working, nothing to spend, what went wrong, or the complication. */
export const ComplicationResult: React.FC<ComplicationResultProps> = ({
  complication, nothingToSpend, isLoading, error, onTwist, onAnother, onClose, onCancel, focusAfter,
}) => {
  if (isLoading) {
    return (
      <TwistWait
        tool="Complicate This" label="Sampling the world for something to spend…" onCancel={onCancel} focusAfter={focusAfter}
      />
    );
  }
  return (
    <>
      {nothingToSpend && (
        <p role="status" className="text-xs text-slate-400 italic">
          Nothing dormant to spend right now — maybe it's time to write something new.
        </p>
      )}
      {error && !nothingToSpend && <TwistProblem message={error} />}
      {complication && (
        <TwistCard
          kind="complication"
          twist={complication.twist}
          onChange={onTwist}
          useItName="Use it — this complication"
          another={{ name: 'Another complication', onPress: onAnother }}
          close={{ name: 'Close this complication', onPress: onClose, focusAfter: () => focusAfter.current }}
        >
          <UnnamedPieces complication={complication} />
        </TwistCard>
      )}
    </>
  );
};
