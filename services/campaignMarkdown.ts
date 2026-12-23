/**
 * A whole campaign as one Markdown file for the GM to read, print or open in a notes app. Every part
 * the export dialog names is here; what has nothing written is left out. The dialog also names what
 * stays in the JSON file.
 */
import type {
  Adventure, Article, Beat, Campaign, Faction, HistoryEntry, Item, ItemRecharge5e, Location, NPC, Note, PlayerCharacter,
  PicturePin, Plot, PointOfInterest, Scene, SessionLog, SessionLogEntry, SessionStatus,
} from '../types/index';
import { pcSummary } from '../utils/build5e/pcSummary';
import { readItemMechanics } from '../utils/mechanicsReaders';
import { PICTURE_KIND_WORDS } from '../utils/placePictures';
import { placeZones, type PlaceZone } from '../utils/placeZones';
import { normalizePlotClock } from '../utils/plotClock';
import { formatLogEntryTime } from '../utils/recapNotes';
import { readSecrets, type SecretItem, type SecretView } from '../utils/secretAdapter';
import { sessionDateWords } from '../utils/sessionDates';
import { parseStrongStartPrepNotes } from '../utils/strongStartFormat';

/** A record's name by its id, numbered when others share it, or '' for one the campaign no longer holds. */
type NameOf = (id: string | undefined) => string;

const listOf = <T>(value: readonly T[] | undefined | null): readonly T[] => (Array.isArray(value) ? value : []);

/** Trimmed words: a string as it is, a number in digits, anything else as nothing. */
const words = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';

/** A record's own name, title or character name. */
const recordTitle = (held: { name?: string; title?: string; characterSocial?: { characterName?: string } }): string =>
  words(held.name) || words(held.title) || words(held.characterSocial?.characterName);

/** What a record's heading calls it: the name its links use. */
const titled = (held: { id: string; name?: string; title?: string }, nameOf: NameOf): string => nameOf(held.id) || recordTitle(held) || 'Untitled';

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Joins what there is of `parts`. */
const joined = (parts: readonly unknown[], separator: string): string => parts.map(words).filter(Boolean).join(separator);

/** `- **Label:** text`, its later lines kept inside the bullet. */
const line = (label: string, value: unknown): string => {
  const text = words(value);
  return text ? `- **${label}:** ${text.replace(/\n/g, '\n  ')}` : '';
};

/** A labelled list, each row on its own line. */
const rows = (label: string, items: readonly string[]): string => {
  const kept = items.map(words).filter(Boolean);
  return kept.length ? [`- **${label}:**`, ...kept.map((item) => `  - ${item.replace(/\n/g, '\n    ')}`)].join('\n') : '';
};

const names = (label: string, ids: readonly (string | undefined)[] | undefined, nameOf: NameOf): string =>
  line(label, joined([...new Set(listOf(ids).map((id) => nameOf(id)))], ', '));

const block = (label: string, value: unknown): string => {
  const text = words(value);
  return text ? `**${label}:**\n${text}` : '';
};

const quote = (label: string, value: unknown): string => {
  const text = words(value);
  return text ? `**${label}:**\n> ${text.replace(/\n/g, '\n> ')}` : '';
};

/** One record: its heading, its bullets together, then anything longer. */
const record = (heading: string, bullets: readonly string[], blocks: readonly string[] = []): string =>
  [heading, joined(bullets, '\n'), ...blocks].filter(Boolean).join('\n\n');

/** A heading over its records, or nothing when there are none. */
const section = (heading: string, records: readonly string[]): string =>
  joined(records, '\n\n') ? [heading, ...records.filter(Boolean)].join('\n\n') : '';

const history = (entries: readonly HistoryEntry[] | undefined, nameOf: NameOf): string =>
  rows('History', listOf(entries).map((entry) => {
    const from = nameOf(entry.referenceId);
    return entry.summary ? `${entry.summary}${from ? ` (${from})` : ''}` : '';
  }));

