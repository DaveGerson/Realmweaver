/**
 * The sheet's Features tab: attacks and actions, resources, then every feature and trait grouped
 * as the manifest grouped them (class, species, background, feats, other). Text is shown as
 * printed; a line's SRD link, book, source and edited mark sit after its name.
 *
 * Editable (plan S9b): each attack, resource and feature can be added, edited and removed. An
 * edit opens the line's dialog (`ListDialog`) and lands on the sheet's draft build through
 * `onEdit`; a removal asks first.
 */
import React, { useState } from 'react';
import type { MechanicalBuild, TextLine } from '../../../types/MechanicalBuild';
import { removeLine, type LineList } from '../../../utils/build5e/editLists';
import { RECHARGE_LABEL } from '../../../utils/build5e/labels';
import { EmptyNote, LineBadges, PANEL_TITLE, Panel } from './sheetParts';
import { AddLineButton, LineActions } from './LineActions';
import { ActionsCell, Cell, LineRow, LineTable, NameCell } from './lineTable';
import { ListDialog, type OpenLine } from './ListDialog';
import type { EditBuild } from './useBuildDraft';

/** The columns of the attacks table and of the resources table: each header and the label of the cell under it. */
const ATTACK_COLUMNS = { name: 'Name', toHit: 'To hit', damage: 'Damage', notes: 'Notes' } as const;
const RESOURCE_COLUMNS = { name: 'Name', max: 'Maximum', recharge: 'Recharges on', note: 'Note' } as const;

const GROUPS: { group: TextLine['group']; title: string }[] = [
  { group: 'class', title: 'Class features' },
  { group: 'species', title: 'Species traits' },
  { group: 'background', title: 'Background features' },
  { group: 'feat', title: 'Feats' },
  { group: 'other', title: 'Other features' },
];

export const FeaturesTab: React.FC<{ build: MechanicalBuild; onEdit: EditBuild }> = ({ build, onEdit }) => {
  const [open, setOpen] = useState<OpenLine | null>(null);
  const openFor = (list: LineList, id: string) => () => setOpen({ list, id });
  const removeFrom = (list: LineList, id: string) => () => onEdit((b) => removeLine(b, list, id));
  const groups = GROUPS.map(({ group, title }) => ({
    title,
    features: build.features.filter((feature) => feature.group === group),
  })).filter(({ features }) => features.length > 0);

  return (
    <div className="space-y-6">
      <Panel title="Attacks and actions" actions={<AddLineButton label="Add attack" noun="attack" onClick={() => setOpen({ list: 'attacks' })} />}>
        {build.attacks.length === 0 ? (
          <EmptyNote>No attacks listed.</EmptyNote>
        ) : (
          <LineTable columns={ATTACK_COLUMNS} minWidth="md:min-w-[32rem]">
            {build.attacks.map((attack) => (
              <LineRow key={attack.id}>
                <NameCell><span className="font-serif font-semibold text-slate-100">{attack.name}</span> <LineBadges line={attack} /></NameCell>
                <Cell label={ATTACK_COLUMNS.toHit} mono>{attack.toHit}</Cell>
                <Cell label={ATTACK_COLUMNS.damage}>{attack.damage}</Cell>
                <Cell label={ATTACK_COLUMNS.notes} wide>{attack.notes}</Cell>
                <ActionsCell>
                  <LineActions noun="attack" name={attack.name} onEdit={openFor('attacks', attack.id)} onRemove={removeFrom('attacks', attack.id)} />
                </ActionsCell>
              </LineRow>
            ))}
          </LineTable>
        )}
      </Panel>

      <Panel title="Resources" actions={<AddLineButton label="Add resource" noun="resource" onClick={() => setOpen({ list: 'resources' })} />}>
        {build.resources.length === 0 ? (
          <EmptyNote>No resources listed.</EmptyNote>
        ) : (
          <LineTable columns={RESOURCE_COLUMNS} minWidth="md:min-w-[32rem]">
            {build.resources.map((resource) => (
              <LineRow key={resource.id}>
                <NameCell><span className="font-serif font-semibold text-slate-100">{resource.name}</span> <LineBadges line={resource} /></NameCell>
                <Cell label={RESOURCE_COLUMNS.max} mono>{resource.max}</Cell>
                <Cell label={RESOURCE_COLUMNS.recharge}>{RECHARGE_LABEL[resource.recharge]}</Cell>
                <Cell label={RESOURCE_COLUMNS.note} wide>{resource.note}</Cell>
                <ActionsCell>
                  <LineActions noun="resource" name={resource.name} onEdit={openFor('resources', resource.id)} onRemove={removeFrom('resources', resource.id)} />
                </ActionsCell>
              </LineRow>
            ))}
          </LineTable>
        )}
      </Panel>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={PANEL_TITLE}>Features and traits</h3>
        <AddLineButton label="Add feature" noun="feature" onClick={() => setOpen({ list: 'features' })} />
      </div>
      {groups.length === 0 ? (
        <EmptyNote>No features listed.</EmptyNote>
      ) : (
        groups.map(({ title, features }) => (
          <Panel key={title} title={title}>
            <ul className="space-y-4">
              {features.map((feature) => (
                <li key={feature.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-serif text-base font-semibold text-slate-100">{feature.name}</span>{' '}
                      <LineBadges line={feature} />
                    </div>
                    <LineActions noun="feature" name={feature.name} onEdit={openFor('features', feature.id)} onRemove={removeFrom('features', feature.id)} />
                  </div>
                  {feature.text ? (
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{feature.text}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </Panel>
        ))
      )}

      {open ? <ListDialog open={open} build={build} onEdit={onEdit} onClose={() => setOpen(null)} /> : null}
    </div>
  );
};
