
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { CancelRequestButton } from '../dialogs/CancelRequestButton';
import { inputBaseClasses } from '../common/Textarea';
import type { Campaign, ChatMessage, DraftEntity, ModelTier, RealmChatResponse, NPC, Location, Faction, Item, Adventure, Article } from '../../types/index';
import { chatWithRealmWeaver } from '../../services/aiService';
import { twMerge } from 'tailwind-merge';
import { reviseAdventureScenes } from '@/services/linking/sceneLinks';
import { buildCampaignContext } from '../../services/contextBuilder';
import { LinkedText } from '../common/LinkedText';
import type { QuickCardEntityType } from '../common/EntityQuickCard';
import { useConversation } from './conversations';
import { approvedEdit, caughtUp, storedRecord, undecidedNote, withLoaded } from './draftChanges';
import { addReply } from './draftReply';
import { useRealmChatLauncherSlot } from './launcherSlot';

// Editors
import { NpcEditor } from '../editors/NpcEditor';
import { LocationEditor } from '../editors/LocationEditor';
import { FactionEditor } from '../editors/FactionEditor';
import { ItemEditor } from '../editors/ItemEditor';
import { AdventureEditor } from '../editors/AdventureEditor';
import { ArticleEditor } from '../editors/ArticleEditor';
import { LocalDraftFieldCommitContext } from '../../hooks/useDebouncedFieldCommit';
import { newId } from '../../utils/newId';

interface RealmChatWidgetProps {
  campaign: Campaign;
  onAddToCampaign: (type: string, data: any) => void;
  onUpdateCampaign?: (type: string, id: string, data: any) => void;
  isMockMode: boolean;
  onNavigate?: (entityType: QuickCardEntityType, entityId: string) => void;
}

interface CancelAnswerProps {
  answering: boolean;
  onCancel: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}

/** Cancel beside the message box, while an answer is on its way. */
function CancelAnswer({ answering, onCancel, inputRef }: CancelAnswerProps) {
  if (!answering) return null;
  return <CancelRequestButton onCancel={onCancel} focusAfter={inputRef} className="flex-shrink-0" />;
}