const npcRecord = (npc: NPC, nameOf: NameOf): string => record(`### ${titled(npc, nameOf)}`, [
  names('Also called', npc.aliases, words),
  names('Tags', npc.tags, words),
  npc.lifeStatus && npc.lifeStatus !== 'alive' ? line('Life', capital(npc.lifeStatus)) : '',
  line('Faction', nameOf(npc.factionId)),
  line('Description', npc.description),
  line('Traits', npc.traits),
  npc.exampleQuote ? line('Quote', `*"${npc.exampleQuote.trim().replace(/^["“]|["”]$/g, '')}"*`) : '',
  line('Voice', npc.voiceNotes),
  line('Motivations', npc.motivations),
  line('Secrets (GM Only)', npc.secrets),
  line('Backstory', npc.backstory),
  line('Stats', npc.stats),
  rows('Relationships', listOf(npc.relationships).map((tie) => {
    const who = joined([nameOf(tie.targetId), tie.relationType && `(${tie.relationType})`], ' ');
    return joined([who, tie.description], ': ');
  })),
  rows('Knows about the party', listOf(npc.knowsPlayerHistory).map((known) => joined([nameOf(known.playerId), known.details], ': '))),
  history(npc.history, nameOf),
]);

const pointOfInterest = (point: PointOfInterest): string => {
  const seen = typeof point.passivePerceptionDC === 'number' ? ` (passive Perception ${point.passivePerceptionDC})` : '';
  const steps = [...listOf(point.investigationChecks), ...listOf(point.interactions)]
    .map((step) => joined([step.description, step.outcome], ' → '))
    .filter(Boolean);
  return [`**${point.name}**${seen}${point.description ? `: ${point.description}` : ''}`, ...steps.map((step) => `- ${step}`)].join('\n');
};

/** What a pin says to the GM, and to players where that is something else. A zone's pin has its zone's name. */
const pinLine = (pin: PicturePin, nameOf: NameOf): string => {
  const own = words(pin.label) || nameOf(pin.target?.id);
  const told = words(pin.playerLabel);
  return joined([own || told, own && told && told !== own && `(players read “${told}”)`], ' ');
};

/** A place's pictures in words: the file cannot hold the pictures themselves. */
const pictureLines = (location: Location, zones: readonly PlaceZone[], nameOf: NameOf): string[] => {
  const known: NameOf = (id) => zones.find((zone) => zone.id === id)?.label || nameOf(id);
  return listOf(location.pictures).map((picture) => {
    const pins = listOf(picture.pins).map((pin) => pinLine(pin, known)).filter(Boolean);
    const caption = words(picture.caption) || PICTURE_KIND_WORDS[picture.kind] || (pins.length ? 'A picture' : '');
    return [caption, ...pins.map((pin) => `- ${pin}`)].join('\n');
  });
};

/** The zones a fight here is fought across: each one's ground, and where it leads. */
const zoneLines = (zones: readonly PlaceZone[]): string[] => zones.map((zone) => {
  const ways = zone.leadsTo.map((way) =>
    `- leads to ${joined([zones.find(({ id }) => id === way.to)?.label, way.words || way.theirs], ': ')}`);
  const about = joined([zone.tags.join(', '), zone.ground], '; ');
  return [`**${zone.label}**${about ? `: ${about}` : ''}`, ...ways].join('\n');
});

const locationRecord = (location: Location, nameOf: NameOf, zones = placeZones(location)): string => record(`### ${titled(location, nameOf)}`, [
  names('Also called', location.aliases, words),
  names('Tags', location.tags, words),
  line('Part of', nameOf(location.parentLocationId)),
  line('Held by', nameOf(location.controllingFactionId)),
  line('Description', location.description),
  rows('Aspects', listOf(location.aspects)),
  line('Secrets', location.secrets),
  line('Regional effects', location.lair?.regionalEffects),
  rows('Points of interest', listOf(location.pointsOfInterest).map(pointOfInterest)),
  rows('Routes', listOf(location.connections).map((route) => joined([nameOf(route.targetLocationId), route.description], ': '))),
  rows('Loot', listOf(location.loot).map((loot) => loot.description)),
  rows('Zones in a fight', zoneLines(zones)),
  rows('Pictures', pictureLines(location, zones, nameOf)),
  history(location.history, nameOf),
]);

const factionRecord = (faction: Faction, nameOf: NameOf): string => record(`### ${titled(faction, nameOf)}`, [
  names('Also called', faction.aliases, words),
  names('Tags', faction.tags, words),
  line('Description', faction.description),
  line('Goals', faction.goals),
  line('Alignment', faction.alignment),
  line('Resources', faction.resources),
  line('Influence', faction.influence),
  line('Leader', nameOf(faction.leaderId)),
  names('Members', faction.memberIds, nameOf),
  line('Headquarters', nameOf(faction.headquartersLocationId)),
]);

