import { useState } from 'react';
import { Clover, Crosshair, Dices, Minus, Plus, RotateCcw, Star, X, Zap } from 'lucide-react';
import { useSheet } from '../context';
import { calculateDicePool, resolveProbe, sumMods, type Modifier } from '../logic/dice';
import { ATTRS, MULTI_ACTIONS } from '../data/rules';
import type { AttrKey, Character, ProbeRef } from '../types';
import { Btn, DIE_STYLES, cx } from './ui';

function MiniStep({ label, value, onChange, tone }: { label: string; value: number; onChange: (v: number) => void; tone: 'cyan' | 'red' }) {
  const color = tone === 'cyan' ? 'text-cyan-300 border-cyan-500/45' : 'text-red-300 border-red-500/45';
  return (
    <div className={cx('inline-flex h-[38px] items-stretch overflow-hidden rounded-md border bg-[#0b0e14]', color)}>
      <button
        type="button"
        aria-label={`${label} verringern`}
        onClick={() => onChange(value - 1)}
        className="flex w-9 touch-manipulation items-center justify-center border-r border-slate-800 bg-slate-900/60 hover:bg-slate-800 active:bg-slate-700"
      >
        <Minus className="size-3.5" />
      </button>
      <span className="inline-flex min-w-14 items-center justify-center px-1.5 font-mono text-xs font-bold tabular-nums">
        {value > 0 ? '+' : ''}
        {value} {label}
      </span>
      <button
        type="button"
        aria-label={`${label} erhöhen`}
        onClick={() => onChange(value + 1)}
        className="flex w-9 touch-manipulation items-center justify-center border-l border-slate-800 bg-slate-900/60 hover:bg-slate-800 active:bg-slate-700"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

const probeKey = (p: ProbeRef | null): string => (p ? `${p.type}:${'key' in p ? p.key : p.id}` : '');

function parseProbeKey(k: string): ProbeRef | null {
  const i = k.indexOf(':');
  if (i < 0) return null;
  const type = k.slice(0, i);
  const rest = k.slice(i + 1);
  switch (type) {
    case 'attr':
    case 'derived':
      return { type, key: rest as AttrKey };
    case 'skill':
    case 'knowledge':
    case 'weapon':
      return { type, id: rest };
    default:
      return null;
  }
}

/** Spezialisierung der Probe (Fertigkeit direkt oder über die verknüpfte Fertigkeit einer Waffe) */
function probeSpec(c: Character, p: ProbeRef | null): string {
  if (!p) return '';
  const skillId = p.type === 'skill' ? p.id : p.type === 'weapon' ? c.weapons.find((w) => w.id === p.id)?.skillId : undefined;
  return c.skills.find((s) => s.id === skillId)?.spec.trim() ?? '';
}

/** „Was würfeln?“ – Schnellauswahl aller Proben, unabhängig vom offenen Tab */
function ProbePicker({ className }: { className?: string }) {
  const { char, probe, setProbe } = useSheet();
  const attrs = ATTRS.filter((a) => a.key !== 'PSI' || char.psiEnabled);
  const isActive = (s: Character['skills'][number]) => s.level > 0 || s.spec !== '' || s.gow > 0 || s.glkw !== 0;
  const active = char.skills.filter(isActive);
  const rest = char.skills.filter((s) => !isActive(s));
  return (
    <select
      value={probeKey(probe)}
      onChange={(e) => setProbe(parseProbeKey(e.target.value))}
      aria-label="Was würfeln?"
      title="Was würfeln? – Probe direkt auswählen"
      className={cx('field h-[38px] min-w-0 text-sm', className)}
    >
      <option value="">Was würfeln?…</option>
      {char.weapons.length > 0 && (
        <optgroup label="Waffen">
          {char.weapons.map((w) => (
            <option key={w.id} value={`weapon:${w.id}`}>
              {w.name || 'Unbenannte Waffe'}
            </option>
          ))}
        </optgroup>
      )}
      {active.length > 0 && (
        <optgroup label="Aktive Fertigkeiten">
          {active.map((s) => (
            <option key={s.id} value={`skill:${s.id}`}>
              {s.name} ({s.attr} + {s.level}){s.spec.trim() ? ` · ${s.spec.trim()}` : ''}
            </option>
          ))}
        </optgroup>
      )}
      {char.knowledge.length > 0 && (
        <optgroup label="Wissen & Sprachen">
          {char.knowledge.map((k) => (
            <option key={k.id} value={`knowledge:${k.id}`}>
              {k.name} ({k.linkInt ? `INT + ${k.level}` : k.level})
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label="Abgeleitete Attribute">
        {attrs.map((a) => (
          <option key={a.key} value={`derived:${a.key}`}>
            {a.derivedKey} ({a.key} × 2) · {a.derivedName}
          </option>
        ))}
      </optgroup>
      <optgroup label="Basisattribute">
        {attrs.map((a) => (
          <option key={a.key} value={`attr:${a.key}`}>
            {a.key} · {a.name}
          </option>
        ))}
      </optgroup>
      {rest.length > 0 && (
        <optgroup label="Weitere Fertigkeiten">
          {rest.map((s) => (
            <option key={s.id} value={`skill:${s.id}`}>
              {s.name} ({s.attr})
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

export function DiceHud() {
  const { char, update, probe, setProbe } = useSheet();
  const [tempGlkw, setTempGlkw] = useState(0);
  const [tempPew, setTempPew] = useState(0);
  const [multi, setMulti] = useState(0);
  const [autoOn, setAutoOn] = useState(true);
  const [specOn, setSpecOn] = useState(false);
  // Spezialisierung bei Probenwechsel zurücksetzen
  const key = probeKey(probe);
  const [specKey, setSpecKey] = useState(key);
  if (specKey !== key) {
    setSpecKey(key);
    setSpecOn(false);
  }
  const specName = probeSpec(char, probe);

  const resolved = probe ? resolveProbe(char, probe) : null;

  const resetSituation = () => {
    setTempGlkw(0);
    setTempPew(0);
    setMulti(0);
    setSpecOn(false);
  };

  if (!resolved) {
    return (
      <div className="flex min-h-11 items-center gap-2.5 px-3 py-1.5 text-xs text-slate-500">
        <Dices className="size-4 shrink-0 text-amber-500/80" />
        <span className="min-w-0 flex-1">
          <span className="font-semibold text-slate-300">Würfelpool-HUD:</span> Tippe auf ein Attribut, eine Fertigkeit, ein Wissen oder eine Waffe – oder wähle direkt:
        </span>
        <ProbePicker className="w-64 shrink-0" />
      </div>
    );
  }

  const situational: Modifier[] = [];
  if (tempGlkw !== 0) situational.push({ label: 'Situation GlkW', glkw: tempGlkw });
  if (tempPew !== 0) situational.push({ label: 'Situation PEW', pew: tempPew });
  if (multi > 0) situational.push({ label: 'Mehrfachaktion', pew: multi });
  if (specOn && specName) situational.push({ label: `Spez. (${specName})`, glkw: 2 });
  const all = [...(autoOn ? resolved.auto : []), ...situational];
  const mods = sumMods(resolved.base, all);
  const pool = calculateDicePool({ basePool: resolved.basePool, ...mods });
  const total = pool.now + pool.gow + pool.glkw;

  return (
    <div className="px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* Probe */}
        <div className="min-w-0 max-w-[17rem]">
          <ProbePicker className="mb-1 w-full" />
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-500">
            <Crosshair className="size-3" /> Probe
          </div>
          <div className="truncate text-sm font-bold leading-tight text-slate-100" title={resolved.label}>
            {resolved.label}
          </div>
          <div className="truncate font-mono text-[11px] text-slate-400">
            {resolved.formula} = {resolved.basePool}
          </div>
        </div>

        {/* Würfel */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['now', 'gow', 'glkw', 'pew'] as const).map((k) => (
            <div
              key={k}
              className={cx(
                'flex h-12 min-w-[4.25rem] flex-col items-center justify-center rounded-md border px-2 transition-opacity',
                DIE_STYLES[k].cls,
                pool[k] === 0 && 'die-zero opacity-30',
              )}
            >
              <span className="font-mono text-xl font-black leading-none tabular-nums">{pool[k]}</span>
              <span className="die-suffix mt-0.5 text-[9px] font-bold tracking-wider opacity-80">
                {DIE_STYLES[k].name} · {DIE_STYLES[k].label}
              </span>
            </div>
          ))}
          <div className="ml-1 flex flex-col text-[10px] leading-tight text-slate-500">
            <span className="font-mono font-semibold text-slate-300">Σ {total} W6</span>
            {pool.gowOverflowAsGlkw > 0 && <span className="text-cyan-400">+{pool.gowOverflowAsGlkw} GlkW Überschuss</span>}
          </div>
        </div>

        {/* Situations-Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          <MiniStep label="GlkW" value={tempGlkw} onChange={setTempGlkw} tone="cyan" />
          <Btn
            small
            tone="cyan"
            title="1 Glückswürfel aus dem Sitzungs-Glückspool einsetzen"
            disabled={char.vitals.luckPool.cur <= 0}
            onClick={() => {
              update((c) => void (c.vitals.luckPool.cur = Math.max(0, c.vitals.luckPool.cur - 1)));
              setTempGlkw((g) => g + 1);
            }}
          >
            <Clover className="size-3.5" /> −1 Pool ({char.vitals.luckPool.cur})
          </Btn>
          {specName && (
            <Btn small tone={specOn ? 'cyan' : 'slate'} active={specOn} onClick={() => setSpecOn((s) => !s)} title="Spezialisierung greift: +2 Glückswürfel">
              <Star className="size-3.5" /> Spez: {specName} (+2 GlkW)
            </Btn>
          )}
          <MiniStep label="PEW" value={tempPew} onChange={setTempPew} tone="red" />
          <div className="flex items-center gap-1">
            {MULTI_ACTIONS.map((m) => (
              <Btn key={m.label} small tone={multi === m.pew && m.pew > 0 ? 'red' : 'slate'} active={multi === m.pew} onClick={() => setMulti(m.pew)}>
                {m.label}
                <span className="light-opaque font-mono opacity-70">({m.pew})</span>
              </Btn>
            ))}
          </div>
          <Btn small onClick={resetSituation} title="Situationsmodifikatoren zurücksetzen">
            <RotateCcw className="size-3.5" /> Reset
          </Btn>
          <Btn small tone={autoOn ? 'amber' : 'slate'} onClick={() => setAutoOn((a) => !a)} title="Wunden-, Status-, BEL- und PRÄZ-Modifikatoren automatisch einrechnen">
            <Zap className="size-3.5" /> Auto {autoOn ? 'an' : 'aus'}
          </Btn>
          <button
            type="button"
            onClick={() => setProbe(null)}
            aria-label="Probe schließen"
            className="flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-800 hover:text-slate-200"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* Aufschlüsselung */}
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
        <span className="font-mono">
          Basis: <span className="text-amber-300">{resolved.base.gow} GoW</span> · <span className="text-cyan-300">{resolved.base.glkw} GlkW</span> ·{' '}
          <span className="text-red-300">{resolved.base.pew} PEW</span>
        </span>
        {all.map((m, i) => (
          <span key={i} className={cx('font-mono', (m.pew ?? 0) > 0 ? 'text-red-300' : 'text-cyan-300')}>
            {m.label}: {m.glkw ? `${m.glkw > 0 ? '+' : ''}${m.glkw} GlkW ` : ''}
            {m.pew ? `${m.pew > 0 ? '+' : ''}${m.pew} PEW` : ''}
          </span>
        ))}
        {resolved.hints.map((h, i) => (
          <span key={`h${i}`} className="text-amber-200/80">
            ▸ {h}
          </span>
        ))}
      </div>
    </div>
  );
}