export const RealmChatWidget: React.FC<RealmChatWidgetProps> = ({ campaign, onAddToCampaign, onUpdateCampaign, isMockMode, onNavigate }) => {
  // The header's launcher slot, when a header is mounted (see launcherSlot.tsx).
  const launcherSlot = useRealmChatLauncherSlot();
  const launcherRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false); // New state for minimized view
  const {
    history, setHistory, drafts, setDrafts, approvedLog, setApprovedLog,
    selectedDraftId, setSelectedDraftId, input, setInput, request, setRequest, currentDrafts,
    draftNotes, setDraftNotes,
  } = useConversation(campaign.id);
  const isLoading = request !== null;
  const [tier, setTier] = useState<ModelTier>('standard');
  const [isEntityPickerOpen, setIsEntityPickerOpen] = useState(false);
  const [entityPickerSearch, setEntityPickerSearch] = useState('');

  // Context for AI calls (e.g. RegenerateButton, "Generate next scene") made
  // from *inside* a draft editor below — CLAUDE.md requires campaignContext
  // be passed to every AI generation call so results stay consistent with
  // the world (finding #64).
  const draftEditorContext = useMemo(
    () => buildCampaignContext({ variant: 'generation', campaign, sceneLinks: 'roster' }),
    [campaign],
  );

  const draftEditorRef = useRef<HTMLDivElement>(null);
  const chatListRef = useRef<HTMLDivElement>(null);

  // Scroll the message list itself — scrollIntoView would also scroll every
  // scrollable ancestor and drag the page behind the panel.
  useEffect(() => {
    const list = chatListRef.current;
    if (isOpen && !isMinimized && list) {
      list.scrollTo?.({ top: list.scrollHeight, behavior: 'smooth' });
    }
  }, [history, isLoading, isOpen, isMinimized]);

  const handleOpen = () => {
      setIsOpen(true);
      setIsMinimized(false);
  }

  const handleClose = () => {
      setIsOpen(false);
      setIsEntityPickerOpen(false);
      requestAnimationFrame(() => launcherRef.current?.focus());
  };

  // Escape backs out one layer at a time: the entity picker, then an open
  // draft, then the panel itself. Listened for on the document because focus
  // often isn't in the panel (the input is disabled while a reply loads); a
  // modal dialog open on top keeps Escape for itself.
  useEffect(() => {
      if (!isOpen) return;
      const onKeyDown = (e: KeyboardEvent) => {
          if (e.key !== 'Escape' || e.defaultPrevented) return;
          if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
          e.preventDefault();
          if (isEntityPickerOpen) {
              setIsEntityPickerOpen(false);
              setEntityPickerSearch('');
          } else if (selectedDraftId) {
        finishTyping(draftEditorRef.current);
              setSelectedDraftId(null);
          } else {
              setIsOpen(false);
              requestAnimationFrame(() => launcherRef.current?.focus());
          }
      };
      document.addEventListener('keydown', onKeyDown);
      return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isEntityPickerOpen, selectedDraftId, setSelectedDraftId]);

  // Opening the panel puts the cursor in the message box.
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
      if (isOpen && !isMinimized) requestAnimationFrame(() => inputRef.current?.focus());
  }, [isOpen, isMinimized]);

  const handleNewConversation = () => {
    request?.abort();
    setRequest(null);
      setHistory([]);
      setDrafts([]);
      setApprovedLog([]);
      setSelectedDraftId(null);
    setDraftNotes({});
  };

  /**
   * Stops the answer and gives the GM their words back to change. One request runs at a time, so the last line they
   * sent is the unanswered one. The rest of the talk and the drafts stay.
   */
  const handleCancel = () => {
    request?.abort();
    setRequest(null);
    const unanswered = history.filter(msg => msg.role === 'user').at(-1);
    if (!unanswered) return;
    setHistory(prev => prev.filter(msg => msg.id !== unanswered.id));
    setInput(unanswered.text);
  };

  /** Adds the reply to the talk, and its drafts beside the GM's own edits. */
  const showReply = (response: RealmChatResponse, asked: DraftEntity[]) => {
    const { message: text, suggestions } = response;
    const typingIn = isHalfTypedEntry(document.activeElement) ? null : finishTyping(draftEditorRef.current);
    setHistory(prev => [...prev, { id: newId(), role: 'model', text, suggestions, timestamp: Date.now() }]);
    const edits = response.draftEntities.map(draft => reviewDraft(draft, asked, campaign));
    const shown = currentDrafts();
    const { drafts: next, talkNotes, draftNotes: nextNotes } = addReply(edits, asked, shown);
    const inList = (list: DraftEntity[], id: string) => list.find(d => d.id === id);
    setDrafts(next.map(draft => withLoaded(draft, inList(shown, draft.id), inList(asked, draft.id), campaign)));
    setDraftNotes(nextNotes);
    setHistory(prev => [...prev, ...talkNotes.map((note): ChatMessage => ({ id: newId(), role: 'model', text: note, timestamp: Date.now() }))]);
    typingIn?.focus({ preventScroll: true });
  };

  const handleSend = async (textOverride?: string) => {
    const textToSend = textOverride || input;
    if (!textToSend.trim()) return;

    const newUserMsg: ChatMessage = {
      id: newId(),
      role: 'user',
      text: textToSend,
      timestamp: Date.now(),
    };

    setHistory(prev => [...prev, newUserMsg]);
    setInput('');
    const asking = new AbortController();
    setRequest(asking);
    setDraftNotes({});
    const asked = drafts.map(draft => caughtUp(draft, campaign));
    setDrafts(asked);

    const context = buildCampaignContext({
      variant: 'chat',
      sceneLinks: 'roster',
      campaign,
      activeSceneId: campaign.activeSceneId,
      activeSessionId: campaign.activeSessionId,
    });

    try {
      const response = await chatWithRealmWeaver(
        [...history, newUserMsg],
        asked,
        approvedLog,
        context,
        tier,
        isMockMode, // Pass isMockMode
        undefined, // No focused entity type for general chat
        asking.signal,
      );
      if (asking.signal.aborted) return;
      showReply(response, asked);
    } catch (error) {
      if (asking.signal.aborted) return;
      console.error(error);
      setHistory(prev => [...prev, { id: newId(), role: 'model', text: "Sorry, something went wrong.", timestamp: Date.now() }]);
    }
    setRequest(null);
  };

  /** Saves a draft of a record already in the campaign. False when it stays open for the GM to choose. */
  const approveEdit = (
    draft: DraftEntity, stored: Record<string, unknown>, save: NonNullable<RealmChatWidgetProps['onUpdateCampaign']>,
  ): boolean => {
    const { changes, log, note, left } = approvedEdit(draft, stored);
    if (log) {
      save(draft.type, draft.id, changes);
      setApprovedLog(prev => [...prev, log]);
    }
    setHistory(prev => [...prev, { id: newId(), role: 'model', text: note, timestamp: Date.now() }]);
    if (!left) return true;
    setDrafts(prev => prev.map(d => d.id === draft.id ? left : d));
    setDraftNotes(({ [draft.id]: _old, ...others }) => others);
    return false;
  };

  const handleApprove = (draftId: string) => {
      const draft = drafts.find(d => d.id === draftId);
      if (!draft) return;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { id, ...dataWithoutId } = draft.data as any; 
      
    const stored = storedRecord(campaign, draft.id);
    if (stored && onUpdateCampaign) {
      if (!approveEdit(draft, stored, onUpdateCampaign)) return;
      } else {
          onAddToCampaign(draft.type, dataWithoutId);
          setApprovedLog(prev => [...prev, `Created ${draft.type}: ${(draft.data as any).name || (draft.data as any).title}`]);
          setHistory(prev => [...prev, {
              id: newId(),
              role: 'model',
              text: `I've added "${(draft.data as any).name || (draft.data as any).title}" to the campaign.`,
              timestamp: Date.now()
          }]);
      }
      
      setDrafts(prev => prev.filter(d => d.id !== draftId));
      setSelectedDraftId(null);
  };

  const handleUpdateDraft = (id: string, updates: any) => {
      setDrafts(prev => prev.map(d => d.id === id ? { ...d, data: { ...d.data, ...updates } } : d));
  };
  
  const handleDiscardDraft = (id: string) => {
      setDrafts(prev => prev.filter(d => d.id !== id));
      setSelectedDraftId(null);
  }

  const handleImportEntity = (type: string, id: string) => {
      let entity: any = null;
      if (type === 'npc') entity = campaign.npcs.find(n => n.id === id);
      else if (type === 'location') entity = campaign.locations.find(l => l.id === id);
      else if (type === 'faction') entity = campaign.factions.find(f => f.id === id);
      else if (type === 'item') entity = campaign.items.find(i => i.id === id);
      else if (type === 'adventure') entity = campaign.adventures.find(a => a.id === id);
      else if (type === 'article') entity = campaign.articles.find(a => a.id === id);

      if (entity) {
          const newDraft: DraftEntity = {
              id: entity.id,
              type: type as any,
              status: 'draft',
        data: { ...entity },
        loaded: entity,
          };
          
      setDraftNotes(({ [entity.id]: _old, ...others }) => others);
          // Remove if already exists to overwrite
          setDrafts(prev => [...prev.filter(d => d.id !== entity.id), newDraft]);
          setHistory(prev => [...prev, {
              id: newId(),
              role: 'model',
              text: `I've loaded "${entity.name || entity.title}" into the chat. What would you like to change?`,
              timestamp: Date.now()
          }]);
          setIsEntityPickerOpen(false);
          setEntityPickerSearch('');
      }
  }

  // Filter all entity lists for the entity picker search (case-insensitive name match)
  const filteredPickerNpcs = useMemo(() => {
      if (!entityPickerSearch) return campaign.npcs;
      const q = entityPickerSearch.toLowerCase();
      return campaign.npcs.filter(e => e.name.toLowerCase().includes(q));
  }, [campaign.npcs, entityPickerSearch]);
  const filteredPickerLocations = useMemo(() => {
      if (!entityPickerSearch) return campaign.locations;
      const q = entityPickerSearch.toLowerCase();
      return campaign.locations.filter(e => e.name.toLowerCase().includes(q));
  }, [campaign.locations, entityPickerSearch]);
  const filteredPickerFactions = useMemo(() => {
      if (!entityPickerSearch) return campaign.factions;
      const q = entityPickerSearch.toLowerCase();
      return campaign.factions.filter(e => e.name.toLowerCase().includes(q));
  }, [campaign.factions, entityPickerSearch]);
  const filteredPickerItems = useMemo(() => {
      if (!entityPickerSearch) return campaign.items;
      const q = entityPickerSearch.toLowerCase();
      return campaign.items.filter(e => e.name.toLowerCase().includes(q));
  }, [campaign.items, entityPickerSearch]);
  const filteredPickerAdventures = useMemo(() => {
      if (!entityPickerSearch) return campaign.adventures;
      const q = entityPickerSearch.toLowerCase();
      return campaign.adventures.filter(e => e.title.toLowerCase().includes(q));
  }, [campaign.adventures, entityPickerSearch]);
  const filteredPickerArticles = useMemo(() => {
      if (!entityPickerSearch) return campaign.articles;
      const q = entityPickerSearch.toLowerCase();
      return campaign.articles.filter(e => e.title.toLowerCase().includes(q));
  }, [campaign.articles, entityPickerSearch]);

  const selectedDraft = drafts.find(d => d.id === selectedDraftId);

  // In the header the launcher is a toggle that stays put while the panel is
  // open; without a header it is the old floating button, hidden while open.
  const launcher = launcherSlot ? (
      <button
          ref={launcherRef}
          onClick={isOpen ? handleClose : handleOpen}
          aria-label={isOpen ? 'Close RealmChat' : 'Open RealmChat'}
          aria-expanded={isOpen}
          title="RealmChat — create or edit with the AI"
          // A plain string on purpose: twMerge reads the legacy `bg-gradient-to-br` as
          // a background colour and would drop `bg-indigo-600` (the e2e suite finds the
          // launcher by it).
          className={`relative flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 bg-gradient-to-br from-indigo-400 via-indigo-600 to-indigo-900 text-white ring-1 ring-inset shadow-[0_6px_18px_-8px_rgb(99_102_241/0.9)] transition-[filter,transform] duration-150 hover:brightness-110 active:translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/80 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${isOpen ? 'brightness-110 ring-indigo-200/50' : 'ring-white/20'}`}
      >
          <Icons.Chat className="h-[18px] w-[18px]" />
      </button>
  ) : !isOpen ? (
      <button
          ref={launcherRef}
          onClick={handleOpen}
          className="fixed right-3 sm:right-6 bottom-3 sm:bottom-6 p-3.5 bg-indigo-600 bg-gradient-to-br from-indigo-400 via-indigo-600 to-indigo-900 text-white rounded-2xl shadow-[0_12px_32px_-10px_rgb(99_102_241/0.85)] ring-1 ring-inset ring-white/20 hover:brightness-110 hover:-translate-y-0.5 transition-[transform,filter] z-[70]"
          aria-label="Open RealmChat"
          title="RealmChat — create or edit with the AI"
      >
          <Icons.Chat className="w-6 h-6" />
      </button>
  ) : null;

  return (
    // Skips the editors' 400 ms save delay, so Approve and a late reply see what was just typed.
    <LocalDraftFieldCommitContext.Provider value>
        {launcherSlot && launcher ? createPortal(launcher, launcherSlot) : launcher}

        {/* Main Window — drops down under its header launcher; floats bottom-right without one. */}
        {isOpen && (
            <div
                role="dialog"
                aria-label="RealmChat"
                className={twMerge(
                "fixed flex flex-col overflow-hidden rounded-2xl border border-indigo-300/15 bg-slate-900/95 backdrop-blur-xl shadow-float z-[70] transition-[height] duration-300",
                launcherSlot
                    ? "right-2 top-[3.75rem] w-[calc(100vw-1rem)] sm:right-4 sm:w-[440px]"
                    : "bottom-3 right-3 sm:bottom-6 sm:right-6 w-full sm:w-[450px] max-w-[calc(100vw-1.5rem)]",
                isMinimized
                    ? "h-auto"
                    : launcherSlot
                        ? "h-[calc(100dvh-4.5rem)] sm:h-[min(700px,calc(100dvh-5rem))] animate-in fade-in slide-in-from-top-2 duration-200"
                        : "h-[calc(100vh-6rem)] sm:h-[700px] animate-fade-in"
            )}>
                {/* Header */}
                <header 
                    className="flex items-center justify-between gap-2 p-3 bg-gradient-to-r from-indigo-500/[0.12] to-transparent border-b border-white/[0.07] cursor-pointer"
                    onClick={() => isMinimized && setIsMinimized(false)}
                >
                    <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-400 to-indigo-700 text-white shadow-[0_4px_12px_-4px_rgb(99_102_241/0.8)]" aria-hidden="true">
                            <Icons.Chat className="w-4 h-4" />
                        </span>
                        <h3 className="truncate font-display text-xl font-semibold text-slate-50">RealmChat</h3>
                        {isMockMode && <span className="flex-shrink-0 px-2 py-0.5 text-[10px] bg-indigo-500/20 border border-indigo-300/30 text-indigo-100 rounded-full font-sans font-semibold tracking-wide">MOCK</span>}
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-0.5 sm:gap-1" onClick={e => e.stopPropagation()}>
                         {!isMinimized && (
                             <>
                                <Button
                                    variant="icon"
                                    onClick={handleNewConversation}
                                    title="New Conversation"
                                    aria-label="New conversation"
                                    className="hover:text-indigo-200"
                                >
                                    <Icons.Plus className="w-4 h-4" />
                                </Button>
                                <Button
                                    variant="icon"
                                    onClick={() => setIsEntityPickerOpen(p => !p)}
                                    title="Load Existing Entity"
                                    aria-label="Load an existing entity"
                                    aria-pressed={isEntityPickerOpen}
                                    className={isEntityPickerOpen ? 'bg-indigo-500/25 text-indigo-100 hover:bg-indigo-500/35' : ''}
                                >
                                    <Icons.FolderOpen className="w-4 h-4" />
                                </Button>
                                <select
                                    value={tier}
                                    onChange={(e) => setTier(e.target.value as ModelTier)}
                                    aria-label="Model tier"
                                    className="hidden sm:block max-w-[100px] rounded-lg border border-white/10 bg-slate-950/70 px-2 py-1 text-xs text-slate-300 focus:border-indigo-400/60 focus:outline-none focus:ring-2 focus:ring-indigo-400/20"
                                >
                                    <option value="lite">Fast</option>
                                    <option value="standard">Smart</option>
                                    <option value="quality">Best</option>
                                </select>
                             </>
                         )}
                        {isMinimized ? (
                            <Button variant="icon" onClick={() => setIsMinimized(false)} title="Expand" aria-label="Expand RealmChat">
                                <Icons.Maximize className="w-4 h-4" />
                            </Button>
                        ) : (
                            <Button variant="icon" onClick={() => setIsMinimized(true)} title="Minimize" aria-label="Minimize RealmChat">
                                <Icons.Minus className="w-4 h-4" />
                            </Button>
                        )}
                        <Button variant="icon" onClick={handleClose} title="Close" aria-label="Close RealmChat">
                            <Icons.X className="w-4 h-4" />
                        </Button>
                    </div>
                </header>

                {!isMinimized && (
                    <div className="flex-1 flex flex-col overflow-hidden relative">
                        
                        {/* Entity Picker Overlay */}
                        {isEntityPickerOpen && (
                            <div className="absolute inset-0 bg-slate-900 z-20 flex flex-col animate-in fade-in duration-200">
                                <div className="p-3 border-b border-white/[0.07] flex justify-between items-center">
                                    <h4 className="text-sm font-semibold text-slate-100">Load Entity to Edit</h4>
                                    <Button variant="icon" aria-label="Close the entity list" onClick={() => { setIsEntityPickerOpen(false); setEntityPickerSearch(''); }}>
                                        <Icons.X className="w-4 h-4" />
                                    </Button>
                                </div>
                                <div className="p-2 border-b border-white/[0.06]">
                                    <input
                                        type="text"
                                        value={entityPickerSearch}
                                        onChange={e => setEntityPickerSearch(e.target.value)}
                                        placeholder="Search entities..."
                                        className={`${inputBaseClasses} w-full px-3 py-1.5 text-sm`}
                                        autoFocus
                                    />
                                </div>
                                <div className="flex-1 overflow-y-auto p-2 custom-scrollbar">
                                    <EntityPickerList title="NPCs" items={filteredPickerNpcs} type="npc" onSelect={handleImportEntity} />
                                    <EntityPickerList title="Locations" items={filteredPickerLocations} type="location" onSelect={handleImportEntity} />
                                    <EntityPickerList title="Factions" items={filteredPickerFactions} type="faction" onSelect={handleImportEntity} />
                                    <EntityPickerList title="Items" items={filteredPickerItems} type="item" onSelect={handleImportEntity} />
                                    <EntityPickerList title="Adventures" items={filteredPickerAdventures} type="adventure" onSelect={handleImportEntity} />
                                    <EntityPickerList title="Lore" items={filteredPickerArticles} type="article" onSelect={handleImportEntity} />
                                    {entityPickerSearch && filteredPickerNpcs.length === 0 && filteredPickerLocations.length === 0 && filteredPickerFactions.length === 0 && filteredPickerItems.length === 0 && filteredPickerAdventures.length === 0 && filteredPickerArticles.length === 0 && (
                                        <p className="text-center text-slate-500 text-sm py-6">No entities match "{entityPickerSearch}"</p>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Chat Area */}
                        <div ref={chatListRef} className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar pb-4">
                            {/* Drafts Panel (Overlay at top if present) */}
                            {drafts.length > 0 && (
                                <div className="flex gap-2 overflow-x-auto py-2 mb-2 border-b border-white/[0.06]">
                                    {drafts.map(draft => (
                                        <button 
                                            key={draft.id}
                                            onClick={() => setSelectedDraftId(draft.id)}
                                            className="flex items-center gap-2 bg-indigo-500/10 border border-indigo-300/25 px-3 py-1.5 rounded-full text-xs text-indigo-100 whitespace-nowrap hover:bg-indigo-500/20 transition-colors"
                                        >
                                            <Icons.Edit className="w-3 h-3" />
                                            {/* @ts-ignore */}
                                            <span className="max-w-[100px] truncate">{draft.data.name || draft.data.title || 'Untitled'}</span>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {history.length === 0 && (
                                <div className="text-center text-slate-400 mt-10 space-y-2.5 px-2">
                                    <span className="mx-auto mb-1 flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-300/25 bg-indigo-500/10 text-indigo-200" aria-hidden="true">
                                        <Icons.Sparkles className="w-6 h-6" />
                                    </span>
                                    <p className="font-display text-2xl font-semibold text-slate-100">Hello! I'm RealmChat.</p>
                                    <p className="text-sm leading-relaxed">I can help you create or edit NPCs, locations, and more. Try asking:</p>
                                    <button onClick={() => handleSend("Create a goblin merchant")} className="block w-full text-xs text-slate-300 bg-white/[0.04] border border-white/[0.07] p-2.5 rounded-xl hover:bg-indigo-500/10 hover:border-indigo-300/25 hover:text-indigo-50 transition-colors">"Create a goblin merchant"</button>
                                    <button onClick={() => handleSend("I need a spooky forest location")} className="block w-full text-xs text-slate-300 bg-white/[0.04] border border-white/[0.07] p-2.5 rounded-xl hover:bg-indigo-500/10 hover:border-indigo-300/25 hover:text-indigo-50 transition-colors">"I need a spooky forest location"</button>
                                </div>
                            )}
                            {history.map(msg => (
                                <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                                    <div className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${msg.role === 'user' ? 'rounded-br-md bg-indigo-500/20 border border-indigo-300/25 text-indigo-50' : 'rounded-bl-md bg-white/[0.04] text-slate-200 border border-white/[0.07]'}`}>
                                        {msg.role === 'model' && onNavigate ? (
                                            <LinkedText text={msg.text} onNavigate={onNavigate} />
                                        ) : (
                                            msg.text
                                        )}
                                    </div>
                                    {msg.suggestions && msg.suggestions.length > 0 && (
                                        <div className="flex flex-wrap gap-2 mt-2">
                                            {msg.suggestions.map((s, i) => (
                                                <button 
                                                    key={i} 
                                                    onClick={() => handleSend(s)}
                            disabled={isLoading}
                            className="text-xs bg-indigo-500/10 border border-indigo-300/25 text-indigo-100 px-2.5 py-1 rounded-full hover:bg-indigo-500/20 transition-colors disabled:opacity-50"
                                                >
                                                    {s}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ))}
                            {isLoading && (
                                <div className="flex w-16 justify-center gap-1.5 self-start rounded-2xl rounded-bl-md border border-white/[0.07] bg-white/[0.04] px-3 py-3" role="status" aria-label="RealmChat is thinking">
                                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-300 animate-ember" style={{ animationDelay: '0s' }}></span>
                                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-300 animate-ember" style={{ animationDelay: '0.2s' }}></span>
                                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-300 animate-ember" style={{ animationDelay: '0.4s' }}></span>
                                </div>
                            )}
                        </div>

                        {/* Input Area */}
                        <div className="p-3 bg-slate-950/40 border-t border-white/[0.07]">
                            <div className="flex gap-2">
                                <input
                                    ref={inputRef}
                                    type="text"
                                    value={input}
                                    onChange={(e) => setInput(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                                    placeholder="Type a message..."
                                    className="flex-1 bg-slate-950/70 border border-white/10 rounded-xl px-3 py-2 text-sm shadow-[inset_0_1px_2px_rgb(0_0_0/0.4)] focus:border-indigo-400/60 focus:ring-4 focus:ring-indigo-400/10 outline-none text-slate-200 placeholder:text-slate-500"
                                    disabled={isLoading}
                                />
                  <CancelAnswer answering={isLoading} onCancel={handleCancel} inputRef={inputRef} />
                                <Button onClick={() => handleSend()} disabled={isLoading || !input.trim()} size="sm" aria-label="Send" className="rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 disabled:bg-white/[0.07]">
                                    <Icons.Send className="w-4 h-4" />
                                </Button>
                            </div>
                        </div>

                        {/* Draft Editor Overlay */}
              {/* Keyed so what is half typed in one campaign's draft does not show in another's. */}
                        {selectedDraft && (
                <div key={campaign.id} ref={draftEditorRef} className="absolute inset-0 z-30 bg-slate-950 flex flex-col animate-fade-in">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-slate-900 p-3">
                                    <h4 className="min-w-0 text-sm font-semibold text-slate-100">
                                        <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-indigo-200/80">Editing {selectedDraft.type}</span>
                                        {/* @ts-ignore */}
                                        <span className="font-serif">{selectedDraft.data.name || selectedDraft.data.title || 'Untitled'}</span>
                                    </h4>
                                    <div className="flex gap-2">
                                        <Button size="sm" variant="ghost" onClick={() => handleDiscardDraft(selectedDraft.id)}>Discard</Button>
                      <ApproveButton onApprove={() => handleApprove(selectedDraft.id)} />
                                    </div>
                                </div>
                  <DraftNote texts={[draftNotes[selectedDraft.id], undecidedNote(selectedDraft, campaign)]} />
                                <div className="flex-1 overflow-y-auto custom-scrollbar bg-slate-900/60">
                                    {selectedDraft.type === 'npc' && (
                                        <NpcEditor 
                                            npc={selectedDraft.data as NPC} 
                                            factions={campaign.factions}
                                            onUpdate={(_, data) => handleUpdateDraft(selectedDraft.id, data)} 
                                            onDelete={() => {}}
                                            isMockMode={isMockMode}
                                            isPreview
                                        />
                                    )}
                                    {selectedDraft.type === 'location' && (
                                        <LocationEditor 
                                            location={selectedDraft.data as Location} 
                                            allLocations={campaign.locations}
                                            onUpdate={(_, data) => handleUpdateDraft(selectedDraft.id, data)} 
                                            onDelete={() => {}}
                                            isMockMode={isMockMode}
                                            isPreview
                                        />
                                    )}
                                    {selectedDraft.type === 'faction' && (
                                        <FactionEditor
                                            faction={selectedDraft.data as Faction}
                                            allNpcs={campaign.npcs}
                                            onUpdate={(_, data) => handleUpdateDraft(selectedDraft.id, data)}
                                            onDelete={() => {}}
                                            isMockMode={isMockMode}
                                            // This faction is an unsaved chat draft — even though its id is a
                                            // real uuid (not 'preview'), it isn't in the campaign yet, so
                                            // "Generate member NPC" must stay disabled until Approve commits
                                            // it (finding #71).
                                            isPreview
                                        />
                                    )}
                                    {selectedDraft.type === 'item' && (
                                        <ItemEditor 
                                            item={selectedDraft.data as Item} 
                                            onUpdate={(_, data) => handleUpdateDraft(selectedDraft.id, data)} 
                                            onDelete={() => {}}
                                            isMockMode={isMockMode}
                                            isPreview
                                        />
                                    )}
                                    {selectedDraft.type === 'adventure' && (
                                        <AdventureEditor
                                            adventure={selectedDraft.data as Adventure}
                                            campaign={campaign}
                                            onUpdate={(_, data) => handleUpdateDraft(selectedDraft.id, data)}
                                            isMockMode={isMockMode}
                                            campaignContext={draftEditorContext}
                                            isPreview
                                        />
                                    )}
                                    {selectedDraft.type === 'article' && (
                                        <ArticleEditor 
                                            article={selectedDraft.data as Article} 
                                            allArticles={campaign.articles}
                        allNpcs={campaign.npcs}
                        allLocations={campaign.locations}
                        allFactions={campaign.factions}
                        allItems={campaign.items}
                                            onUpdate={(_, data) => handleUpdateDraft(selectedDraft.id, data)} 
                                            onDelete={() => {}}
                                            isMockMode={isMockMode}
                                            isPreview
                                        />
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        )}
    </LocalDraftFieldCommitContext.Provider>
  );
};

/** Approving again can replace the GM's words, so it takes a press of its own: not a double click, nor Enter held down. */
const ApproveButton = ({ onApprove }: { onApprove: () => void }) => (
  <Button
    size="sm"
    className="bg-indigo-600 text-white hover:bg-indigo-500"
    onKeyDown={event => { if (event.repeat) event.preventDefault(); }}
    onClick={event => { if (event.detail < 2) onApprove(); }}
  >
    <Icons.CheckCircle className="w-4 h-4 mr-2" /> Approve
  </Button>
);

/** Says over an open draft what the last reply did to it, or what is left to choose: the editor covers the talk. */
const DraftNote = ({ texts }: { texts: (string | undefined)[] }) => (
  <p role="status" aria-label="About this draft" className="border-b border-white/[0.07] bg-indigo-500/10 px-3 py-2 text-xs text-indigo-100 empty:hidden">{texts.filter(Boolean).join(' ')}</p>
);

/** A box that adds an entry to a list on blur: a reply must not cut its words in two, and they are in no field yet. */
const isHalfTypedEntry = (field: Element | null) => field instanceof HTMLElement && field.dataset.addsOnBlur !== undefined;

/** Some fields save only when they lose the focus: takes it from the one being typed in, and returns that field. */
function finishTyping(editor: HTMLElement | null): HTMLElement | null {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !editor?.contains(field)) return null;
  field.blur();
  return field;
}

const EntityPickerList = ({ title, items, type, onSelect }: { title: string, items: any[], type: string, onSelect: (t: string, id: string) => void }) => {
    if (!items || items.length === 0) return null;
    return (
        <div className="mb-3">
            <h5 className="px-2 mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">{title}</h5>
            <div className="space-y-1">
                {items.map(item => (
                    <button 
                        key={item.id} 
                        onClick={() => onSelect(type, item.id)}
                        className="w-full truncate rounded-lg px-2 py-1.5 text-left font-serif text-sm text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-slate-50"
                    >
                        {item.name || item.title}
                    </button>
                ))}
            </div>
        </div>
    )
}

// Imported adventures can be revised over several turns. Carry forward the
// draft's local IDs, including scenes added since the last approval.
function reviewDraft(draft: DraftEntity, previous: DraftEntity[], campaign: Campaign): DraftEntity {
  if (draft.type !== 'adventure') return draft;
  const source = campaign.adventures.find(a => a.id === draft.id);
  if (!source) return draft;
  const prior = previous.find(d => d.id === draft.id && d.type === 'adventure');
  const last = prior?.type === 'adventure' ? prior.data.scenes : undefined;
  const current = last?.every((s): s is Adventure['scenes'][number] => 'id' in s && typeof s.id === 'string')
    ? last : source.scenes;
  const scenes = reviseAdventureScenes(current, draft.data.scenes ?? [], campaign);
  return { ...draft, data: { ...draft.data, scenes } };
}