const signed = (value: number | undefined, to = ''): string =>
  (value === undefined ? '' : `${value < 0 ? '' : '+'}${value}${to}`);

const RECHARGE_WORDS: Readonly<Record<ItemRecharge5e, string>> = {
  dawn: 'at dawn', dusk: 'at dusk', short_rest: 'after a short rest', long_rest: 'after a long rest', none: '',
};

/** The rules an item keeps in its mechanics fields. */
function itemRules(item: Item): string[] {
  const rules = readItemMechanics(item.mechanics);
  if (!rules) return [];
  const { attackBonus, damageBonus, acBonus, saveBonus } = rules;
  return [
    line('Rules', rules.summary),
    line('Bonuses', joined([signed(attackBonus, ' to hit'), signed(damageBonus, ' damage'), signed(acBonus, ' AC'), signed(saveBonus, ' saves')], ', ')),
    line('Damage', joined([rules.damageDice, rules.damageType], ' ')),
    line('Sets', Object.entries(rules.setsAbility ?? {}).map(([ability, score]) => `${ability.toUpperCase()} ${score}`).join(', ')),
    line('Charges', rules.chargesMax),
    line('Recharges', joined([rules.rechargeAmount, RECHARGE_WORDS[rules.recharge ?? 'none']], ' ')),
    line('Spells', joined(listOf(rules.grantedSpells), ', ')),
    line('Spell save DC', rules.spellDc),
    line('Spell attack', signed(rules.spellAttack)),
    line('Used as', rules.actionType?.replace('_', ' ')),
    rows('Abilities', listOf(rules.abilities).map((ability) => joined([ability.name, ability.text], ': '))),
  ];
}

const itemRecord = (item: Item, nameOf: NameOf): string => record(`### ${titled(item, nameOf)}${item.rarity ? ` (${item.rarity})` : ''}`, [
  names('Also called', item.aliases, words),
  names('Tags', item.tags, words),
  line('Type', item.itemType),
  line('Description', item.description),
  line('Properties', item.properties),
  ...itemRules(item),
  item.attunement ? line('Attunement', nameOf(item.attunementBy) || item.attunementBy || 'Required') : '',
  line('Hidden nature', item.hidden),
  line('Value', item.value),
  line('Weight', item.weight),
  line('Held by', nameOf(item.holderId)),
]);

/** The lorebook as its tree, then anything whose parent is gone. */
function lorebook(articles: readonly Article[], nameOf: NameOf): string[] {
  const printed = new Set<string>();
  const print = (article: Article, level: number): string => {
    if (printed.has(article.id)) return '';
    printed.add(article.id);
    const heading = `${'#'.repeat(Math.min(level, 6))} ${titled(article, nameOf)}${article.category ? ` (${article.category})` : ''}`;
    const children = articles.filter((child) => child.parentArticleId === article.id).map((child) => print(child, level + 1));
    return record(heading, [names('Also called', article.aliases, words)], [article.content, ...children]);
  };
  const top = articles.filter((article) => !article.parentArticleId);
  return [...top, ...articles].map((article) => print(article, 3));
}

/** Who has worked a lead out, in the words the Leads page uses. */
function learnedWords(lead: SecretItem, view: SecretView, nameOf: NameOf): string {
  const party = view.provenance[lead.id];
  const alone = listOf(view.heldBy[lead.id]).map((holder) => `learned by ${nameOf(holder.characterId)} ${holder.where}`);
  return capital(joined([party, ...alone], '; ')) || 'Not learned yet';
}

const leads = (campaign: Campaign, nameOf: NameOf): string[] => {
  const view = readSecrets(campaign);
  return view.items.map((lead) => record(`## ${titled(lead, nameOf)} (${lead.category})`, [
    `- ${learnedWords(lead, view, nameOf)}`,
    names('Linked to', lead.links, nameOf),
    line('Leads to', nameOf(lead.pointsTo)),
    line('Notes', lead.notes),
  ], [lead.content]));
};

const plotRecord = (plot: Plot, nameOf: NameOf): string => {
  const clock = normalizePlotClock(plot.clock);
  return record(`### ${titled(plot, nameOf)}`, [
    line('Status', capital(words(plot.status))),
    clock ? line('Clock', `${clock.filled} of ${clock.segments}`) : '',
    line('Description', plot.description),
    line('If ignored', plot.ifIgnored),
    names('Linked to', plot.relatedEntityIds, nameOf),
  ]);
};

