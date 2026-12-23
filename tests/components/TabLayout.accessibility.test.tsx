// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TabLayout, type TabDefinition } from '../../components/common/TabLayout';

afterEach(cleanup);

const tabs: TabDefinition[] = [
  { id: 'identity', label: 'Identity' },
  { id: 'personality', label: 'Personality' },
  { id: 'connections', label: 'Connections' },
];

const StatefulTabs = ({ label = 'NPC editor sections' }: { label?: string }) => {
  const [activeTab, setActiveTab] = useState('identity');
  return (
    <TabLayout tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab} label={label}>
      <p>{activeTab} panel content</p>
    </TabLayout>
  );
};

describe('TabLayout keyboard and relationships', () => {
  it('gives every instance unique tab/panel ids and labels the active panel', () => {
    render(
      <>
        <StatefulTabs />
        <StatefulTabs label="Adventure editor sections" />
      </>,
    );

    const lists = screen.getAllByRole('tablist');
    expect(lists.map(list => list.getAttribute('aria-label'))).toEqual([
      'NPC editor sections',
      'Adventure editor sections',
    ]);
    const panels = screen.getAllByRole('tabpanel');
    const panelIds = panels.map(panel => panel.id);
    expect(new Set(panelIds).size).toBe(2);
    for (const panel of panels) {
      const labelledBy = panel.getAttribute('aria-labelledby');
      expect(labelledBy).toBeTruthy();
      expect(document.getElementById(labelledBy!)?.getAttribute('role')).toBe('tab');
      expect(document.getElementById(labelledBy!)?.getAttribute('aria-controls')).toBe(panel.id);
    }
    const identityTabs = screen.getAllByRole('tab', { name: 'Identity' });
    expect(identityTabs.map(tab => tab.id).every(Boolean)).toBe(true);
    expect(new Set(identityTabs.map(tab => tab.id)).size).toBe(2);

    const allTabs = Array.from(document.querySelectorAll<HTMLElement>('[role="tab"]'));
    const allPanels = Array.from(document.querySelectorAll<HTMLElement>('[role="tabpanel"]'));
    expect(allPanels).toHaveLength(6);
    expect(new Set(allPanels.map(panel => panel.id)).size).toBe(6);
    for (const tab of allTabs) {
      const panelId = tab.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      expect(panel).toBeTruthy();
      expect(panel?.getAttribute('aria-labelledby')).toBe(tab.id);
    }
  });

  it('uses one tab stop and supports Arrow, Home, and End with automatic selection', () => {
    const onTabChange = vi.fn();
    const { rerender } = render(
      <TabLayout tabs={tabs} activeTab="identity" onTabChange={onTabChange} label="NPC editor sections">
        <p>Identity fields</p>
      </TabLayout>,
    );

    const identity = screen.getByRole('tab', { name: 'Identity' });
    const personality = screen.getByRole('tab', { name: 'Personality' });
    const connections = screen.getByRole('tab', { name: 'Connections' });
    expect(identity.getAttribute('tabindex')).toBe('0');
    expect(personality.getAttribute('tabindex')).toBe('-1');
    expect(connections.getAttribute('tabindex')).toBe('-1');

    identity.focus();
    fireEvent.keyDown(identity, { key: 'ArrowRight' });
    expect(onTabChange).toHaveBeenLastCalledWith('personality');
    expect(document.activeElement).toBe(personality);

    rerender(
      <TabLayout tabs={tabs} activeTab="personality" onTabChange={onTabChange} label="NPC editor sections">
        <p>Personality fields</p>
      </TabLayout>,
    );
    const selectedPersonality = screen.getByRole('tab', { name: 'Personality' });
    fireEvent.keyDown(selectedPersonality, { key: 'End' });
    expect(onTabChange).toHaveBeenLastCalledWith('connections');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Connections' }));

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Connections' }), { key: 'Home' });
    expect(onTabChange).toHaveBeenLastCalledWith('identity');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Identity' }));
  });

  it('holds the open tab while disabled, and keeps its focus', () => {
    const onTabChange = vi.fn();
    render(
      <TabLayout tabs={tabs} activeTab="identity" onTabChange={onTabChange} disabled>
        <p>Identity fields</p>
      </TabLayout>,
    );
    const identity = screen.getByRole('tab', { name: 'Identity' });
    identity.focus();
    fireEvent.keyDown(identity, { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('tab', { name: 'Personality' }));
    expect(onTabChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(identity);
    expect(screen.getAllByRole('tab').map(tab => tab.getAttribute('aria-disabled'))).toEqual(['true', 'true', 'true']);
  });
});
