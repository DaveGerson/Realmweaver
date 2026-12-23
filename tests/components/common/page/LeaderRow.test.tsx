// @vitest-environment jsdom
/**
 * The dotted leader row (components/common/page/LeaderRow.tsx): a name, a dotted line and
 * its value, as in a table of contents. The rows are items of a real list; the dotted line
 * is decoration.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { Dots, LeaderList, LeaderRow } from '@/components/common/page';

afterEach(cleanup);

describe('LeaderList and LeaderRow', () => {
  it('is a named list with one item a row', () => {
    render(
      <LeaderList label="What Hadrek has left" columns={2}>
        <LeaderRow label="Second Wind">
          <Dots filled={2} total={3} label="2 of 3 left" />
        </LeaderRow>
        <LeaderRow label="Healing potion">
          <Dots filled={2} total={2} label="2 carried" />
        </LeaderRow>
      </LeaderList>
    );
    const list = screen.getByRole('list', { name: 'What Hadrek has left' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Second Wind')).toBeTruthy();
    expect(within(rows[0]).getByRole('img', { name: '2 of 3 left' })).toBeTruthy();
    expect(within(rows[1]).getByRole('img', { name: '2 carried' })).toBeTruthy();
  });

  it('hides the dotted leader from a screen reader', () => {
    render(
      <LeaderList>
        <LeaderRow label="Smugglers of the Reed Marsh">updated just now</LeaderRow>
      </LeaderList>
    );
    const row = screen.getByRole('listitem');
    const hidden = row.querySelectorAll('[aria-hidden="true"]');
    expect(hidden).toHaveLength(1);
    expect(hidden[0].className).toContain('border-dotted');
    expect(row.textContent).toBe('Smugglers of the Reed Marsh' + 'updated just now');
  });

  it('is a plain row where a list item holds more than the row, and passes attributes on', () => {
    render(
      <ul>
        <li>
          <LeaderRow as="div" label="The rope bridge" data-hazard="bridge" labelProps={{ className: 'truncate', 'data-name': '' }}>
            <Dots filled={1} total={4} label="1 of 4" />
          </LeaderRow>
          <p>It sways.</p>
        </li>
      </ul>
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    const row = screen.getByText('The rope bridge').parentElement as HTMLElement;
    expect(row.tagName).toBe('DIV');
    expect(row.getAttribute('data-hazard')).toBe('bridge');
    const name = screen.getByText('The rope bridge');
    expect(name.className).toBe('min-w-0 truncate');
    expect(name.hasAttribute('data-name')).toBe(true);
  });

  it('sets one column or two', () => {
    render(
      <>
        <LeaderList label="one">
          <LeaderRow label="a">1</LeaderRow>
        </LeaderList>
        <LeaderList label="two" columns={2}>
          <LeaderRow label="b">2</LeaderRow>
        </LeaderList>
      </>
    );
    expect(screen.getByRole('list', { name: 'one' }).className).toContain('grid-cols-1');
    expect(screen.getByRole('list', { name: 'two' }).className).toContain('grid-cols-2');
  });
});
