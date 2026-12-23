import React from 'react';
import { twMerge } from 'tailwind-merge';

interface LeadInProps {
  /** The italic words that open the paragraph and say what it is ("How she sounds."). */
  lead: React.ReactNode;
  /** `rubric` on a record's page; `soft` for an aside inside a passage ("Left hanging."). */
  tone?: 'rubric' | 'soft';
  /** `lg` (19px) for a record's paragraphs, `md` (17px) for passages. */
  size?: 'md' | 'lg';
  /** The paragraph. */
  children: React.ReactNode;
  className?: string;
}

const SIZES = { md: 'rw-body', lg: 'rw-body-lg' } as const;
const TONES = { rubric: 'rw-lead-in rw-accent', soft: 'rw-lead-in text-rw-soft' } as const;

/**
 * A paragraph with an italic lead-in: the label of a fact written as the first words of its
 * sentence, in place of a small heading or a form label above a box.
 */
export const LeadIn: React.FC<LeadInProps> = ({ lead, tone = 'rubric', size = 'lg', children, className }) => (
  <p className={twMerge(SIZES[size], className)}>
    <span className={TONES[tone]}>{lead}</span> {children}
  </p>
);
