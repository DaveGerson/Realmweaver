
import { useCallback, useState } from 'react';

export interface ModalState {
  isCoachOpen: boolean;
  isWizardOpen: boolean;
  /** The Evocation Wizard was opened to bring in the GM's own text. */
  wizardTakesText: boolean;
  isWorldSimOpen: boolean;
  isFirstCampaignWizardOpen: boolean;
  isExportModalOpen: boolean;
  isContinuityCheckerOpen: boolean;
  isShortcutsHelpOpen: boolean;
  isCommandPaletteOpen: boolean;
  /** The words the command palette opens with. */
  paletteWords: string;
  isSidebarOpen: boolean;

  setIsCoachOpen: (v: boolean) => void;
  setIsWizardOpen: (v: boolean) => void;
  /** Opens the Evocation Wizard where the GM's own text goes. */
  bringInText: () => void;
  setIsWorldSimOpen: (v: boolean) => void;
  setIsFirstCampaignWizardOpen: (v: boolean) => void;
  setIsExportModalOpen: (v: boolean) => void;
  setIsContinuityCheckerOpen: (v: boolean) => void;
  setIsShortcutsHelpOpen: (v: boolean) => void;
  setIsCommandPaletteOpen: (v: boolean) => void;
  setIsSidebarOpen: (v: boolean) => void;

  toggleCoach: () => void;
  toggleWizard: () => void;
  toggleWorldSim: () => void;
  toggleSidebar: () => void;
  toggleCommandPalette: () => void;
  /** Opens the command palette on these words, over a page with its drawer shut. */
  searchEverything: (words: string) => void;
  toggleShortcutsHelp: () => void;
  toggleContinuityChecker: () => void;

  /**
   * Close the topmost open modal in priority order:
   * commandPalette > shortcutsHelp > continuityChecker > coach > worldSim > exportModal
   * The Evocation Wizard is not among them: it may ask first, so its own dialog takes Escape.
   * Returns true if any modal was closed, false if all were already closed.
   */
  closeTopModal: () => boolean;
}

export function useModalState(): ModalState {
  const [isCoachOpen, setIsCoachOpen] = useState(false);
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [wizardTakesText, setWizardTakesText] = useState(false);
  const [isWorldSimOpen, setIsWorldSimOpen] = useState(false);
  const [isFirstCampaignWizardOpen, setIsFirstCampaignWizardOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isContinuityCheckerOpen, setIsContinuityCheckerOpen] = useState(false);
  const [isShortcutsHelpOpen, setIsShortcutsHelpOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [paletteWords, setPaletteWords] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const toggleCoach = () => setIsCoachOpen(prev => !prev);
  const toggleWizard = () => {
    setWizardTakesText(false);
    setIsWizardOpen(prev => !prev);
  };
  const bringInText = () => {
    setWizardTakesText(true);
    setIsWizardOpen(true);
  };
  const toggleWorldSim = () => setIsWorldSimOpen(prev => !prev);
  const toggleSidebar = () => setIsSidebarOpen(prev => !prev);
  const toggleCommandPalette = () => {
    setPaletteWords('');
    setIsCommandPaletteOpen(prev => !prev);
  };
  const searchEverything = useCallback((words: string) => {
    setIsSidebarOpen(false);
    setPaletteWords(words);
    setIsCommandPaletteOpen(true);
  }, []);
  const toggleShortcutsHelp = () => setIsShortcutsHelpOpen(prev => !prev);
  const toggleContinuityChecker = () => setIsContinuityCheckerOpen(prev => !prev);

  const closeTopModal = (): boolean => {
    if (isCommandPaletteOpen) { setIsCommandPaletteOpen(false); return true; }
    if (isShortcutsHelpOpen) { setIsShortcutsHelpOpen(false); return true; }
    if (isContinuityCheckerOpen) { setIsContinuityCheckerOpen(false); return true; }
    if (isCoachOpen) { setIsCoachOpen(false); return true; }
    if (isWorldSimOpen) { setIsWorldSimOpen(false); return true; }
    if (isExportModalOpen) { setIsExportModalOpen(false); return true; }
    return false;
  };

  return {
    isCoachOpen,
    isWizardOpen,
    wizardTakesText,
    isWorldSimOpen,
    isFirstCampaignWizardOpen,
    isExportModalOpen,
    isContinuityCheckerOpen,
    isShortcutsHelpOpen,
    isCommandPaletteOpen,
    paletteWords,
    isSidebarOpen,

    setIsCoachOpen,
    setIsWizardOpen,
    bringInText,
    setIsWorldSimOpen,
    setIsFirstCampaignWizardOpen,
    setIsExportModalOpen,
    setIsContinuityCheckerOpen,
    setIsShortcutsHelpOpen,
    setIsCommandPaletteOpen,
    setIsSidebarOpen,

    toggleCoach,
    toggleWizard,
    toggleWorldSim,
    toggleSidebar,
    toggleCommandPalette,
    searchEverything,
    toggleShortcutsHelp,
    toggleContinuityChecker,

    closeTopModal,
  };
}
