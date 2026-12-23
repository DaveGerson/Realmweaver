/**
 * The Sheet tab's "Classes, species and background" panel (plan S9b): each class with its subclass
 * and level, the species and the background, each with its SRD link, book and edited mark.
 *
 * Editable: a class, the species and the background can each be added, edited and removed. A
 * build has at most one species and one background, so "Add species" shows only while there is
 * none. An edit opens the line's dialog (`ListDialog`) and lands on the sheet's draft build
 * through `onEdit`; a removal asks first. Total level, proficiency bonus and every number built on
 * them follow at once.
 */
import React, { useState } from 'react';
import type { MechanicalBuild, NamedLine } from '../../../types/MechanicalBuild';
import { removeLine, removeSingle, type SingleList } from '../../../utils/build5e/editLists';
import { Button } from '../../common/Button';
import { Icons } from '../../common/Icons';
import { EmptyNote, LABEL, LineBadges, PHONE_TARGET, Panel } from './sheetParts';
import { AddLineButton, LineActions } from './LineActions';
import { ListDialog, type OpenLine } from './ListDialog';
import type { EditBuild } from './useBuildDraft';

export const ClassesPanel: React.FC<{ build: MechanicalBuild; onEdit: EditBuild }> = ({ build, onEdit }) => {
  const [open, setOpen] = useState<OpenLine | null>(null);

  const single = (which: SingleList, term: string, line: NamedLine | null) => (
    <div>
      <dt className={LABEL}>{term}</dt>
      {line ? (
        <dd className="flex items-start justify-between gap-2 text-slate-200">
          <span className="min-w-0">
            <span className="font-serif font-semibold">{line.name}</span> <LineBadges line={line} />
          </span>
          <LineActions noun={which} name={line.name} onEdit={() => setOpen({ list: which })} onRemove={() => onEdit((b) => removeSingle(b, which))} />
        </dd>
      ) : (
        <dd className="mt-0.5 flex items-center gap-3 text-slate-400">
          <span className="italic">None listed.</span>
          <Button variant="secondary" size="sm" className={PHONE_TARGET} data-add-line={which} onClick={() => setOpen({ list: which })}>
            <Icons.Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {`Add ${term.toLowerCase()}`}
          </Button>
        </dd>
      )}
    </div>
  );

  return (
    <Panel title="Classes, species and background" actions={<AddLineButton label="Add class" noun="class" onClick={() => setOpen({ list: 'classes' })} />}>
      <dl className="space-y-2.5 text-sm">
        {build.classes.length === 0 ? (
          <div>
            <dt className={LABEL}>Class</dt>
            <dd><EmptyNote>No class listed.</EmptyNote></dd>
          </div>
        ) : (
          build.classes.map((line) => (
            <div key={line.id}>
              <dt className={LABEL}>Class</dt>
              <dd className="flex items-start justify-between gap-2 text-slate-200">
                <span className="min-w-0">
                  <span className="font-serif font-semibold">{line.name}</span>
                  {line.subclass ? <> <span className="text-slate-400">&middot;</span> <span>{line.subclass}</span></> : null}
                  <span className="ml-2 font-mono text-slate-400">level {line.level}</span>{' '}
                  <LineBadges line={line} />
                </span>
                <LineActions noun="class" name={line.name} onEdit={() => setOpen({ list: 'classes', id: line.id })} onRemove={() => onEdit((b) => removeLine(b, 'classes', line.id))} />
              </dd>
            </div>
          ))
        )}
        {single('species', 'Species', build.species)}
        {single('background', 'Background', build.background)}
      </dl>
      {open ? <ListDialog open={open} build={build} onEdit={onEdit} onClose={() => setOpen(null)} /> : null}
    </Panel>
  );
};
