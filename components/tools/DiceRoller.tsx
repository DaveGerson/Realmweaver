
import React, { useState, useCallback, useId } from 'react';
import { twMerge } from 'tailwind-merge';
import type { DiceRoll } from '../../types';
import { Icons } from '../common/Icons';
import { Button } from '../common/Button';
import { inputBaseClasses } from '../common/Textarea';
import { parseFormula, rollDice, formatFormula, type ParsedFormula } from '../../utils/diceUtils';
import { newId } from '../../utils/newId';

interface DiceRollerProps {
    onLogRoll?: (roll: DiceRoll) => void;
}

const DICE_TYPES = [4, 6, 8, 10, 12, 20, 100] as const;
const QUANTITY_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const MAX_HISTORY = 20;

/** How the next d20 is rolled: straight, or two dice keeping the higher / lower. */
type D20Mode = 'normal' | 'advantage' | 'disadvantage';

const D20_MODE_OPTIONS: { mode: Exclude<D20Mode, 'normal'>; label: string; hint: string }[] = [
    { mode: 'advantage', label: 'Advantage', hint: 'The d20 rolls twice and keeps the higher.' },
    { mode: 'disadvantage', label: 'Disadvantage', hint: 'The d20 rolls twice and keeps the lower.' },
];

interface RollResult extends DiceRoll {
    keptResults: number[];
    hasKeep: boolean;
    modifier: number;
}

/**
 * A single straight d20 (optionally with a modifier) becomes 2d20 keep-one
 * under advantage / disadvantage. Anything else — several dice, another die,
 * a formula that already keeps — is rolled exactly as written.
 */
const applyD20Mode = (parsed: ParsedFormula, mode: D20Mode): ParsedFormula => {
    if (mode === 'normal') return parsed;
    const isSingleD20 =
        parsed.count === 1 && parsed.sides === 20 && parsed.keepHighest === undefined && parsed.keepLowest === undefined;
    if (!isSingleD20) return parsed;
    return mode === 'advantage'
        ? { ...parsed, count: 2, keepHighest: 1 }
        : { ...parsed, count: 2, keepLowest: 1 };
};

const fieldClasses = twMerge(inputBaseClasses, 'h-10 px-3 text-sm');

