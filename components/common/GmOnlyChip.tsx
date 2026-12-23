import React from 'react';
import { Icons } from './Icons';

const LOOKS = {
  form: 'gap-1 border-white/10 bg-slate-900/70 px-1.5 text-[10px] font-normal tracking-normal normal-case text-slate-400',
  page: 'gap-1.5 border-rw-rule px-2 rw-label',
};

/** Says beside a heading that what stands under it is the GM's alone. `look="page"` is for the illustrated page. */
export const GmOnlyChip: React.FC<{ look?: keyof typeof LOOKS }> = ({ look = 'form' }) => (
  <span className={`inline-flex items-center rounded-full border py-0.5 ${LOOKS[look]}`}>
    <Icons.Lock className="h-2.5 w-2.5" aria-hidden="true" />
    GM only
  </span>
);