const sceneRecord = (scene: Scene, nameOf: NameOf): string => {
  const place = nameOf(scene.locationId);
  const checks = listOf(scene.skillChecks).map((check) => `- **${check.skill} (DC ${check.dc}):** ${check.description}`);
  const cast = joined(listOf(scene.npcIds).map(nameOf), ', ');
  return record(`### Scene: ${titled(scene, nameOf)}${place ? ` (${place})` : ''}`, [names('Tags', scene.tags, words)], [
    scene.type ? `**Type:** ${scene.type}` : '',
    quote('Read-Aloud Text', scene.readAloudText),
    quote('GM Notes', scene.gmNotes),
    cast ? `**NPCs Present:** ${cast}` : '',
    checks.length ? `**Skill Checks:**\n${checks.join('\n')}` : '',
    scene.rewards ? `**Rewards:** ${scene.rewards}` : '',
  ]);
};

const adventureRecord = (adventure: Adventure, nameOf: NameOf): string => record(`## Adventure: ${titled(adventure, nameOf)}`, [
  line('Hook', adventure.hook),
  line('Theme', adventure.theme),
  line('Target Level', adventure.level),
], listOf(adventure.scenes).map((scene) => sceneRecord(scene, nameOf)));

/** When a session was, to sort by, or NaN for one with no readable date. A picked day has no time: it is that day here, not in Greenwich. */
const dayOf = (log: SessionLog): number =>
  new Date(words(log.sessionDate).replace(/^\d{4}-\d{2}-\d{2}$/, '$&T00:00')).getTime();

/** In date order; a session with no date keeps its place after them. */
const byDate = (a: SessionLog, b: SessionLog): number => {
  const [first, second] = [dayOf(a), dayOf(b)].map((day) => (Number.isNaN(day) ? Number.POSITIVE_INFINITY : day));
  return first === second ? 0 : first - second;
};

const SESSION_STATUS_WORDS: Readonly<Record<SessionStatus, string>> = {
  planned: 'Planned', active: 'Live now', completed: 'Played', 'outside-session': '',
};

const beatLine = (beat: Beat): string =>
  joined([`- [${beat.isCompleted ? 'x' : ' '}] ${beat.title}`, words(beat.notes).replace(/\n/g, '\n  ')], '\n  ');

const logLine = (entry: SessionLogEntry): string => {
  const marks = joined([...listOf(entry.tags), entry.type === 'discovery-withdrawn' ? 'taken back' : ''], ', ');
  const at = formatLogEntryTime(entry.timestamp, { hour: '2-digit', minute: '2-digit' });
  return `- ${at}: ${words(entry.content)}${marks ? ` (${marks})` : ''}`;
};

const sessionRecord = (log: SessionLog, nameOf: NameOf): string => {
  const day = sessionDateWords(log.sessionDate);
  const { strongStart, rest } = parseStrongStartPrepNotes(log.prepNotes);
  return record(`### ${titled(log, nameOf)}${day ? ` (${day})` : ''}`, [
    line('Status', SESSION_STATUS_WORDS[log.status]),
    names('Planned scenes', log.plannedSceneIds, nameOf),
    rows('Plots', Object.entries(log.plotProgressions ?? {}).map(([id, went]) => (nameOf(id) ? `${nameOf(id)}: ${went}` : ''))),
  ], [
    quote('Strong Start', strongStart),
    block('Prep Notes', rest),
    block('Beats', listOf(log.beats).map(beatLine).join('\n')),
    block('Running Notes', log.runningNotes),
    block('Running Log', listOf(log.structuredNotes).filter((entry) => words(entry?.content)).map(logLine).join('\n')),
    block('Recap', log.recap),
    block('Notable Events', log.notableEvents),
    block('Loose Ends', log.looseEnds),
    block('Loose Ends Let Go', listOf(log.looseEndsLetGo).map((promise) => `- ${promise}`).join('\n')),
    block('Recap for the Players', log.playerRecap),
  ]);
};

/** "Ranger 3", from the character's 5.5e build when it has one. */
function classLine(pc: PlayerCharacter): string {
  const classes = pc.characterStatistics?.classes;
  return pcSummary(pc)?.classLine ?? joined([classes?.charClass, classes?.level], ' ');
}

