
import React, { useMemo, useState } from 'react';
import type { Adventure, Campaign } from '../../types/index';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { useToast } from '@/hooks/useToast';

interface PrepDocumentViewProps {
  adventure: Adventure;
  campaign: Campaign;
}

const generateMarkdown = (adventure: Adventure, campaign: Campaign): string => {
    let md = `# ${adventure.title}\n\n`;

    // ## Adventure Background
    md += `## Adventure Background\n\n`;
    md += `>[!note] GM's Background\n`;
    md += `> **Themes:** ${adventure.theme || 'Not specified'}\n`;
    md += `> **Target Level:** ${adventure.level || 'Not specified'}\n\n`;
    
    if (adventure.hook) {
        md += `>[!quote] Plot Hook\n`;
        md += `> ${adventure.hook.replace(/\n/g, '\n> ')}\n\n`;
    }

    // ## Key NPCs
    const npcIdsInAdventure = new Set<string>();
    adventure.scenes.forEach(scene => scene.npcIds.forEach(id => npcIdsInAdventure.add(id)));
    const relevantNpcs = campaign.npcs.filter(npc => npcIdsInAdventure.has(npc.id));

    if (relevantNpcs.length > 0) {
        md += `## Key NPCs\n\n`;
        relevantNpcs.forEach(npc => {
            md += `>[!npc] ${npc.name}\n`;
            md += `> **Appearance:** ${npc.description?.replace(/\n/g, ' ') || ''}\n`;
            md += `> **Personality/Roleplay Notes:** ${npc.traits?.replace(/\n/g, ' ') || ''}\n`;
            if (npc.secrets) {
              md += `> >[!secret] GM Only\n`;
              md += `> > ${npc.secrets.replace(/\n/g, '\n> > ')}\n`;
            }
            if (npc.exampleQuote) {
              md += `> >[!quote] ${npc.name}\n`;
              md += `> > "${npc.exampleQuote.replace(/\n/g, '\n> > ')}"\n`;
            }
            md += `\n`;
        });
    }

    // ## Scene-by-Scene Flow
    if (adventure.scenes.length > 0) {
        md += `## Scene-by-Scene Flow\n\n`;
        adventure.scenes.forEach(scene => {
            const location = campaign.locations.find(l => l.id === scene.locationId);
            md += `### [!scene] ${scene.title}${location ? ` - ${location.name}` : ''}\n\n`;
            
            if (scene.readAloudText) {
                md += `>[!quote] Read-Aloud Text\n`;
                md += `> ${scene.readAloudText.replace(/\n/g, '\n> ')}\n\n`;
            }
            
            if (scene.gmNotes) {
                md += `>[!note] Scene Overview\n`;
                md += `> ${scene.gmNotes.replace(/\n/g, '\n> ')}\n\n`;
            }
            
            if (scene.skillChecks && scene.skillChecks.length > 0) {
                scene.skillChecks.forEach(sc => {
                    if (sc.skill && sc.dc) {
                        md += `>[!skillcheck] ${sc.skill.toUpperCase()} DC ${sc.dc}\n`;
                        md += `> ${sc.description.replace(/\n/g, '\n> ')}\n\n`;
                    }
                });
            }

            const sceneNpcs = campaign.npcs.filter(npc => scene.npcIds.includes(npc.id));
            if (sceneNpcs.length > 0) {
              md += `**NPCs Present:** ${sceneNpcs.map(n => n.name).join(', ')}\n\n`;
            }

            if (scene.rewards) {
                md += `>[!reward] Treasure & Rewards\n`;
                md += `> ${scene.rewards.replace(/\n/g, '\n> ')}\n\n`;
            }
            md += `***\n\n`;
        });
    }
    
    // ## Adventure Conclusion (Placeholder for now)
    md += `## Adventure Conclusion\n\n`;
    md += `>[!note] Resolution Paths\n`;
    md += `> (Details on how the adventure might conclude based on player actions.)\n\n`;

    return md;
};


/**
 * Typographic weight for one line of the document, by its Markdown shape. The
 * characters are left exactly as they are — what you read is what Copy puts
 * on the clipboard — only headings, callout titles and quotes are set apart.
 */
const lineClassFor = (line: string): string => {
    if (/^# /.test(line)) return 'font-display text-[1.6rem] font-semibold leading-snug text-slate-50';
    if (/^## /.test(line)) return 'text-lg font-semibold text-amber-200';
    if (/^### /.test(line)) return 'text-base font-semibold text-slate-50';
    if (/^(> ?)*>\s?\[!/.test(line)) return 'text-sm font-semibold text-amber-200/90';
    if (/^>/.test(line)) return 'text-slate-300';
    if (/^\*\*\*\s*$/.test(line)) return 'text-slate-500';
    return 'text-slate-200';
};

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

  const lines = useMemo(() => markdownContent.split('\n'), [markdownContent]);

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm text-slate-400">
          A full Markdown document for your adventure. Copy this into your favorite notes app.
        </p>
        <Button onClick={handleCopy} variant="secondary" size="sm" className="flex-shrink-0">
          {hasCopied ? <Icons.Check className="mr-2 h-4 w-4 text-emerald-300" /> : <Icons.Clipboard className="mr-2 h-4 w-4" />}
          {hasCopied ? 'Copied!' : 'Copy to Clipboard'}
        </Button>
      </div>
      {/* One recessed well, set as prose — not a code block inside a box inside a box. */}
      <pre className="surface-inset custom-scrollbar h-[60vh] w-full overflow-auto whitespace-pre-wrap break-words rounded-xl px-5 py-4 font-serif text-[15px] leading-relaxed">
        {lines.map((line, index) => (
          <span key={index} className={lineClassFor(line)}>
            {line}
            {index < lines.length - 1 ? '\n' : ''}
          </span>
        ))}
      </pre>
    </div>
  );
};
