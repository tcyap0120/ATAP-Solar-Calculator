import React, { useMemo, useState } from 'react';
import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { Receipt, Zap, Tag, Fuel, MousePointerClick, RotateCcw } from 'lucide-react';
import { calculateBill, BillOptions } from '../utils/billingEngine';
import { BillBreakdown } from '../types';

/**
 * Bill vs usage — how the monthly bill grows with kWh, and what each kWh really costs on average
 * at any point. Priced through calculateBill with the same threshold rules as the Calculator, so
 * hovering a point reads exactly what the Calculator would bill for that usage.
 */

interface BillCurveProps {
  /** Usage above which retail charge, service tax and AFA apply (synced from the Recommend page). */
  thresholdKwh: number;
  /** AFA in RM per kWh from the Recommend page settings — the default; this graph can override it. */
  afaRate: number;
  /** Initial state of this graph's own AFA tickbox. */
  defaultIncludeAfa: boolean;
  /** The usage entered on the Calculator; the readout shows it when nothing is pointed at. */
  currentUsage: number;
}

type Point = {
  kwh: number;
  bill: number;
  billAlt: number | null; // with AFA ticked: the same usage without AFA, to show what AFA adds
  perKwh: number;
  b: BillBreakdown;
};

const RANGES = [1000, 2000, 3000] as const;
const TARIFF_STEP = 1500;

