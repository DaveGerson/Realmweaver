import React from 'react';
import { useLayoutFocus } from '@/hooks/useLayoutFocus';
import { useUiStyle } from '@/utils/uiStyle';
import { Button } from '../common/Button';
import { FilledButton, Page, type PageLight } from '../common/page';
import { BookName } from './front/BookName';
import { MoreWaysToBuild } from './front/MoreWaysToBuild';
import { TitleBackdrop } from './front/TitleBackdrop';
import { TitleDoor, titleAction } from './front/TitleDoor';
import { TitleMark } from './front/TitleMark';
import { TitleReturnDoors, type TitleReturning } from './front/TitleReturnDoors';

export interface WelcomeScreenProps {
  /** Opens the campaign creator (template picker → form). */
  onStart: () => void;
  onImportCampaign?: (file: File) => void;
  /** Straight into a starter template. Without it, picking one opens the creator's own picker. */
  onStartFromTemplate?: (templateId: string) => void;
  /** Create a campaign, then land on Tonight's Table. */
  onStartLazy?: () => void;
  /** When true, a quiet line explains that AI content is simulated. */
  isMockMode?: boolean;
  /** The viewer's light or dark page choice. */
  light?: PageLight;
  /** Someone who has campaigns already: the title leads with the way back to them. */
  returning?: TitleReturning;
}

/** Both styles offer the same entry points and keyboard focus. */
function WelcomeMenu({
  onStart, onStartFromTemplate, onImportCampaign, onStartLazy, illustrated, returning,
}: WelcomeScreenProps & { illustrated: boolean }) {
  const buildRef = useLayoutFocus<HTMLButtonElement>();
  const label = returning ? 'Start a new campaign' : 'Build and run a campaign';
  return (
    <section data-title-menu="" aria-label="Choose how to begin" className="mx-auto max-w-xl">
      <TitleDoor illustrated={illustrated} brief={Boolean(returning)}>
        {returning && <TitleReturnDoors returning={returning} illustrated={illustrated} />}
        <MoreWaysToBuild
          illustrated={illustrated}
          onStart={onStart}
          onStartFromTemplate={onStartFromTemplate}
          onImportCampaign={onImportCampaign}
          onStartLazy={onStartLazy}
        >
          {illustrated ? (
            <FilledButton ref={buildRef} onClick={onStart} className={titleAction}>{label}</FilledButton>
          ) : (
            <Button ref={buildRef} variant={returning ? 'secondary' : 'primary'} size="lg" onClick={onStart} className={titleAction}>
              {label}
            </Button>
          )}
        </MoreWaysToBuild>
      </TitleDoor>
    </section>
  );
}

/** The app's title page. A returning person finds the way back to their campaign first. */
export const WelcomeScreen: React.FC<WelcomeScreenProps> = (props) => {
  const illustrated = useUiStyle() === 'illustrated';
  return (
    <Page active={illustrated} light={props.light ?? 'light'} mood="paper" className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <main className="@container relative min-h-0 flex-1 overflow-y-auto" aria-labelledby="welcome-heading">
        {!illustrated && <TitleBackdrop />}
        <div className="relative mx-auto w-full max-w-[72rem] px-4 pb-10 sm:px-8">
          <header className="flex flex-col items-center pb-4 pt-2 text-center sm:pb-8 sm:pt-[clamp(1.25rem,5vh,4rem)]">
            <h1 id="welcome-heading" className="max-w-full font-display text-[clamp(2.25rem,13cqw,6.5rem)] font-semibold leading-none tracking-tight">
              {illustrated ? <BookName /> : <>Realm<span className="text-gilded">Weaver</span></>}
            </h1>
            <TitleMark className="order-first mb-1 sm:mb-2" />
            <p className={`mt-1.5 font-sans text-[0.625rem] font-semibold uppercase tracking-[0.18em] sm:mt-3 sm:text-[0.6875rem] sm:tracking-[0.24em] ${illustrated ? 'text-rw-rubric' : 'text-amber-300'}`}>
              A tabletop story studio
            </p>
          </header>
          <WelcomeMenu {...props} illustrated={illustrated} />
          {props.isMockMode && (
            <p role="note" className="mx-auto mt-6 max-w-2xl text-center text-sm leading-relaxed">
              Mock mode is on, so AI features show sample content.
            </p>
          )}
        </div>
      </main>
    </Page>
  );
};
