/**
 * The illustrated page's shared parts. Every screen that has
 * moved to the page is built from these and the `rw-*` type styles in index.css. A part
 * reads the page's six `--rw-*` colours and nothing else: none names a mood.
 */
export { Page } from './Page';
export type { PageLight, PageProps } from './Page';
export { RunningHead } from './RunningHead';
export { Plate } from './Plate';
export type { PlateDrawing } from './plateDrawings';
export { Initial } from './Initial';
export { Dots } from './Dots';
export { LeaderList, LeaderRow } from './LeaderRow';
export { MarginNote } from './MarginNote';
export { LeadIn } from './LeadIn';
export { BreakLine } from './BreakLine';
export { QuietLine } from './QuietLine';
export { Numeral } from './Numeral';
export { Die } from './Die';
export { Spoiler } from './Spoiler';
export { EditableLine } from './EditableLine';
export { RuledField, ruledInputClasses } from './RuledField';
export { ContentsList } from './ContentsList';
export type { ContentsEntry } from './ContentsList';
export { FilledButton } from './FilledButton';
export { TextButton } from './TextButton';
