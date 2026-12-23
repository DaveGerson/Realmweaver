import React, { useState } from 'react';
import { Button } from '@/components/common/Button';
import { inputBaseClasses } from '@/components/common/Textarea';
import { AGES, FIELDS, KID_DICE, RESISTANCES, type NativeSheet } from '@/utils/nativeSheet/fields';
import { bladesRoll, kidCheck, powerRoll, resistanceRating, rollKidDice, type SheetRoll } from '@/utils/nativeSheet/rolls';
import { Panel, signed } from '../characterSheet/sheetParts';
import type { SheetDraft } from './NativeSheetEditor';

interface Result extends SheetRoll {
  label: string;
  tokens?: number;
}

const select = inputBaseClasses + ' block mt-1 min-h-10 px-2 py-1 text-sm';

function Choice({ label, value, options, set, disabled }: {
  label: string;
  value: string;
  options: readonly string[];
  set: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="text-sm text-slate-300">{label}
      <select className={select} value={value} onChange={event => set(event.target.value)} disabled={disabled}>
        {options.map(v => <option key={v}>{v}</option>)}
      </select>
    </label>
  );
}

const RANGES = {
  'kids-on-bikes': KID_DICE,
  'blades-in-the-dark': [0, 1, 2, 3, 4],
  'draw-steel': [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5],
};

function statValue(system: NativeSheet['system'], n: number): string {
  if (system === 'kids-on-bikes') return 'd' + n;
  return system === 'draw-steel' ? signed(n) : String(n);
}

function Stat({ sheet, readOnly, onChange, id, onRoll }: SheetDraft & { id: string; onRoll: () => void }) {
  const { stats, system } = sheet;
  const { label } = FIELDS[system].stats[id];
  const setScore = (n: number) => {
    const next = { ...stats };
    if (system === 'kids-on-bikes') {
      const other = Object.keys(stats).find(k => stats[k] === n);
      if (other) next[other] = stats[id];
    }
    next[id] = n;
    onChange({ ...sheet, stats: next });
  };
  return (
    <div className="flex items-end gap-2">
      <label className="flex-1 text-sm text-slate-300">{label}
        <select className={select + ' w-full font-mono'} disabled={readOnly}
          value={stats[id]} onChange={event => setScore(Number(event.target.value))}>
          {RANGES[system].map(n => <option key={n} value={n}>{statValue(system, n)}</option>)}
        </select>
      </label>
      <Button type="button" variant="secondary" size="sm" className="min-h-10"
        aria-label={'Roll ' + label} onClick={onRoll}>Roll</Button>
    </div>
  );
}

const choices = 'flex flex-wrap items-end gap-3';
const grid = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-5 gap-y-3';

type Rolls = SheetDraft & { show: (result: Result) => void };

function Kids({ show, ...draft }: Rolls) {
  const { sheet, onChange, readOnly } = draft;
  const [kind, setKind] = useState('Snap decision');
  const { age } = sheet.details;
  const check = (id: string) => show({
    label: FIELDS[sheet.system].stats[id].label,
    ...kidCheck(sheet.stats[id], age, id, kind === 'Planned action'),
  });
  return <>
    <div className={choices}>
      <Choice label="Age group" value={age} options={AGES} disabled={readOnly}
        set={next => onChange({ ...sheet, details: { ...sheet.details, age: next } })} />
      <Choice label="Check type" value={kind} options={['Snap decision', 'Planned action']} set={setKind} />
    </div>
    <p className="mt-3 text-sm text-slate-400">
      Each die appears once. Changing one swaps two stats. A snap decision rolls again on a maximum.
      Use a planned action to take half the die. Age bonuses apply automatically.
    </p>
    <div className={grid + ' mt-3'}>
      {Object.keys(FIELDS[sheet.system].stats).map(id => <Stat key={id} {...draft} id={id} onRoll={() => check(id)} />)}
    </div>
  </>;
}

const attributes = Object.keys(RESISTANCES) as (keyof typeof RESISTANCES)[];

