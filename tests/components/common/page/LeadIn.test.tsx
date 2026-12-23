// @vitest-environment jsdom
/**
 * The paragraph with an italic lead-in (components/common/page/LeadIn.tsx): a fact's label
 * written as the first words of its sentence. One paragraph, read straight through.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { LeadIn } from '@/components/common/page';

afterEach(cleanup);

describe('LeadIn', () => {
  it('is one paragraph that reads as a sentence, lead-in first', () => {
    render(<LeadIn lead="How she sounds.">Low and even; never raises her voice.</LeadIn>);
    const paragraph = screen.getByRole('paragraph');
    expect(paragraph.textContent).toBe('How she sounds. Low and even; never raises her voice.');
    expect(screen.getAllByRole('paragraph')).toHaveLength(1);
  });

  it('sets the lead-in in the rubric italic, or the soft one for an aside', () => {
    render(
      <>
        <LeadIn lead="What she wants.">Keep the trade alive.</LeadIn>
        <LeadIn lead="Left hanging." tone="soft" size="md">
          Who paid the thug?
        </LeadIn>
      </>
    );
    const rubric = screen.getByText('What she wants.');
    const soft = screen.getByText('Left hanging.');
    expect(rubric.className).toBe('rw-lead-in rw-accent');
    expect(soft.className).toBe('rw-lead-in text-rw-soft');
  });

  it('sets a record\'s paragraph larger than a passage', () => {
    render(
      <>
        <LeadIn lead="In a fight.">Veteran.</LeadIn>
        <LeadIn lead="Next:" size="md">
          Session 2.
        </LeadIn>
      </>
    );
    const [record, passage] = screen.getAllByRole('paragraph');
    expect(record.className).toContain('rw-body-lg');
    expect(passage.className).toBe('rw-body');
  });
});
