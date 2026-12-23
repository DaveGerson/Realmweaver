import React, { useState } from 'react';
import type { DdbAudit, DdbDifference } from '@/utils/build5e/ddb/audit';
import { inputBaseClasses } from '@/components/common/Textarea';

function sources(rows: DdbDifference[]) {
  return [
    { label: 'All differences', rows },
    { label: 'Both have a value', rows: rows.filter(row => row.local !== null && row.ddb !== null) },
    { label: 'Only in RealmWeaver', rows: rows.filter(row => row.ddb === null) },
    { label: 'Only in D&D Beyond', rows: rows.filter(row => row.local === null) },
  ];
}

const filterClass = inputBaseClasses + ' mt-1 block min-h-11 w-full min-w-0 px-2';

function DifferenceTable({ differences }: { differences: DdbDifference[] }) {
  const [group, setGroup] = useState('');
  const [origin, setOrigin] = useState('All differences');
  const groups = [...new Set(differences.map(row => row.group))];
  const options = sources(group ? differences.filter(row => row.group === group) : differences);
  const shown = options.find(option => option.label === origin)?.rows ?? [];
  return (
    <details open className="min-w-0 space-y-2">
      <summary className="cursor-pointer py-2 font-medium text-slate-100">
        {differences.length === 1 ? '1 sheet difference' : differences.length + ' sheet differences'}
      </summary>
      <p>
        Compare the current sheet with the build calculated from the export. Values here are read-only.
        A spell may appear on one side because a sheet lists every spell a class can prepare or names a different source.
      </p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-2">
        <label className="min-w-0">
          Show differences
          <select className={filterClass} value={group} onChange={event => setGroup(event.target.value)}>
            <option value="">All sections</option>
            {groups.map(label => <option key={label}>{label}</option>)}
          </select>
        </label>
        <label className="min-w-0">
          Where listed
          <select className={filterClass} value={origin} onChange={event => setOrigin(event.target.value)}>
            {options.map(option => (
              <option key={option.label} value={option.label}>{option.label} ({option.rows.length})</option>
            ))}
          </select>
        </label>
      </div>
      <div key={group + '/' + origin} tabIndex={0} role="region" aria-label="Compare character sheets"
        className="max-h-[min(40vh,20rem)] overflow-auto overscroll-contain rounded-lg border border-white/10">
        <table aria-label="Sheet differences" className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
          <thead className="sticky top-0 bg-slate-900">
            <tr>
              <th scope="col" className="p-2 text-slate-200">Field</th>
              <th scope="col" className="p-2 text-teal-200"><span className="sm:hidden">Saved</span><span className="hidden sm:inline">RealmWeaver</span></th>
              <th scope="col" className="p-2 text-amber-200">D&amp;D Beyond</th>
            </tr>
          </thead>
          <tbody>
            {!shown.length && <tr><td colSpan={3} className="p-3">No differences match these filters.</td></tr>}
            {shown.map(row => (
              <tr key={row.group + '/' + row.field} className="border-t border-white/10 align-top">
                <th scope="row" className="p-2 font-medium text-slate-100">
                  <span className="block text-xs font-normal text-slate-400">{row.group}</span>
                  {row.field}
                </th>
                <td className="whitespace-pre-line p-2 tabular-nums">{row.local ?? 'Missing'}</td>
                <td className="whitespace-pre-line p-2 tabular-nums">{row.ddb ?? 'Missing'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Only a validated identity reaches the comparison. A mismatched level cannot reach Apply. */
export function DdbAuditPanel({ audit }: { audit: DdbAudit }) {
  return <>
    {audit.blocked && <p role="status" className="text-amber-200">{audit.blocked}</p>}
    {audit.unavailable && <p className="text-amber-200">Full comparison unavailable. {audit.unavailable}</p>}
    {audit.differences.length > 0 && <DifferenceTable differences={audit.differences} />}
    {audit.warnings.length > 0 && <details className="text-amber-200" open={audit.warnings.length < 4}>
      <summary className="cursor-pointer py-1">Review notes ({audit.warnings.length})</summary>
      <ul className="max-h-40 list-disc space-y-1 overflow-auto break-words pl-5">
        {audit.warnings.map((line, i) => <li key={i}>{line}</li>)}
      </ul>
    </details>}
  </>;
}
