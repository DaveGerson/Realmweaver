import React, { useState } from 'react';
import { Button } from '@/components/common/Button';
import { textareaBaseClasses } from '@/components/common/Textarea';
import {
  exportNativeCharacter, nativeSheetErrors, nativeSystemName, type NativeSheet, type NativeTraits,
} from '@/utils/nativeSheet';
import { FIELDS } from '@/utils/nativeSheet/fields';
import { ListField } from '../characterSheet/sheetFields';
import { Panel } from '../characterSheet/sheetParts';
import { RollPanel } from './RollPanel';
import { TrackPanel } from './TrackPanel';

/** The editor updates a caller-owned draft. Saving to a campaign stays with the caller. */
export interface SheetDraft {
  sheet: NativeSheet;
  onChange: (sheet: NativeSheet) => void;
  readOnly?: boolean;
}

interface Props extends SheetDraft {
  sheetOnly?: boolean;
  name?: string;
  playerName?: string;
  background?: string;
  story?: string;
  traits?: NativeTraits;
}

function download({ sheet, name = '', playerName, background, story, traits }: Props) {
  const text = exportNativeCharacter({ sheet, name, playerName, background, story, traits });
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.download = (name.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 64) || 'character') + '-' + sheet.system + '.json';
  link.href = url;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

const textArea = textareaBaseClasses + ' block mt-1 w-full px-3 py-2 text-sm leading-relaxed';

function CharacterDetails({ sheet, onChange, readOnly }: SheetDraft) {
  const fields = FIELDS[sheet.system];
  const updateDetail = (key: string, value: string) =>
    onChange({ ...sheet, details: { ...sheet.details, [key]: value } });
  return (
    <Panel title="Character details">
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.entries(fields.details).filter(([key]) => key !== 'age').map(([key, label]) => (
          <label className="block text-sm text-slate-300" key={key}>
            {label}
            <textarea className={textArea} rows={2} disabled={readOnly} value={sheet.details[key] ?? ''}
              onChange={event => updateDetail(key, event.target.value)} />
          </label>
        ))}
      </div>
    </Panel>
  );
}

function EquipmentNotes({ sheet, onChange, readOnly }: SheetDraft) {
  const fields = FIELDS[sheet.system];
  return (
    <Panel title="Abilities and gear" description="Write each ability or item on its own line.">
      <div className="grid gap-4 text-sm text-slate-300 sm:grid-cols-2">
        {(['abilities', 'gear'] as const).map(key => (
          <label key={key}>{fields[key]}
            <ListField items={sheet[key]} className="mt-1 min-h-28 w-full" disabled={readOnly}
              onCommit={items => onChange({ ...sheet, [key]: items })} />
          </label>
        ))}
        <label className="sm:col-span-2">Sheet notes
          <textarea className={textArea} rows={4} disabled={readOnly} value={sheet.notes}
            onChange={event => onChange({ ...sheet, notes: event.target.value })} />
        </label>
      </div>
    </Panel>
  );
}

/** Native mechanics, local dice and a portable download. Character identity travels only on request. */
export function NativeSheetEditor(props: Props) {
  const { name, sheet } = props;
  const [message, setMessage] = useState('');
  const errors = nativeSheetErrors(sheet);
  if (errors.length) return <p role="alert" className="text-sm text-amber-200">{errors.join(' ')}</p>;
  const handleDownload = () => {
    try {
      download(props);
      setMessage('');
    } catch {
      setMessage('Could not download this character. Check the name and try again.');
    }
  };
  return (
    <div className="min-w-0 space-y-4" key={sheet.system}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-serif text-xl text-slate-100">{nativeSystemName(sheet.system)}</h3>
        <Button type="button" variant="secondary" size="sm" disabled={!name?.trim()} onClick={handleDownload}>
          Download character JSON
        </Button>
      </div>
      <p className="text-sm text-slate-400">
        {props.sheetOnly
          ? 'This download includes the name and this sheet. Export from preparation to include the character’s story.'
          : 'This download includes this sheet, identity and story text, including private notes. Campaign ties stay here. Keep the file private.'}
      </p>
      {message && <p role="alert" className="text-sm text-amber-200">{message}</p>}
      <RollPanel {...props} />
      <TrackPanel {...props} />
      <CharacterDetails {...props} />
      <EquipmentNotes {...props} />
    </div>
  );
}
