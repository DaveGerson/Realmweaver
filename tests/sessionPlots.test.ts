import { describe, expect, it } from 'vitest';
import type { Plot } from '@/types/index';
import { linkedPlotIds, sessionPlotIds } from '@/utils/sessionPlots';

const plots = [
  { id: 'tide', status: 'active' }, { id: 'crown', status: 'active' }, { id: 'ash', status: 'resolved' },
] as unknown as Plot[];

describe('the plots a session is about', () => {
  it('are the linked ones, else every active one', () => {
    expect(sessionPlotIds({ relatedPlotIds: ['crown', 'gone'] }, plots)).toEqual(['crown']);
    expect(sessionPlotIds({ relatedPlotIds: [] }, plots)).toEqual(['tide', 'crown']);
    expect(linkedPlotIds({}, plots)).toEqual([]);
    expect(sessionPlotIds({})).toEqual([]);
  });

  it('include one marked at the table, whatever its status is now', () => {
    const session = { relatedPlotIds: ['crown'], plotProgressions: { ash: 'advanced', tide: 'unchanged' } } as const;
    expect(sessionPlotIds({ ...session, relatedPlotIds: ['crown'] }, plots)).toEqual(['crown', 'ash']);
  });
});