export const DiceRoller: React.FC<DiceRollerProps> = ({ onLogRoll }) => {
    const [quantity, setQuantity] = useState(1);
    const [d20Mode, setD20Mode] = useState<D20Mode>('normal');
    const [formulaInput, setFormulaInput] = useState('');
    const [history, setHistory] = useState<RollResult[]>([]);
    const [noteInput, setNoteInput] = useState('');
    const [formulaError, setFormulaError] = useState('');
    const quantityId = useId();
    const formulaErrorId = useId();

    const addToHistory = useCallback((roll: RollResult) => {
        setHistory(prev => [roll, ...prev].slice(0, MAX_HISTORY));
    }, []);

    const roll = useCallback((parsed: ParsedFormula, formula: string) => {
        const { results, keptResults, total } = rollDice(parsed);
        addToHistory({
            id: newId(),
            formula,
            results,
            keptResults,
            total,
            timestamp: new Date().toISOString(),
            hasKeep: parsed.keepHighest !== undefined || parsed.keepLowest !== undefined,
            modifier: parsed.modifier,
        });
    }, [addToHistory]);

    const handleDieClick = useCallback((sides: number) => {
        // Advantage / disadvantage is a d20 affair: one d20 rolled twice.
        if (sides === 20 && d20Mode !== 'normal') {
            const parsed = applyD20Mode({ count: 1, sides: 20, modifier: 0 }, d20Mode);
            roll(parsed, formatFormula(parsed.count, parsed.sides, parsed.keepHighest, parsed.keepLowest));
            return;
        }
        roll({ count: quantity, sides, modifier: 0 }, formatFormula(quantity, sides));
    }, [quantity, d20Mode, roll]);

    const handleFormulaRoll = useCallback(() => {
        setFormulaError('');
        const parsed = parseFormula(formulaInput);
        if (!parsed) {
            setFormulaError('Invalid formula. Try: 2d6+4, 4d6kh3, 2d20kl1');
            return;
        }
        const effective = applyD20Mode(parsed, d20Mode);
        const formula = effective === parsed
            ? formulaInput.trim().toLowerCase()
            : formatFormula(effective.count, effective.sides, effective.keepHighest, effective.keepLowest, effective.modifier);
        roll(effective, formula);
        setFormulaInput('');
    }, [formulaInput, d20Mode, roll]);

    const handleLogRoll = useCallback((entry: RollResult) => {
        if (!onLogRoll) return;
        const diceRoll: DiceRoll = {
            id: newId(),
            formula: entry.formula,
            results: entry.hasKeep ? entry.keptResults : entry.results,
            total: entry.total,
            timestamp: entry.timestamp,
            note: noteInput.trim() || undefined,
        };
        onLogRoll(diceRoll);
        setNoteInput('');
    }, [onLogRoll, noteInput]);

    const toggleMode = (mode: Exclude<D20Mode, 'normal'>) => {
        setD20Mode(prev => (prev === mode ? 'normal' : mode));
    };

    const lastRoll = history[0] || null;
    const activeModeHint = D20_MODE_OPTIONS.find(o => o.mode === d20Mode)?.hint;

    return (
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 space-y-3">
            {/* Dice — one tap rolls `quantity` of that die */}
            <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">Dice</span>
                    <div className="flex items-center gap-1.5">
                        <label htmlFor={quantityId} className="text-xs text-slate-400">How many</label>
                        <select
                            id={quantityId}
                            value={quantity}
                            onChange={(e) => setQuantity(parseInt(e.target.value, 10))}
              className={twMerge(inputBaseClasses, 'h-9 w-16 px-2 text-sm font-mono tabular-nums')}
                        >
                            {QUANTITY_OPTIONS.map(n => (
                                <option key={n} value={n}>{n}</option>
                            ))}
                        </select>
                    </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                    {DICE_TYPES.map(sides => (
                        <Button
                            key={sides}
                            variant="secondary"
                            size="sm"
                            onClick={() => handleDieClick(sides)}
                            className="relative h-10 px-0 font-mono text-[13px] tabular-nums"
                        >
                            d{sides}
                            {sides === 20 && d20Mode !== 'normal' && (
                                <span
                                    aria-hidden="true"
                                    className="absolute -top-1 -right-1 rounded-full bg-amber-400 px-1 text-[9px] font-sans font-bold uppercase leading-4 text-slate-950"
                                >
                                    {d20Mode === 'advantage' ? 'adv' : 'dis'}
                                </span>
                            )}
                        </Button>
                    ))}
                </div>
            </div>

            {/* Advantage / Disadvantage — a toggle for the next d20, not a roll of its own */}
            <div className="space-y-1.5">
                <div
                    role="group"
                    aria-label="Roll the d20 with"
                    className="grid grid-cols-2 gap-0.5 rounded-lg border border-white/[0.08] bg-slate-950/60 p-0.5"
                >
                    {D20_MODE_OPTIONS.map(({ mode, label }) => {
                        const pressed = d20Mode === mode;
                        return (
                            <button
                                key={mode}
                                type="button"
                                aria-pressed={pressed}
                                onClick={() => toggleMode(mode)}
                                className={twMerge(
                                    'min-h-9 rounded-md px-2 text-xs font-semibold transition-colors',
                                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70',
                                    pressed
                                        ? 'bg-white/[0.08] text-amber-100 shadow-[inset_0_0_0_1px_rgb(246_212_126/0.45)]'
                                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                                )}
                            >
                                {label}
                            </button>
                        );
                    })}
                </div>
                {activeModeHint && (
                    <p className="text-[11px] leading-snug text-slate-400">{activeModeHint}</p>
                )}
            </div>

            {/* Formula — the one gilded action in the roller */}
            <div className="space-y-1">
                <div className="flex gap-1.5">
                    <div className="relative min-w-0 flex-1">
                        <Icons.Hash className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                        <input
                            type="text"
                            value={formulaInput}
                            onChange={(e) => { setFormulaInput(e.target.value); setFormulaError(''); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') handleFormulaRoll(); }}
                            placeholder="2d6+4, 4d6kh3..."
                            aria-label="Dice formula"
                            aria-invalid={formulaError ? true : undefined}
                            aria-describedby={formulaError ? formulaErrorId : undefined}
                            className={twMerge(fieldClasses, 'w-full pl-8 font-mono')}
                        />
                    </div>
                    <Button
                        variant="primary"
                        size="sm"
                        onClick={handleFormulaRoll}
                        disabled={!formulaInput.trim()}
                        className="h-10 flex-shrink-0 px-4"
                    >
                        Roll
                    </Button>
                </div>
                {formulaError && (
                    <p id={formulaErrorId} role="alert" className="text-xs text-red-300">{formulaError}</p>
                )}
            </div>

            {/* Last roll */}
            {lastRoll && (
                <div className="surface-inset rounded-lg px-3 py-2.5" aria-live="polite">
                    <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-mono text-xs font-semibold text-amber-300">{lastRoll.formula}</span>
                        <span className="font-mono text-2xl font-semibold leading-none tabular-nums text-slate-50">{lastRoll.total}</span>
                    </div>
                    <div className="mt-1.5 font-mono text-xs tabular-nums text-slate-400">
                        <span>[{lastRoll.results.join(', ')}]</span>
                        {lastRoll.hasKeep && (
                            <span className="text-slate-500">
                                {' '}&rarr; kept [{lastRoll.keptResults.join(', ')}]
                            </span>
                        )}
                        {lastRoll.modifier !== 0 && (
                            <span className="text-slate-500">
                                {' '}{lastRoll.modifier > 0 ? '+' : ''}{lastRoll.modifier}
                            </span>
                        )}
                    </div>
                </div>
            )}

            {/* History — a tap logs that roll to the session */}
            {history.length > 0 && (
                <div>
                    <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">History</h3>
                    <div className="custom-scrollbar max-h-36 space-y-0.5 overflow-y-auto">
                        {history.map(entry => (
                            <button
                                type="button"
                                key={entry.id}
                                className="flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-xs transition-colors hover:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                                onClick={() => handleLogRoll(entry)}
                                title={onLogRoll ? 'Log this roll to the session' : undefined}
                            >
                                <span className="truncate font-mono text-amber-300">{entry.formula}</span>
                                <span className="flex flex-shrink-0 items-center gap-2 font-mono tabular-nums">
                                    <span className="text-slate-500">[{entry.results.join(',')}]</span>
                                    <span className="font-semibold text-slate-100">= {entry.total}</span>
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Log to Session */}
            {onLogRoll && lastRoll && (
                <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
                    <input
                        type="text"
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="Note (optional)..."
                        aria-label="Note for the logged roll"
                        className={twMerge(fieldClasses, 'w-full')}
                    />
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleLogRoll(lastRoll)}
                        className="h-10 w-full"
                    >
                        <Icons.Check className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Log to Session
                    </Button>
                </div>
            )}
        </div>
    );
};
