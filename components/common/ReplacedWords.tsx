import { flushSync } from 'react-dom';
import { Button } from './Button';

interface ReplacedWordsProps {
  /** The id of the box the draft is in. It takes the focus when the words are back. */
  boxId: string;
  /** From `useDraftUndo`: null when no draft replaced anything the GM wrote. */
  putMineBack: (() => void) | null;
}

/** The line under a box whose words an AI draft replaced. It stays until the GM takes them back. */
export function ReplacedWords({ boxId, putMineBack }: ReplacedWordsProps) {
  if (!putMineBack) return null;
  const press = () => {
    // Rendered at once: the box can be locked until the draft in flight is gone.
    flushSync(putMineBack);
    document.getElementById(boxId)?.focus();
  };
  return (
    <div role="status" className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
      <p>The draft replaced what you wrote.</p>
      <Button type="button" variant="ghost" size="sm" onClick={press} className="text-amber-200">Put mine back</Button>
    </div>
  );
}
