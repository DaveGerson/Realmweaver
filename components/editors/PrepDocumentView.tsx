
import React, { useMemo, useState } from 'react';
import type { Adventure, Campaign, EncounterPlan, NPC, Scene, Zone } from '../../types/index';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { useToast } from '@/hooks/useToast';
import { placeZones } from '@/utils/placeZones';
import { plannedFoeLines, plannedZones } from '@/utils/plannedFight';
import { PrepDocumentPage } from './PrepDocumentPage';

interface PrepDocumentViewProps {
  adventure: Adventure;
  campaign: Campaign;
}

/** A sample line in quotation marks, unless the GM typed it with some. */
const spoken = (line: string): string => (/^\s*["“„«]|["”“»]\s*$/.test(line) ? line : `"${line}"`);

/** One fact of a fight; nothing for an empty box. */
const fact = (label: string, text: string | undefined): string[] => (text?.trim() ? [`**${label}:** ${text.trim()}`] : []);

/** A labelled list. The blank line after it keeps the next fact out of its last item in a notes app. */
const list = (label: string, items: string[]): string[] =>
  items.length > 0 ? [`**${label}:**`, ...items.map(item => `- ${item}`), ''] : [];

/** A place's named zones, each with the ones it leads to. */
function zoneLines(zones: Zone[]): string[] {
  const named = placeZones({ zones });
  const labels = new Map(named.map(({ id, label }) => [id, label]));
  return named.map(({ label, leadsTo }) => {
    const ways = leadsTo.map(({ to, back }) => `${labels.get(to)}${back ? '' : ' (no way back written)'}`);
    return ways.length > 0 ? `${label}: leads to ${ways.join(', ')}` : label;
  });
}

type Phase = NonNullable<EncounterPlan['phases']>[number];

const phaseLines = ({ title, trigger, changes, cue }: Phase): string[] => {
  const lines = [...fact('When', trigger), ...fact('What changes', changes), ...fact('Cue', cue)];
  const heading = title?.trim() ? [`**${title.trim()}**`] : [];
  return lines.length + heading.length > 0 ? [...heading, ...lines, ''] : [];
};

/** The fight prepared for a scene, for the GM who runs from paper. Its empty parts are left out. */
function fightMarkdown(scene: Scene, campaign: Campaign): string {
  const plan = scene.encounter;
  if (!plan) return '';
  const lines = [
    ...fact('At stake', plan.stakes),
    ...list('Who is in it', plannedFoeLines(plan, campaign.npcs)),
    ...(plan.phases ?? []).flatMap(phaseLines),
    ...list('Twists', (plan.twists ?? []).filter(twist => twist.trim())),
    ...list('Zones', zoneLines(plannedZones(scene, campaign.locations))),
  ].join('\n').trimEnd();
  const title = plan.title.trim() || scene.title;
  return lines ? `${callout('combat', title, lines)}\n` : `>[!combat] ${title}\n\n`;
}

const inOneLine = (text: string | undefined): string => text?.replace(/\n/g, ' ') || '';

/** A callout with the GM's words in it, as notes apps read one. */
const callout = (mark: string, title: string, words: string): string =>
  `>[!${mark}] ${title}\n> ${words.replace(/\n/g, '\n> ')}\n`;

function npcMarkdown({ name, description, traits, secrets, exampleQuote }: NPC): string {
  const inner = (secrets ? callout('secret', 'GM Only', secrets) : '')
    + (exampleQuote ? callout('quote', name, spoken(exampleQuote)) : '');
  const facts = `**Appearance:** ${inOneLine(description)}\n**Personality/Roleplay Notes:** ${inOneLine(traits)}\n`;
  return `${callout('npc', name, (facts + inner).slice(0, -1))}\n`;
}

const checkMarkdown = ({ skill, dc, description }: Scene['skillChecks'][number]): string =>
  skill && dc ? `${callout('skillcheck', `${skill.toUpperCase()} DC ${dc}`, description)}\n` : '';

function sceneMarkdown(scene: Scene, campaign: Campaign): string {
  const place = campaign.locations.find(l => l.id === scene.locationId);
  const present = campaign.npcs.filter(npc => scene.npcIds.includes(npc.id)).map(npc => npc.name);
  const words = (mark: string, title: string, text: string | undefined) => (text ? `${callout(mark, title, text)}\n` : '');
  return [
    `### [!scene] ${scene.title}${place ? ` - ${place.name}` : ''}\n\n`,
    words('quote', 'Read-Aloud Text', scene.readAloudText),
    words('note', 'Scene Overview', scene.gmNotes),
    ...(scene.skillChecks ?? []).map(checkMarkdown),
    present.length > 0 ? `**NPCs Present:** ${present.join(', ')}\n\n` : '',
    fightMarkdown(scene, campaign),
    words('reward', 'Treasure & Rewards', scene.rewards),
    '***\n\n',
  ].join('');
}

/** The document, as Copy gives it and as `PrepDocumentPage` draws it. */
function generateMarkdown(adventure: Adventure, campaign: Campaign): string {
  const { title, theme, level, hook, scenes } = adventure;
  const cast = new Set(scenes.flatMap(scene => scene.npcIds));
  const people = campaign.npcs.filter(npc => cast.has(npc.id));
  const background = `**Themes:** ${theme || 'Not specified'}\n**Target Level:** ${level || 'Not specified'}`;
  return [
    `# ${title}\n\n## Adventure Background\n\n`,
    `${callout('note', 'GM\'s Background', background)}\n`,
    hook ? `${callout('quote', 'Plot Hook', hook)}\n` : '',
    people.length > 0 ? '## Key NPCs\n\n' : '',
    ...people.map(npcMarkdown),
    scenes.length > 0 ? '## Scene-by-Scene Flow\n\n' : '',
    ...scenes.map(scene => sceneMarkdown(scene, campaign)),
  ].join('');
}

/** The whole adventure on one page, and Copy for a notes app. */
export const PrepDocumentView: React.FC<PrepDocumentViewProps> = ({ adventure, campaign }) => {
  const [hasCopied, setHasCopied] = useState(false);
  const { addToast } = useToast();

  const markdownContent = useMemo(() => generateMarkdown(adventure, campaign), [adventure, campaign]);

  const handleCopy = () => {
    // In a non-secure context (e.g. plain http), `navigator.clipboard` is
    // undefined entirely, so calling `.writeText` would throw synchronously
    // before any .then/.catch runs — guard first (finding #107).
    if (!navigator.clipboard?.writeText) {
      addToast('Could not copy to clipboard', 'error');
      return;
    }
    navigator.clipboard.writeText(markdownContent).then(() => {
      setHasCopied(true);
      setTimeout(() => setHasCopied(false), 2000);
    }).catch(err => {
      console.error('Failed to copy prep document to clipboard', err);
      addToast('Could not copy to clipboard', 'error');
    });
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm text-slate-400">
          The whole adventure on one page. Copy keeps the headings for your notes app.
        </p>
        <Button onClick={handleCopy} variant="secondary" size="sm" className="flex-shrink-0">
          {hasCopied ? <Icons.Check className="mr-2 h-4 w-4 text-emerald-300" /> : <Icons.Clipboard className="mr-2 h-4 w-4" />}
          {hasCopied ? 'Copied!' : 'Copy to Clipboard'}
        </Button>
      </div>
      <PrepDocumentPage markdown={markdownContent} />
    </div>
  );
};
