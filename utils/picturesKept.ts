/**
 * How many pictures this page has kept since it opened. A picture is named by what it shows, so uploading one that was
 * missing gives the same link again: whatever found a link unreadable (`useRecordPicture`) tries it once more when this
 * number changes, wherever on the page it is. `PictureUpload` is the one that counts.
 */
let kept = 0;
const watchers = new Set<() => void>();

/** How many so far. */
export const picturesKept = (): number => kept;

/** Counts one more, and tells whoever is watching. */
export function pictureWasKept(): void {
  kept += 1;
  watchers.forEach((tell) => tell());
}

/** Tells `tell` each time the number changes, until the answer is called. */
export function watchPicturesKept(tell: () => void): () => void {
  watchers.add(tell);
  return () => { watchers.delete(tell); };
}
