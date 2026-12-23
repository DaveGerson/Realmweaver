import React from 'react';

/** The still tavern behind the desktop title: a painting under ink, so the words and the door stay readable. */
export function TitleBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden opacity-45 [mask-image:linear-gradient(180deg,black_80%,transparent)]"
    >
      <img alt="" src="/art/tavern.webp" className="absolute inset-0 h-full w-full object-cover object-[60%_65%]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_125%_95%_at_50%_62%,transparent_36%,var(--color-slate-950)_100%)] opacity-80" />
      <div className="absolute inset-0 bg-linear-to-b from-slate-950/70 via-transparent to-slate-950/80" />
    </div>
  );
}
