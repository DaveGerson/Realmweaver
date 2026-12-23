/**
 * The dialog the sheet's list tabs add and edit a line in (plan S9b): a form of the fields a list
 * defines (`lineForms`), with Save (or Add) and Cancel. It keeps what is typed apart from the
 * build until Save, so a half-written spell never reaches the draft; Save is off while the name is
 * blank or a number is outside its range, and the field says so in words. Escape and the close
 * button cancel; `DialogShell` keeps focus inside, and returns it to the button that opened it.
 */
import React, { useId, useState } from 'react';
import { DialogShell } from '../../common/DialogShell';
import { DialogBody, DialogFooter, DialogHeader, DialogPanel } from '../../common/DialogFrame';
import { Button } from '../../common/Button';
import { fieldLabelClasses } from '../../common/fieldStyles';
import { inputBaseClasses, textareaBaseClasses } from '../../common/Textarea';
import { parseScore } from '../../../utils/build5e/editSheet';
import type { FieldDef, FormValues } from './lineForms';

type Raw = Record<string, string | boolean>;

export interface LineDialogProps {
  /** "Add spell", "Edit Fire Bolt": the dialog's name. */
  title: string;
  /** "Add" or "Save". */
  submitLabel: string;
  fields: readonly FieldDef[];
  initial: FormValues;
  onSubmit: (values: FormValues) => void;
  onClose: () => void;
}

const startRaw = (fields: readonly FieldDef[], initial: FormValues): Raw => {
  const raw: Raw = {};
  for (const field of fields) {
    const value = initial[field.key];
    raw[field.key] = field.kind === 'check' ? value === true : value === undefined ? '' : String(value);
  }
  return raw;
};

/** What is wrong with a field as typed, in words, or null. */
function problemOf(field: FieldDef, value: string | boolean): string | null {
  if (field.kind === 'number') {
    return parseScore(String(value), field.min, field.max) === null ? `Use ${field.min} to ${field.max}` : null;
  }
  if (field.kind === 'text' && field.required && String(value).trim() === '') return 'Give it a name.';
  return null;
}

export const LineDialog: React.FC<LineDialogProps> = ({ title, submitLabel, fields, initial, onSubmit, onClose }) => {
  const uid = useId();
  const [raw, setRaw] = useState<Raw>(() => startRaw(fields, initial));
  // A field shows what is wrong with it once the owner has been in it; a number always does.
  const [visited, setVisited] = useState<ReadonlySet<string>>(new Set());
  const visit = (key: string) => setVisited((was) => (was.has(key) ? was : new Set(was).add(key)));
  const set = (key: string, value: string | boolean) => {
    visit(key);
    setRaw((was) => ({ ...was, [key]: value }));
  };

  const problems = new Map<string, string>();
  for (const field of fields) {
    const problem = problemOf(field, raw[field.key]);
    if (problem) problems.set(field.key, problem);
  }
  const shown = (field: FieldDef): string | undefined =>
    field.kind === 'number' || visited.has(field.key) ? problems.get(field.key) : undefined;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (problems.size > 0) return;
    const values: FormValues = {};
    for (const field of fields) {
      const value = raw[field.key];
      if (field.kind === 'check') values[field.key] = value === true;
      else if (field.kind === 'number') values[field.key] = parseScore(String(value), field.min, field.max) as number;
      else if (field.kind === 'multiline') values[field.key] = String(value);
      else values[field.key] = String(value).trim();
    }
    onSubmit(values);
  };

  return (
    <DialogShell isOpen onClose={onClose} ariaLabel={title}>
      <DialogPanel size="lg">
        <DialogHeader title={title} onClose={onClose} closeLabel="Close" />
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit} noValidate>
          <DialogBody>
            <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
              {fields.map((field) => {
                const id = `${uid}-${field.key}`;
                const problem = shown(field);
                const hintId = `${id}-hint`;
                if (field.kind === 'check') {
                  return (
                    <label
                      key={field.key}
                      className="inline-flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border border-white/[0.07] bg-slate-950/40 px-3 py-2 text-sm text-slate-200 transition-colors hover:border-white/15"
                    >
                      <input
                        type="checkbox"
                        checked={raw[field.key] === true}
                        onChange={(event) => set(field.key, event.target.checked)}
                      />
                      <span>{field.label}</span>
                    </label>
                  );
                }
                const control = {
                  id,
                  'aria-invalid': problem ? true : undefined,
                  'aria-describedby': problem ? hintId : undefined,
                  onBlur: () => visit(field.key),
                } as const;
                return (
                  <div key={field.key} className={field.kind === 'multiline' ? 'sm:col-span-2' : undefined}>
                    <label htmlFor={id} className={fieldLabelClasses}>{field.label}</label>
                    {field.kind === 'multiline' ? (
                      <textarea
                        {...control}
                        rows={6}
                        value={String(raw[field.key])}
                        className={`${textareaBaseClasses} mt-1 w-full px-3 py-2 text-sm leading-relaxed`}
                        onChange={(event) => set(field.key, event.target.value)}
                      />
                    ) : field.kind === 'select' ? (
                      <select
                        {...control}
                        value={String(raw[field.key])}
                        className={`${inputBaseClasses} mt-1 w-full px-3 py-2 text-sm`}
                        onChange={(event) => set(field.key, event.target.value)}
                      >
                        {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    ) : (
                      <input
                        {...control}
                        type="text"
                        inputMode={field.kind === 'number' ? 'numeric' : undefined}
                        autoComplete="off"
                        value={String(raw[field.key])}
                        className={`${inputBaseClasses} mt-1 w-full px-3 py-2 text-sm ${field.kind === 'number' ? 'font-mono tabular-nums' : ''} ${problem ? 'border-red-400/70' : ''}`}
                        onChange={(event) => set(field.key, event.target.value)}
                      />
                    )}
                    {problem ? <span id={hintId} className="mt-1 block text-xs text-red-300">{problem}</span> : null}
                  </div>
                );
              })}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={problems.size > 0}>{submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogPanel>
    </DialogShell>
  );
};