const rm = (v: number, dp = 2) =>
  `RM ${v.toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;

export const BillCurve: React.FC<BillCurveProps> = ({ thresholdKwh, afaRate: settingsAfaRate, defaultIncludeAfa, currentUsage }) => {
  const [includeAfa, setIncludeAfa] = useState(defaultIncludeAfa);
  // AFA rate typed here, in sen/kWh. '' = follow the Recommend page setting. Never saved back.
  const [afaSenInput, setAfaSenInput] = useState('');
  const settingsSen = +(settingsAfaRate * 100).toFixed(4);
  const typedSen = afaSenInput.trim() === '' ? NaN : Number(afaSenInput);
  const afaOverridden = Number.isFinite(typedSen) && typedSen >= 0;
  const afaRate = afaOverridden ? typedSen / 100 : settingsAfaRate;
  const [range, setRange] = useState<number>(() =>
    RANGES.find(r => r >= Math.max(currentUsage * 1.25, thresholdKwh + 200)) ?? 3000
  );
  const [hover, setHover] = useState<Point | null>(null);
  const [lookup, setLookup] = useState<string>('');

  const options = (afa: boolean): BillOptions => ({
    includeAfa: afa,
    thresholdKwh,
    retailTaxThresholdKwh: thresholdKwh,
    afaRate,
  });

  const priceAt = (kwh: number): Point => {
    const b = calculateBill(kwh, 0, options(includeAfa));
    return {
      kwh,
      bill: b.finalTotal,
      billAlt: includeAfa ? calculateBill(kwh, 0, options(false)).finalTotal : null,
      perKwh: kwh > 0 ? b.finalTotal / kwh : 0,
      b,
    };
  };

  const data = useMemo<Point[]>(() => {
    const step = range / 400;
    const ks = new Set<number>();
    for (let k = step; k <= range; k += step) ks.add(Math.round(k));
    // Exact points either side of each jump, so the steps show as steps, not slopes.
    [thresholdKwh, thresholdKwh + 1, TARIFF_STEP, TARIFF_STEP + 1].forEach(k => { if (k <= range) ks.add(k); });
    return Array.from(ks).filter(k => k > 0).sort((a, b) => a - b).map(priceAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, includeAfa, thresholdKwh, afaRate]);

  const lookupKwh = Number(lookup);
  const lookupPoint = lookup !== '' && lookupKwh > 0 ? priceAt(lookupKwh) : null;
  const currentPoint = currentUsage > 0 ? priceAt(currentUsage) : null;

  // What the readout shows: the pointer, else a typed lookup, else the usage on the Calculator.
  const shown = hover ?? lookupPoint ?? currentPoint;
  const shownLabel = hover ? 'At pointer' : lookupPoint ? 'Looked up' : 'Calculator usage';

  const handleMove = (state: any) => {
    const p = state?.activePayload?.[0]?.payload as Point | undefined;
    setHover(p ?? null);
  };

  const fmtTick = (v: number) => (v >= 1000 ? `${+(v / 1000).toFixed(1)}k` : `${v}`);

  return (
    <div className="space-y-6">
      {/* Header + controls */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Receipt className="text-blue-600" size={20} />
              Bill vs Usage
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Point at (or tap) the curve to see the bill and the net price per kWh at that usage.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-bold cursor-pointer transition-colors ${includeAfa ? 'bg-orange-50 border-orange-300 text-orange-800' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              <input
                type="checkbox"
                checked={includeAfa}
                onChange={e => setIncludeAfa(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              Include AFA
            </label>
            {includeAfa && (
              <div
                className={`flex items-center gap-1.5 pl-3 pr-2 py-1.5 rounded-lg border text-sm ${afaOverridden ? 'bg-orange-50 border-orange-300' : 'bg-white border-slate-200'}`}
                title="AFA rate for this graph only. Leave blank to follow the Recommend page setting."
              >
                <span className="text-slate-500 font-medium">Rate</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.1}
                  value={afaSenInput}
                  onChange={e => setAfaSenInput(e.target.value)}
                  placeholder={String(settingsSen)}
                  className="w-16 px-2 py-1 rounded-md border border-slate-200 bg-white text-right font-mono font-bold text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
                <span className="text-slate-500 text-xs">sen/kWh</span>
                {afaOverridden && (
                  <button
                    onClick={() => setAfaSenInput('')}
                    title={`Back to ${settingsSen} sen (Recommend setting)`}
                    className="p-1 rounded-md text-orange-600 hover:bg-orange-100"
                  >
                    <RotateCcw size={14} />
                  </button>
                )}
              </div>
            )}
            <div className="flex bg-slate-100 p-1 rounded-lg">
              {RANGES.map(r => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all ${range === r ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  0–{r.toLocaleString()} kWh
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Readout */}
      {shown && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat
            icon={<Zap size={16} />}
            tone="slate"
            label={shownLabel}
            value={`${shown.kwh.toLocaleString()} kWh`}
          />
          <Stat
            icon={<Receipt size={16} />}
            tone="blue"
            label="Monthly bill"
            value={rm(shown.bill)}
            sub={shown.billAlt !== null ? (shown.bill > shown.billAlt ? `AFA adds ${rm(shown.bill - shown.billAlt)}` : 'AFA waived at this usage') : undefined}
          />
          <Stat
            icon={<Tag size={16} />}
            tone="emerald"
            label="Net price per kWh"
            value={`RM ${shown.perKwh.toFixed(4)}`}
            sub={`${(shown.perKwh * 100).toFixed(2)} sen / kWh, all charges in`}
          />
          <Stat
            icon={<Fuel size={16} />}
            tone="orange"
            label="Retail + SST + AFA"
            value={rm(shown.b.retailCharge + shown.b.serviceTax + shown.b.afa)}
            sub={shown.kwh > thresholdKwh ? `Applies above ${thresholdKwh} kWh` : `Waived at ≤ ${thresholdKwh} kWh`}
          />
        </div>
      )}

      {/* Chart */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 mb-3">
          <Legend color="#2563eb" label={`Bill ${includeAfa ? 'with' : 'without'} AFA`} />
          {includeAfa && <Legend color="#94a3b8" dashed label="Bill without AFA" />}
          <Legend color="#f97316" line label={`${thresholdKwh} kWh threshold`} />
          {range > TARIFF_STEP && <Legend color="#a855f7" line label="1,500 kWh tariff step" />}
        </div>

        <div className="h-[360px] sm:h-[440px] w-full select-none">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data}
              margin={{ top: 16, right: 16, left: 4, bottom: 8 }}
              onMouseMove={handleMove}
              onMouseLeave={() => setHover(null)}
            >
              <defs>
                <linearGradient id="billFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="kwh"
                type="number"
                domain={[0, range]}
                ticks={Array.from({ length: range / (range <= 1000 ? 250 : 500) + 1 }, (_, i) => i * (range <= 1000 ? 250 : 500))}
                tickFormatter={fmtTick}
                tick={{ fill: '#64748b', fontSize: 12 }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
                label={{ value: 'Monthly usage (kWh)', position: 'insideBottom', offset: -4, fill: '#94a3b8', fontSize: 12 }}
                height={40}
              />
              <YAxis
                tickFormatter={v => `RM${fmtTick(v)}`}
                tick={{ fill: '#64748b', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                width={64}
              />
              <Tooltip
                content={<CurveTooltip includeAfa={includeAfa} />}
                cursor={{ stroke: '#334155', strokeWidth: 1, strokeDasharray: '4 4' }}
              />

              <ReferenceLine
                x={thresholdKwh}
                stroke="#f97316"
                strokeDasharray="5 4"
                label={{ value: `${thresholdKwh} kWh`, position: 'insideTopLeft', fill: '#ea580c', fontSize: 11, fontWeight: 700 }}
              />
              {range > TARIFF_STEP && (
                <ReferenceLine
                  x={TARIFF_STEP}
                  stroke="#a855f7"
                  strokeDasharray="5 4"
                  label={{ value: '1,500 kWh', position: 'insideTopLeft', fill: '#9333ea', fontSize: 11, fontWeight: 700 }}
                />
              )}

              {includeAfa && (
                <Line
                  type="linear"
                  dataKey="billAlt"
                  stroke="#94a3b8"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              )}
              <Area
                type="linear"
                dataKey="bill"
                stroke="#2563eb"
                strokeWidth={2.5}
                fill="url(#billFill)"
                dot={false}
                activeDot={{ r: 6, fill: '#2563eb', stroke: '#fff', strokeWidth: 2 }}
                isAnimationActive={false}
              />

            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3 border-t border-slate-100 pt-4">
          <span className="flex items-center gap-2 text-sm text-slate-500">
            <MousePointerClick size={16} className="text-slate-400" />
            Look up a usage:
          </span>
          <div className="flex items-center gap-2">
            <div className="relative">
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={lookup}
                onChange={e => setLookup(e.target.value)}
                placeholder={currentUsage ? String(Math.round(currentUsage)) : 'e.g. 900'}
                className="w-36 pl-3 pr-12 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">kWh</span>
            </div>
            {lookup !== '' && (
              <button onClick={() => setLookup('')} className="text-xs font-bold text-blue-600 hover:underline">
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-100 text-blue-900 rounded-2xl p-4 text-xs leading-relaxed">
        <strong>How to read it:</strong> the net price per kWh is the whole bill divided by the usage — base
        tariff, EE incentive, retail charge, service tax, KWTBB{includeAfa ? ' and AFA' : ''} all included. The
        bill jumps at {thresholdKwh} kWh, where the retail charge, service tax{includeAfa ? ' and AFA' : ''} start
        (threshold set on the Recommend page), and again at 1,500 kWh, where the higher tariff rate applies to the whole bill.
      </div>
    </div>
  );
};

const TONES = {
  slate: 'bg-slate-100 text-slate-600',
  blue: 'bg-blue-100 text-blue-600',
  emerald: 'bg-emerald-100 text-emerald-600',
  orange: 'bg-orange-100 text-orange-600',
} as const;

const Stat = ({ icon, tone, label, value, sub }: {
  icon: React.ReactNode; tone: keyof typeof TONES; label: string; value: string; sub?: string;
}) => (
  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
    <div className="flex items-center gap-2 mb-2">
      <span className={`p-1.5 rounded-lg ${TONES[tone]}`}>{icon}</span>
      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
    </div>
    <div className="text-xl sm:text-2xl font-bold font-mono text-slate-800 tabular-nums">{value}</div>
    {sub && <div className="text-xs text-slate-500 mt-1">{sub}</div>}
  </div>
);

const Legend = ({ color, label, dashed, line, dot }: {
  color: string; label: string; dashed?: boolean; line?: boolean; dot?: boolean;
}) => (
  <span className="flex items-center gap-1.5">
    {dot ? (
      <span className="w-3 h-3 rounded-full border-2 border-white shadow" style={{ background: color }} />
    ) : (
      <span
        className="w-5"
        style={{
          borderTop: `${line ? 2 : 3}px ${dashed || line ? 'dashed' : 'solid'} ${color}`,
        }}
      />
    )}
    {label}
  </span>
);

const CurveTooltip = ({ active, payload, includeAfa }: any) => {
  if (!active || !payload?.length) return null;
  const p: Point = payload[0].payload;
  const b = p.b;
  const rows: [string, number][] = [
    ['Base charge', b.baseCharge],
    ['EE incentive', b.discount],
    ['Retail charge', b.retailCharge],
    ['Service tax', b.serviceTax],
    ['KWTBB', b.kwtbb],
    ...(includeAfa ? [['AFA', b.afa] as [string, number]] : []),
  ];
  return (
    <div className="bg-slate-900/95 text-white rounded-xl shadow-2xl px-4 py-3 text-xs min-w-[220px] backdrop-blur">
      <div className="flex items-baseline justify-between gap-4 mb-2">
        <span className="font-bold text-sm">{p.kwh.toLocaleString()} kWh</span>
        <span className="font-mono font-bold text-sm text-blue-300">{rm(p.bill)}</span>
      </div>
      <div className="flex items-baseline justify-between gap-4 bg-emerald-500/15 text-emerald-300 rounded-lg px-2 py-1.5 mb-2">
        <span className="font-bold">Net price / kWh</span>
        <span className="font-mono font-bold">RM {p.perKwh.toFixed(4)}</span>
      </div>
      <div className="space-y-0.5 text-slate-300">
        {rows.map(([label, v]) => (
          <div key={label} className="flex justify-between gap-4">
            <span>{label}</span>
            <span className={`font-mono ${v < 0 ? 'text-emerald-300' : ''} ${v === 0 ? 'text-slate-500' : ''}`}>
              {v < 0 ? '−' : ''}{rm(Math.abs(v))}
            </span>
          </div>
        ))}
      </div>
      {p.billAlt !== null && (
        <div className="mt-2 pt-2 border-t border-slate-700 flex justify-between gap-4 text-slate-400">
          <span>Without AFA</span>
          <span className="font-mono">{rm(p.billAlt)}</span>
        </div>
      )}
    </div>
  );
};
