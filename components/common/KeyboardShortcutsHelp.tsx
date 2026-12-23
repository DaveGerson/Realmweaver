
import React from 'react';
import { Icons } from '@/components/common/Icons';
import { Button } from '@/components/common/Button';
import { DialogShell } from '@/components/common/DialogShell';
import { SHORTCUTS, formatShortcut } from '@/utils/keyboardShortcuts';

interface KeyboardShortcutsHelpProps {
  isOpen: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsHelp: React.FC<KeyboardShortcutsHelpProps> = ({ isOpen, onClose }) => {
  return (
    <DialogShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Keyboard shortcuts"
    >
      <div className="w-80 bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-float overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.07]">
          <div className="flex items-center gap-2">
            <Icons.Keyboard className="w-4 h-4 text-amber-400" />
            <span className="font-serif text-[15px] font-semibold text-slate-50">Keyboard Shortcuts</span>
          </div>
          <Button
            variant="icon"
            onClick={onClose}
            aria-label="Close shortcuts help"
            type="button"
          >
            <Icons.X className="w-4 h-4" />
          </Button>
        </div>

        {/* Shortcut list */}
        <ul className="py-2">
          {SHORTCUTS.map((shortcut) => (
            <li
              key={shortcut.action + shortcut.key}
              className="flex items-center justify-between px-4 py-2"
            >
              <span className="text-sm text-slate-300">{shortcut.description}</span>
              <kbd className="ml-3 flex-shrink-0 inline-flex items-center px-2 py-0.5 rounded-md border border-white/10 bg-white/[0.05] text-amber-100 text-xs font-mono shadow-[inset_0_-1px_0_rgb(0_0_0/0.4)]">
                {formatShortcut(shortcut)}
              </kbd>
            </li>
          ))}
        </ul>

        {/* Footer note */}
        <div className="px-4 py-2.5 border-t border-white/[0.06] bg-slate-950/40">
          <p className="text-xs text-slate-500">Shortcuts are suppressed when typing in inputs.</p>
        </div>
      </div>
    </DialogShell>
  );
};
