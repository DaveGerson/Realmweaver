import React from 'react';
import type { Campaign, PlayerCharacter, SessionLog } from '@/types/index';
import { EntityLink } from '@/components/common/EntityLink';
import type { QuickCardEntityType } from '@/components/common/EntityQuickCard';
import { Icons } from '@/components/common/Icons';
import { isPlayableSession } from '@/utils/partyKnowledge';
import { learnedInLog, type SecretView } from '@/utils/secretAdapter';

type Navigate = (entityType: QuickCardEntityType, entityId: string) => void;

/** A name is only presentation: records and choices always use the campaign PC's id. */
export const characterName = (pc: PlayerCharacter | undefined): string => pc?.characterSocial?.characterName || 'Unnamed character';

/** The played sessions a lead was learned in, in the campaign's order: by the party, or by one character alone. */
function sessionsLearnedIn(campaign: Campaign, secretId: string, characterId?: string): SessionLog[] {
  return (campaign.sessionLogs ?? []).filter((log) => isPlayableSession(log) && learnedInLog(log, secretId, characterId));
}

/**
 * `readSecrets`' words, with the sessions they name as links. The words stay as they are: when the sessions found do
 * not spell the list that stands in them, nothing is guessed and no name is a link.
 */
const LinkedSessions: React.FC<{ words: string; sessions: SessionLog[]; onNavigate?: Navigate }> = ({ words, sessions, onNavigate }) => {
  const names = sessions.map(({ title }) => title.trim() || 'an untitled session');
  const list = names.join(', ');
  const at = words.indexOf(list);
  const before = words.slice(0, Math.max(at, 0));
  const after = words.slice(at + list.length);
  const isWholeList = list !== '' && before.endsWith('in ') && (after === '' || after.startsWith(';'));
  if (!onNavigate || !isWholeList) return <>{words}</>;
  return (
    <>
      {before}
      {sessions.map(({ id }, index) => (
        <React.Fragment key={id}>
          {index > 0 && ', '}
          <EntityLink entityType="session-log" entityId={id} label={names[index]} onNavigate={onNavigate} />
        </React.Fragment>
      ))}
      {after}
    </>
  );
};

/**
 * Where a lead was learned, on its card: "Learned in Session 3" or "Recorded outside a session", or who learned it
 * alone. The words are `readSecrets`', so a card says what every other reader says. Nothing for a lead nobody has learned.
 */
export const LearnedLine: React.FC<{ campaign: Campaign; view: SecretView; secretId: string; onNavigate?: Navigate }> = ({
  campaign, view, secretId, onNavigate,
}) => {
  const party = view.learned.includes(secretId) ? view.provenance[secretId].trim() : '';
  const alone = view.heldBy[secretId] ?? [];
  if (!party && alone.length === 0) return null;
  const Icon = party ? Icons.CheckCircle : Icons.PlayerCharacters;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-slate-400" data-learned-state>
      <Icon className="h-3.5 w-3.5 flex-shrink-0 text-amber-300" aria-hidden="true" />
      {party ? (
        <span>
          <LinkedSessions
            words={party.charAt(0).toUpperCase() + party.slice(1)}
            sessions={sessionsLearnedIn(campaign, secretId)}
            onNavigate={onNavigate}
          />
        </span>
      ) : (
        <span>
          {'Learned '}
          {alone.map(({ characterId, where }, index) => (
            <React.Fragment key={characterId}>
              {index > 0 && '; '}
              {`by ${characterName(campaign.playerCharacters?.find(({ id }) => id === characterId))} `}
              <LinkedSessions words={where} sessions={sessionsLearnedIn(campaign, secretId, characterId)} onNavigate={onNavigate} />
            </React.Fragment>
          ))}
        </span>
      )}
    </span>
  );
};
