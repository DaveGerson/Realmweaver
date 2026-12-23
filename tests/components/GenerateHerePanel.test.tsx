// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { GenerateHerePanel } from '../../components/common/GenerateHerePanel';

afterEach(() => {
  cleanup();
});

describe('GenerateHerePanel', () => {
  it('shows a visible Cancel button while generating when onCancel is provided', () => {
    const onCancel = vi.fn();
    render(
      <GenerateHerePanel
        buttonLabel="Generate scene for this plot"
        defaultPrompt="Advance the harbour plot."
        isGenerating
        onGenerate={vi.fn()}
        onCancel={onCancel}
      />,
    );

    const cancelButton = screen.getByRole('button', { name: /cancel generate scene for this plot/i });
    expect((cancelButton as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(cancelButton);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('does not render a cancel button during generation when onCancel is omitted', () => {
    render(
      <GenerateHerePanel
        buttonLabel="Generate NPC"
        defaultPrompt="A guard."
        isGenerating
        onGenerate={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /generating/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /cancel/i })).toBeNull();
  });

  it('submits the edited prompt and closes on Escape while stopping propagation', () => {
    const onGenerate = vi.fn();
    const parentKeyDown = vi.fn();
    render(
      <div onKeyDown={parentKeyDown}>
        <GenerateHerePanel
          buttonLabel="Generate next scene"
          defaultPrompt="Default prompt"
          isGenerating={false}
          onGenerate={onGenerate}
        />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Generate next scene' }));
    const textarea = screen.getByRole('textbox', { name: 'Generate next scene' });
    fireEvent.keyDown(textarea, { key: 'Escape' });
    expect(screen.queryByRole('textbox', { name: 'Generate next scene' })).toBeNull();
    expect(parentKeyDown).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Generate next scene' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Generate next scene' }), {
      target: { value: '  Storm at the lighthouse  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^generate$/i }));
    expect(onGenerate).toHaveBeenCalledWith('Storm at the lighthouse');
  });
});
