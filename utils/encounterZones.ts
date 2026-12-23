/** The zones, tactics brief and prepared plan on a fight in the combat tracker. */

import type { Combatant, Encounter, EncounterPlan, Zone } from '@/types/index';
import { withoutZone } from './placeZones';

export const UNASSIGNED_ZONE_ID = '__unassigned__';

const PUBLIC_VISIBILITIES = new Set(['public', 'party', 'visible', 'encounter']);
const SECRET_AUDIENCES = new Set(['secret', 'gm_only', 'dm', 'hidden']);

function safeZones(encounter: Encounter | null | undefined): Zone[] {
  return Array.isArray(encounter?.zones) ? encounter.zones : [];
}

function safeCombatants(encounter: Encounter | null | undefined): Combatant[] {
  return Array.isArray(encounter?.combatants) ? encounter.combatants : [];
}

function hasHiddenFlag(raw: Record<string, unknown>): boolean {
  return (
    (raw.hidden !== undefined && raw.hidden !== false) ||
    (raw.secret !== undefined && raw.secret !== false)
  );
}

function hasSecretScope(raw: Record<string, unknown>): boolean {
  if (typeof raw.visibility === 'string') {
    if (!PUBLIC_VISIBILITIES.has(raw.visibility.trim().toLowerCase())) return true;
  }
  if (typeof raw.audience === 'string') {
    if (SECRET_AUDIENCES.has(raw.audience.trim().toLowerCase())) return true;
  }
  return false;
}

function hasHiddenCondition(combatant: Combatant): boolean {
  if (combatant.type === 'pc' || !Array.isArray(combatant.conditions)) return false;
  return combatant.conditions.some(
    (cond) => typeof cond?.name === 'string' && cond.name.trim().toLowerCase() === 'hidden',
  );
}

/** Fail-closed check: returns true when a combatant is hidden, secret, or GM-only. */
export function isHiddenCombatant(combatant: Combatant): boolean {
  if (!combatant || typeof combatant !== 'object') return true;
  const raw = combatant as unknown as Record<string, unknown>;
  return hasHiddenFlag(raw) || hasSecretScope(raw) || hasHiddenCondition(combatant);
}

/** Normalize a zone label into a valid `rw.positions/1` zone id (`[a-z0-9-]`, max 40 chars). */
export function slugifyZoneId(label: string, existingIds: ReadonlySet<string>): string {
  const base =
    (typeof label === 'string' ? label : '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 34) || 'zone';
  if (!existingIds.has(base)) return base;
  for (let i = 2; i < 100; i += 1) {
    const candidate = `${base}-${i}`.slice(0, 40);
    if (!existingIds.has(candidate)) return candidate;
  }
  return `${base.slice(0, 30)}-${Date.now().toString(36).slice(-6)}`;
}

/** Add a new spatial Zone to an Encounter without mutating the input. */
export function addZoneToEncounter(encounter: Encounter, label: string, seen = true): Encounter {
  const trimmed = (typeof label === 'string' ? label : '').trim();
  if (!trimmed) return encounter;
  const zones = safeZones(encounter);
  const existing = new Set(zones.map((z) => z.id));
  const nextZone: Zone = {
    id: slugifyZoneId(trimmed, existing),
    label: trimmed,
    tags: [],
    adjacent: [],
    seen: seen === true,
  };
  return { ...encounter, combatants: safeCombatants(encounter), zones: [...zones, nextZone] };
}

/** Remove a Zone from an Encounter, with every way to it, and clear `zoneId` on any combatant assigned to it. */
export function removeZoneFromEncounter(encounter: Encounter, zoneId: string): Encounter {
  const zones = withoutZone(safeZones(encounter), zoneId);
  const combatants = safeCombatants(encounter).map((c) =>
    c.zoneId === zoneId ? { ...c, zoneId: undefined } : c,
  );
  return { ...encounter, zones, combatants };
}

/** Assign a combatant to a Zone (or `undefined` to clear). */
export function assignCombatantZone(
  encounter: Encounter,
  combatantId: string,
  zoneId: string | undefined,
): Encounter {
  const zones = safeZones(encounter);
  const validZone = zoneId && zones.some((z) => z.id === zoneId) ? zoneId : undefined;
  return {
    ...encounter,
    combatants: safeCombatants(encounter).map((c) =>
      c.id === combatantId ? { ...c, zoneId: validZone } : c,
    ),
  };
}

/** Group combatants by zone id, preserving initiative order within each zone. */
export function groupCombatantsByZone(
  encounter: Encounter,
): Array<{ zone: Zone | null; combatants: Combatant[] }> {
  const zones = safeZones(encounter);
  const combatants = safeCombatants(encounter);
  const zoneIds = new Set(zones.map((z) => z.id));
  const groups: Array<{ zone: Zone | null; combatants: Combatant[] }> = zones.map((zone) => ({
    zone,
    combatants: combatants.filter((c) => c.zoneId === zone.id),
  }));
  const unassigned = combatants.filter((c) => !c.zoneId || !zoneIds.has(c.zoneId));
  if (unassigned.length > 0 || groups.length === 0) {
    groups.push({ zone: null, combatants: unassigned });
  }
  return groups;
}

/** Attach an `EncounterPlan` (`rw.encounter-plan/1`) and optional location zones onto an Encounter. */
export function attachEncounterPlan(
  encounter: Encounter,
  plan?: EncounterPlan | null,
  seedZones?: readonly Zone[],
): Encounter {
  const zones =
    Array.isArray(seedZones) && seedZones.length > 0
      ? seedZones.map((z) => ({
          ...z,
          tags: Array.isArray(z.tags) ? [...z.tags] : [],
          adjacent: Array.isArray(z.adjacent) ? [...z.adjacent] : [],
          seen: z.seen === true,
        }))
      : encounter.zones;
  if (!plan) {
    return {
      ...encounter,
      combatants: safeCombatants(encounter),
      ...(zones !== undefined ? { zones } : {}),
    };
  }
  const briefParts = [plan.title, plan.stakes, plan.scene].filter(
    (s): s is string => typeof s === 'string' && s.trim().length > 0,
  );
  const nextBrief = encounter.tacticsBrief?.trim()
    ? encounter.tacticsBrief
    : briefParts.join(' — ');
  return {
    ...encounter,
    combatants: safeCombatants(encounter),
    encounterPlan: plan,
    zones,
    ...(nextBrief ? { tacticsBrief: nextBrief } : {}),
  };
}
