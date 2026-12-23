/**
 * The sheet's Inventory tab: story items apart (a relic, a key, a plot object, marked by the
 * owner), then everything else the character carries, then coin. A sheet item is a line of the
 * build only; it is not a world record and carries no rules data in step 1.
 *
 * Editable (plan S9b): an item can be added, edited and removed, and each row has a story item
 * toggle that moves it between the two panels. An edit opens the item's dialog (`ListDialog`) and
 * lands on the sheet's draft build through `onEdit`; a removal asks first. Coin is five fields (review
 * batch B2), each a whole amount from 0 to 999,999 that lands on the draft the same way.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import type { InventoryLine, MechanicalBuild } from '../../../types/MechanicalBuild';
import { editLine, removeLine } from '../../../utils/build5e/editLists';
import { COIN_MAX, COINS, setCurrency, type Coin } from '../../../utils/build5e/editSheet';
import { Chip, EmptyNote, LABEL, LineBadges, Panel } from './sheetParts';
import { AddLineButton, LineActions } from './LineActions';
import { ActionsCell, Cell, LineRow, LineTable, NameCell } from './lineTable';
import { ListDialog, type OpenLine } from './ListDialog';
import { NumberField } from './sheetFields';
import type { EditBuild } from './useBuildDraft';

/** The columns of the item tables: each header and the label of the cell under it. */
const ITEM_COLUMNS = { name: 'Item', quantity: 'Qty', weight: 'Weight', status: 'Status' } as const;

const COIN_NAME: Record<Coin, string> = { cp: 'Copper', sp: 'Silver', ep: 'Electrum', gp: 'Gold', pp: 'Platinum' };

const ItemTable: React.FC<{
  items: InventoryLine[];
  toggleId: (id: string) => string;
  onToggleStory: (item: InventoryLine) => void;
  onEdit: (id: string) => void;
  onRemove: (id: string) => void;
}> = ({ items, toggleId, onToggleStory, onEdit, onRemove }) => (
  <LineTable columns={ITEM_COLUMNS} minWidth="md:min-w-[28rem]">
    {items.map((item) => (
      <LineRow key={item.id}>
        <NameCell><span className="font-serif font-semibold text-slate-100">{item.name}</span> <LineBadges line={item} /></NameCell>
        <Cell label={ITEM_COLUMNS.quantity} mono>{item.quantity}</Cell>
        <Cell label={ITEM_COLUMNS.weight}>{item.weight}</Cell>
        <Cell label={ITEM_COLUMNS.status} wide>
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {item.equipped ? <Chip tone="srd">equipped</Chip> : null}
            {item.attuned ? <Chip tone="edited">attuned</Chip> : null}
            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-400 max-md:min-h-10 max-md:gap-2 max-md:text-xs">
              <input
                id={toggleId(item.id)}
                type="checkbox"
                className="max-md:h-5 max-md:w-5"
                aria-label={`Story item: ${item.name}`}
                checked={item.storyItem}
                onChange={() => onToggleStory(item)}
              />
              <span aria-hidden="true">story item</span>
            </label>
          </span>
        </Cell>
        <ActionsCell>
          <LineActions noun="item" name={item.name} onEdit={() => onEdit(item.id)} onRemove={() => onRemove(item.id)} />
        </ActionsCell>
      </LineRow>
    ))}
  </LineTable>
);

export const InventoryTab: React.FC<{ build: MechanicalBuild; onEdit: EditBuild }> = ({ build, onEdit }) => {
  const uid = useId();
  const [open, setOpen] = useState<OpenLine | null>(null);
  const story = build.inventory.filter((item) => item.storyItem);
  const carried = build.inventory.filter((item) => !item.storyItem);

  // Toggling the mark moves the row to the other panel, which is a new element: put focus back on
  // the toggle it was pressed on, so a keyboard user does not lose their place.
  const toggleId = (id: string) => `${uid}-story-${id}`;
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (refocus.current === null) return;
    document.getElementById(toggleId(refocus.current))?.focus();
    refocus.current = null;
  });
  const table = (items: InventoryLine[]) => (
    <ItemTable
      items={items}
      toggleId={toggleId}
      onToggleStory={(item) => {
        refocus.current = item.id;
        // From the draft, not from the row on screen: a second quick toggle sees the first.
        onEdit((b) => editLine(b, 'inventory', item.id, { storyItem: !b.inventory.find((line) => line.id === item.id)?.storyItem }));
      }}
      onEdit={(id) => setOpen({ list: 'inventory', id })}
      onRemove={(id) => onEdit((b) => removeLine(b, 'inventory', id))}
    />
  );

  return (
    <div className="space-y-6">
      {story.length > 0 ? (
        <Panel title="Story items" description="Marked as a story item: a relic, a key, a plot object.">
          {table(story)}
        </Panel>
      ) : null}

      <Panel title="Carried" actions={<AddLineButton label="Add item" noun="item" onClick={() => setOpen({ list: 'inventory' })} />}>
        {carried.length === 0 ? <EmptyNote>Nothing carried.</EmptyNote> : table(carried)}
      </Panel>

      <Panel title="Coin">
        <dl className="grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
          {COINS.map((coin) => (
            <div key={coin} className="rounded-lg border border-white/[0.07] bg-slate-950/50 px-2 py-2">
              <dt><label htmlFor={`${uid}-coin-${coin}`} className={LABEL} title={COIN_NAME[coin]}>{coin.toUpperCase()}</label></dt>
              <dd className="mt-1">
                <NumberField
                  id={`${uid}-coin-${coin}`}
                  aria-label={`${COIN_NAME[coin]} (${coin.toUpperCase()})`}
                  value={build.currency[coin]}
                  min={0}
                  max={COIN_MAX}
                  className="w-full text-lg font-semibold"
                  onCommit={(amount) => onEdit((b) => setCurrency(b, coin, amount))}
                />
              </dd>
            </div>
          ))}
        </dl>
      </Panel>

      {open ? <ListDialog open={open} build={build} onEdit={onEdit} onClose={() => setOpen(null)} /> : null}
    </div>
  );
};
