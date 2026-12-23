import React, { useEffect, useId, useRef, useState } from 'react';
import type { Adventure } from '../../types/index';
import { Button } from '../common/Button';
import { Icons } from '../common/Icons';
import { campaignService } from '../../services/campaignService';

type Direction = 'up' | 'down';

const other = (direction: Direction): Direction => (direction === 'up' ? 'down' : 'up');

/** What a row needs to move its scene: whether it can, the press and each button's id. */
export interface SceneOrder {
  /** What the last move did, for a screen reader. */
  said: string;
  move: (index: number, direction: Direction) => void;
  buttonId: (sceneId: string, direction: Direction) => string;
}

/** One scene past its neighbour in the running order. The focus stays with the scene that moved. */
export function useSceneOrder(adventure: Adventure, documentId: string): SceneOrder {
  const id = useId();
  const [said, setSaid] = useState('');
  const pressed = useRef<{ sceneId: string; direction: Direction } | null>(null);
  const { scenes } = adventure;
  const buttonId = (sceneId: string, direction: Direction) => `${id}-${sceneId}-${direction}`;

  // Moving a row in the page takes the focus off its button, and the first and last rows have only one way to go.
  useEffect(() => {
    if (!pressed.current) return;
    const { sceneId, direction } = pressed.current;
    pressed.current = null;
    const buttons = [direction, other(direction)].map(way => document.getElementById(`${id}-${sceneId}-${way}`));
    buttons.find(button => button && !(button as HTMLButtonElement).disabled)?.focus();
  }, [scenes, id]);

  const move = (index: number, direction: Direction) => {
    const place = direction === 'up' ? index - 1 : index + 1;
    const [scene, neighbour] = [scenes[index], scenes[place]];
    if (!scene || !neighbour) return;
    pressed.current = { sceneId: scene.id, direction };
    campaignService.inDocument(documentId, () => campaignService.reorderScene(adventure.id, scene.id, neighbour.id));
    setSaid(`${scene.title || 'Untitled scene'} is now scene ${place + 1} of ${scenes.length}.`);
  };

  return { said, move, buttonId };
}

interface SceneOrderButtonsProps {
  order: SceneOrder;
  sceneId: string;
  title: string;
  index: number;
  count: number;
}

/** Move a scene up or down, at the end of its row. */
export function SceneOrderButtons({ order, sceneId, title, index, count }: SceneOrderButtonsProps) {
  const ways = [
    { direction: 'up' as const, Icon: Icons.ChevronUp, atEnd: index === 0 },
    { direction: 'down' as const, Icon: Icons.ChevronDown, atEnd: index === count - 1 },
  ];
  return (
    <div className="flex flex-shrink-0 items-center">
      {ways.map(({ direction, Icon, atEnd }) => (
        <Button
          key={direction}
          id={order.buttonId(sceneId, direction)}
          variant="icon"
          className="h-10 w-10"
          aria-label={`Move ${title} ${direction}`}
          title={`Move ${direction}`}
          disabled={atEnd}
          onClick={() => order.move(index, direction)}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </Button>
      ))}
    </div>
  );
}
