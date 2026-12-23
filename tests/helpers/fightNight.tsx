/**
 * One live session in the Session Runner, on a real store that never saves: an invented scene with a fight prepared,
 * its place with three zones, two heroes and the creatures. Open it when a test runs a fight at the GM's table. The
 * test file swaps `campaignService` for a store that does not persist before it calls these.
 */
import { useSyncExternalStore } from 'react';
import { render, screen } from '@testing-library/react';
import { SessionRunner } from '@/components/views/SessionRunner';
import { ConfirmDialogProvider } from '@/hooks/useConfirmDialog';
import { ToastProvider } from '@/hooks/useToast';
import { campaignService } from '@/services/campaignService';
import type { EncounterPlan, NPC, PlayerCharacter, Scene, Zone } from '@/types/index';
import {
  createDefaultLocation, createDefaultNpc, createDefaultPlayerCharacter, createDefaultScene, createDefaultSession,
} from '@/utils/entityUtils';
import { STAT_BLOCK_FORMAT } from '@/utils/statBlock5e/readStatBlock';

type Unsaved<T extends { id: string }> = Partial<Omit<T, 'id'>>;

const zone = (id: string, label: string): Zone => ({ id, label, tags: [], adjacent: [], seen: false });

export const DOCK_ZONES = [zone('records-room', 'Records room'), zone('loading-dock', 'Loading dock'), zone('water', 'The water')];

export const guardBlock = {
  format: STAT_BLOCK_FORMAT, name: 'Dock Guard', cr: '1/2', ac: { value: 15 }, hp: { average: 19 }, speed: { walk: 30 },
  actions: [{ name: 'Boat hook', description: 'Melee attack: +4 to hit, reach 10 ft. Hit: 7 piercing damage.' }],
};

export const addNpc = (name: string, over: Unsaved<NPC> = {}): string =>
  campaignService.createNpc({ ...createDefaultNpc(), name, ...over })!;

export function addHero(characterName: string, over: Unsaved<PlayerCharacter> = {}): string {
  const sheet = createDefaultPlayerCharacter();
  return campaignService.createPlayerCharacter({
    ...sheet, ...over, characterSocial: { ...sheet.characterSocial, characterName },
  })!;
}

export const quayFight = (over: Partial<EncounterPlan> = {}): EncounterPlan => ({
  format: 'rw.encounter-plan/1',
  title: 'The lamp goes out',
  stakes: 'The ledger burns if the guards reach the stove.',
  groups: [{ template: 'Dock Guard', count: 3, side: 'enemies' }, { template: 'Vesk', side: 'enemies' }],
  phases: [{
    id: 'bell', title: 'The bell', trigger: 'when the lamp breaks', changes: 'two more guards come up the ladder',
    cue: 'A bell rings under the floor.',
  }],
  twists: ['Vesk wants to be caught.'],
  ...over,
});

/** The live campaign: the scene on stage has `encounter` prepared, unless it is null. Gives the ids it made. */
export function startNight({ encounter = quayFight(), scene = {} }: { encounter?: EncounterPlan | null; scene?: Unsaved<Scene> } = {}) {
  campaignService.createCampaign('Low tide', 'A harbour town at the end of the season.');
  const guard = addNpc('Dock Guard', { kind: 'creature', statBlock: guardBlock });
  const vesk = addNpc('Vesk', { stats: 'AC 17, HP 65, CR 5' });
  const dock = campaignService.createLocation({ ...createDefaultLocation(), name: 'The Customs House', zones: DOCK_ZONES })!;
  const adventureId = campaignService.createFullAdventure({
    title: 'Smugglers', hook: '', theme: '', level: 3,
    scenes: [{
      ...createDefaultScene(), title: 'Smugglers Below', locationId: dock, ...(encounter ? { encounter } : {}), ...scene,
    }],
  })!;
  const sceneId = night().adventures.find(a => a.id === adventureId)!.scenes[0].id;
  const sessionId = campaignService.createSessionLog({ ...createDefaultSession(), title: 'Session 4', plannedSceneIds: [sceneId] })!;
  campaignService.goLive(sessionId);
  return { guard, vesk, dock, sceneId, sessionId };
}

export const night = () => campaignService.getActiveCampaign()!;
export const board = () => night().activeEncounter?.combatants ?? [];
export const liveLog = (sessionId: string) => night().sessionLogs.find(log => log.id === sessionId)!;

function Runner({ sessionId }: { sessionId: string }) {
  useSyncExternalStore(campaignService.subscribe, campaignService.getState);
  return <SessionRunner campaign={night()} sessionLog={liveLog(sessionId)} isMockMode onEndSession={() => {}} onOpenCoach={() => {}} />;
}

/** Shows the Session Runner for that session; it follows the store, as in the app. */
export const showRunner = (sessionId: string) => render(
  <ToastProvider><ConfirmDialogProvider><Runner sessionId={sessionId} /></ConfirmDialogProvider></ToastProvider>,
);

/** The tracker's button in the desktop column. */
export const combatTrackerButton = () => screen.getAllByRole('button', { name: /combat tracker/i })[0];
