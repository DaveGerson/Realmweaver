import React from 'react';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';

interface ScribeButtonProps {
  /** Listening needs a Google Cloud key, or mock mode, which listens to nobody. */
  canListen: boolean;
  isListening: boolean;
  onToggle: () => void;
}

/** Starts and stops the AI Scribe, or says what it needs. */
export function ScribeButton({ canListen, isListening, onToggle }: ScribeButtonProps) {
  if (!canListen) {
    return (
      <span className="max-w-72 text-xs italic text-slate-400">
        AI Scribe (key required). Add a Google Cloud key in Setting Overview, under Live transcription.
      </span>
    );
  }
  return (
    <Button onClick={onToggle} size="sm" variant={isListening ? 'danger' : 'secondary'} className="min-h-10 md:min-h-0">
      {isListening ? (
        <><span className="mr-2 h-2 w-2 animate-pulse rounded-full bg-red-400" aria-hidden="true" /> Stop Scribe</>
      ) : (
        <><Icons.Mic className="mr-2 h-4 w-4" /> Enable AI Scribe</>
      )}
    </Button>
  );
}