function Blades({ show, ...draft }: Rolls) {
  const [position, setPosition] = useState('Risky');
  const [effect, setEffect] = useState('Standard');
  const [bonus, setBonus] = useState('0');
  const { sheet } = draft;
  const rollAction = (id: string) => show({
    label: FIELDS[sheet.system].stats[id].label + ' · ' + position + ' · ' + effect,
    ...bladesRoll(sheet.stats[id] + Number(bonus)),
  });
  return <>
    <div className={choices}>
      <Choice label="Position" value={position} options={['Controlled', 'Risky', 'Desperate']} set={setPosition} />
      <Choice label="Effect" value={effect} options={['Zero', 'Limited', 'Standard', 'Great', 'Extreme']} set={setEffect} />
      <Choice label="Action dice modifier" value={bonus} options={['-2', '-1', '0', '+1', '+2']} set={setBonus} />
    </div>
    {attributes.map(attr => {
      const count = resistanceRating(sheet, attr);
      const resist = () => show({ label: attr + ' resistance', ...bladesRoll(count, undefined, true) });
      return (
        <div key={attr} className="mt-3 border-t border-white/10 pt-2">
          <div className="flex items-center justify-between gap-3">
            <h4 className="font-serif text-base text-slate-100">{attr}</h4>
            <Button type="button" variant="ghost" size="sm" aria-label={'Resist with ' + attr} onClick={resist}>
              Resist · {count}d
            </Button>
          </div>
          <div className={grid}>
            {RESISTANCES[attr].map(id => <Stat key={id} {...draft} id={id} onRoll={() => rollAction(id)} />)}
          </div>
        </div>
      );
    })}
  </>;
}

const edges = ['Double bane', 'Bane', 'Even', 'Edge', 'Double edge'];

function Steel({ show, ...draft }: Rolls) {
  const [edge, setEdge] = useState('Even');
  const [kind, setKind] = useState('Ability');
  const { sheet } = draft;
  const rollPower = (id: string) => show({
    label: FIELDS[sheet.system].stats[id].label + ' · ' + kind + ' · ' + edge,
    ...powerRoll(sheet.stats[id], edges.indexOf(edge) - 2, kind === 'Skilled test'),
  });
  return <>
    <div className={choices}>
      <Choice label="Power roll" value={kind} options={['Ability', 'Test', 'Skilled test']} set={setKind} />
      <Choice label="Net edge or bane" value={edge} options={edges} set={setEdge} />
    </div>
    <div className={grid + ' mt-3'}>
      {Object.keys(FIELDS[sheet.system].stats).map(id => <Stat key={id} {...draft} id={id} onRoll={() => rollPower(id)} />)}
    </div>
  </>;
}

function Receipt({ result }: { result: Result }) {
  const tokens = result.tokens ?? 0;
  return (
    <>
      <p className="font-semibold text-slate-100">{result.label} · {result.result}</p>
      <p className="mt-1 text-sm text-slate-300">
        {result.calculation}
        {result.dice.length > 0 && ' · ' + result.dice.join(', ')}
        {tokens > 0 && ' + ' + tokens + ' from adversity'}
        <strong className="text-amber-200"> · Total {result.total + tokens}</strong>
      </p>
    </>
  );
}

const sheets = { 'kids-on-bikes': Kids, 'draw-steel': Steel, 'blades-in-the-dark': Blades };
const titles = { 'kids-on-bikes': 'Stat checks', 'draw-steel': 'Characteristics', 'blades-in-the-dark': 'Actions and resistance' };

/** A local roll reports all faces. Applying a cost is always a separate, visible edit. */
export function RollPanel(draft: SheetDraft) {
  const [last, show] = useState<Result>();
  const receipt = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (last) receipt.current?.scrollIntoView?.({ block: 'nearest' });
  }, [last]);
  const { sheet } = draft;
  const SystemRolls = sheets[sheet.system];
  const tokens = sheet.tracks.adversity;
  const spend = () => {
    if (!last || tokens < 1) return;
    draft.onChange({ ...sheet, tracks: { ...sheet.tracks, adversity: tokens - 1 } });
    show({ ...last, tokens: (last.tokens ?? 0) + 1 });
  };
  return (
    <Panel title={titles[sheet.system]} description="Rolls stay on this sheet until the next roll. They don’t post to the game.">
      <SystemRolls {...draft} show={show} />
      <div ref={receipt} role="status" aria-live="polite" aria-atomic="true">
        {last && <div className="mt-4 rounded-lg bg-slate-950/60 p-3"><Receipt result={last} /></div>}
      </div>
      {last?.bonusDie && (
        <Button type="button" size="sm" className="mt-2" onClick={() => show({ ...last, ...rollKidDice(last) })}>
          Continue rolling d{last.bonusDie}
        </Button>
      )}
      {last && !last.bonusDie && !draft.readOnly && sheet.system === 'kids-on-bikes' && (
        <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={spend} disabled={tokens < 1}>
          Spend 1 adversity token
        </Button>
      )}
    </Panel>
  );
}