const characterRecord = (pc: PlayerCharacter, nameOf: NameOf): string => {
  // The story page's words are the newer ones; the sheet's fill in what it leaves blank.
  const told = (field: 'background' | 'personality' | 'appearance' | 'ideals' | 'bonds' | 'flaws' | 'backstory') =>
    words(pc.storyProfile?.[field]) || pc.characterSocial?.[field];
  return record(`## ${nameOf(pc.id)}`, [
    line('Player', pc.playerName),
    line('Class and level', classLine(pc)),
    line('Species', pc.characterSocial?.species),
    line('Background', told('background')),
    line('Personality', told('personality')),
    line('Appearance', told('appearance')),
    line('Ideals', told('ideals')),
    line('Bonds', told('bonds')),
    line('Flaws', told('flaws')),
    line('Backstory', told('backstory')),
    line('Allies', pc.storyProfile?.allies),
    line('Notes', pc.storyProfile?.notes),
    rows('Wants more of', listOf(pc.playerFlags)),
  ]);
};

const noteRecord = (note: Note, nameOf: NameOf): string =>
  record(`## ${titled(note, nameOf)}`, [line('Tags', joined(listOf(note.tags), ', '))], [note.content]);

/** Every kind of record a link can name. */
const COLLECTIONS = ['npcs', 'locations', 'factions', 'items', 'articles', 'adventures', 'sessionLogs', 'playerCharacters', 'plots', 'notes', 'secrets'] as const;

function nameLookup(campaign: Campaign): NameOf {
  const byId = new Map<string, string>();
  const sharing = new Map<string, Set<string>>();
  const add = (held: { id: string; name?: string; title?: string }) => {
    const name = recordTitle(held);
    byId.set(held.id, name);
    if (name) sharing.set(name, (sharing.get(name) ?? new Set()).add(held.id));
  };
  for (const collection of COLLECTIONS) listOf<{ id: string }>(campaign[collection]).forEach(add);
  listOf(campaign.adventures).forEach((adventure) => listOf(adventure.scenes).forEach(add));
  for (const [name, ids] of sharing) if (ids.size > 1) [...ids].forEach((id, index) => byId.set(id, `${name} (${index + 1})`));
  return (id) => (id ? byId.get(id) ?? '' : '');
}

/** The official setting the campaign is in, if any, then the GM's own words for it. */
const settingWords = ({ settingType, officialSetting, setting }: Campaign): string =>
  joined([settingType === 'official' ? line('Official setting', officialSetting) : '', setting], '\n\n');

/** The campaign as Markdown. Pure; the campaign is never changed. */
export function campaignMarkdown(campaign: Campaign): string {
  const nameOf = nameLookup(campaign);
  const parts = [
    section('# World Entities', [
      section('## NPCs', listOf(campaign.npcs).map((npc) => npcRecord(npc, nameOf))),
      section('## Locations', listOf(campaign.locations).map((location) => locationRecord(location, nameOf))),
      section('## Factions', listOf(campaign.factions).map((faction) => factionRecord(faction, nameOf))),
      section('## Items', listOf(campaign.items).map((item) => itemRecord(item, nameOf))),
      section('## Lorebook', lorebook(listOf(campaign.articles), nameOf)),
    ]),
    section('# Leads', leads(campaign, nameOf)),
    section('# Storylines', [
      section('## Plots', listOf(campaign.plots).map((plot) => plotRecord(plot, nameOf))),
      ...listOf(campaign.adventures).map((adventure) => adventureRecord(adventure, nameOf)),
      section('## Session Logs', [...listOf(campaign.sessionLogs)].sort(byDate).map((log) => sessionRecord(log, nameOf))),
    ]),
    section('# Player characters', listOf(campaign.playerCharacters).map((pc) => characterRecord(pc, nameOf))),
    section('# Notes', listOf(campaign.notes).map((note) => noteRecord(note, nameOf))),
  ];
  const start = [
    `# ${titled(campaign, nameOf)}`,
    '> GM only. This file holds secrets.',
    section('## Campaign Setting', [settingWords(campaign)]),
  ];
  return `${[start.filter(Boolean).join('\n\n'), ...parts.filter(Boolean)].join('\n\n---\n\n')}\n`;
}
