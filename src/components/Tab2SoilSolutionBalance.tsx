import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertTriangle, CheckCircle2, Droplets, Zap } from 'lucide-react';
import { FilterState, NutrientEvaluation } from '../types/schema';
import { computeIonicBalance } from '../utils/chemistry';
import { formatNumberPtBR, formatPercentPtBR } from '../utils/formatters';
import { MatrixSampleItem } from './Tab4SampleMatrix';

interface Tab2SoilSolutionBalanceProps {
  filters: FilterState;
  evaluations: NutrientEvaluation[];
  clientSolutionRecords: MatrixSampleItem[];
  activeRecords: MatrixSampleItem[];
  isDark: boolean;
}

export const Tab2SoilSolutionBalance: React.FC<Tab2SoilSolutionBalanceProps> = ({
  filters,
  evaluations,
  clientSolutionRecords,
  activeRecords,
  isDark,
}) => {
  const isSingleSample = filters.amostraMode !== 'GROUP_AVG' && activeRecords.length === 1;
  const [ionicUnit, setIonicUnit] = useState<'meqL' | 'mgL'>('meqL');

  const avgMetrics = useMemo(() => {
    const keys = ['K1+', 'Ca2+', 'Mg2+', 'Na1+', 'NO3', 'SO4', 'H2PO4', 'Cl 1-', 'HCO3-'];
    const out: Record<string, number | null> = {};
    for (const k of keys) {
      let s = 0;
      let c = 0;
      for (const r of activeRecords) {
        const v = r.nutrients[k];
        if (v !== null && v !== undefined && Number.isFinite(v)) {
          s += v;
          c += 1;
        }
      }
      out[k] = c > 0 ? Number((s / c).toFixed(2)) : null;
    }
    return out;
  }, [activeRecords]);

  // Phase 2.3: True meq/L Ionic Balance, Electroneutrality Error & SAR/RAS
  const ionicSummary = useMemo(() => computeIonicBalance(avgMetrics), [avgMetrics]);

  // Phase 2.4: Solution Radar with unclipped real % in tooltip & saturation indicator
  const radarData = useMemo(() => {
    return evaluations
      .filter((e) => e.radarNormalized !== null && e.refMax !== null && e.ruleType === 'range')
      .map((e) => ({
        subject: e.isRadarClipped ? `${e.code}▲` : e.code,
        code: e.code,
        fullName: e.name,
        unit: e.unit,
        measuredPct: e.radarNormalized ?? 0,
        rawPct: e.rawRadarPercent ?? e.radarNormalized ?? 0,
        isClipped: e.isRadarClipped,
        idealCenterPct: 100,
        rawVal: e.value,
        refMin: e.refMin,
        refMax: e.refMax,
      }));
  }, [evaluations]);

  // Phase 2.1: Dual-Axis C.E. (left 0..4 dS/m) × pH (right 4..9) across sampling points
  const pointsSalinityData = useMemo(() => {
    return clientSolutionRecords.slice(0, 20).map((r) => ({
      amostra: `${r.amostra} (#${r.idAnalise})`,
      ce: r.nutrients['C. E.'] ?? null,
      ph: r.nutrients.pH ?? null,
      no3: r.nutrients.NO3 ?? null,
      na: r.nutrients['Na1+'] ?? null,
    }));
  }, [clientSolutionRecords]);

  const cardClass = isDark
    ? 'bg-[#0e1726]/80 border-white/[0.07] text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.04)]';

  return (
    <div className="space-y-6">
      {/* Top Row: Radar (5 cols) + Ionic Balance meq/L vs mg/L (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className={`xl:col-span-5 p-5 rounded-2xl border flex flex-col ${cardClass}`}>
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-current/10">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <div>
                <h3 className="text-sm font-bold">Radar da Solução do Solo</h3>
                <p className="text-[11px] text-slate-400">
                  100% = centro ideal • Teto visual 200% (▲ indica saturação; Na⁺ avaliado por teto unilateral)
                </p>
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-[310px] mt-2">
            {radarData.length > 0 ? (
              <ResponsiveContainer width="100%" height={310}>
                <RadarChart cx="50%" cy="50%" outerRadius="72%" data={radarData}>
                  <PolarGrid stroke={isDark ? '#1e293b' : '#cbd5e1'} />
                  <PolarAngleAxis
                    dataKey="subject"
                    tick={{ fill: isDark ? '#e2e8f0' : '#1e293b', fontSize: 11, fontWeight: 700 }}
                  />
                  <PolarRadiusAxis
                    angle={30}
                    domain={[0, 200]}
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Radar
                    name="Centro Ideal (100%)"
                    dataKey="idealCenterPct"
                    stroke="#10b981"
                    strokeDasharray="4 4"
                    fill="#10b981"
                    fillOpacity={0.12}
                  />
                  <Radar
                    name="Solução Medida (%)"
                    dataKey="measuredPct"
                    stroke="#06b6d4"
                    strokeWidth={2.5}
                    fill="#06b6d4"
                    fillOpacity={0.32}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="rounded-xl border border-white/10 bg-[#070d12]/95 p-3 text-xs text-slate-100 shadow-xl tabular-nums space-y-1">
                          <div className="font-bold text-cyan-400">{d.fullName}</div>
                          <div>
                            Valor Medido: <strong>{formatNumberPtBR(d.rawVal)} {d.unit}</strong>
                          </div>
                          <div className="text-slate-400">
                            Faixa Ideal: {formatNumberPtBR(d.refMin)} – {formatNumberPtBR(d.refMax)} {d.unit}
                          </div>
                          <div className="text-emerald-300 font-semibold">
                            Índice real: {formatPercentPtBR(d.rawPct, 1)}
                            {d.isClipped ? ' (teto visual 200%)' : ''}
                          </div>
                        </div>
                      );
                    }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Sem parâmetros de faixa dupla com referência para o radar.
              </div>
            )}
          </div>
        </div>

        {/* Phase 2.3: Ionic Balance in meq/L (technical standard) with mg/L toggle + Electroneutrality + RAS */}
        <div className={`xl:col-span-7 p-5 rounded-2xl border flex flex-col ${cardClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-current/10">
            <div className="flex items-center gap-2">
              <Droplets className="w-4 h-4 text-emerald-400" />
              <div>
                <h3 className="text-sm font-bold">
                  Balanço Iônico: Cátions × Ânions ({ionicUnit === 'meqL' ? 'meq/L' : 'mg/L'})
                </h3>
                <p className="text-[11px] text-slate-400">
                  {isSingleSample ? `Ponto ${activeRecords[0].amostra}` : `${activeRecords.length} leituras`} • Padrão analítico em miliequivalentes por litro
                </p>
              </div>
            </div>

            <div
              className={`inline-flex rounded-lg p-0.5 border text-[11px] font-semibold ${
                isDark ? 'bg-[#070d12] border-white/10' : 'bg-slate-100 border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => setIonicUnit('meqL')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  ionicUnit === 'meqL'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                meq/L (Técnico)
              </button>
              <button
                type="button"
                onClick={() => setIonicUnit('mgL')}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  ionicUnit === 'mgL'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                mg/L
              </button>
            </div>
          </div>

          {/* Analytical Quality Strip: ΣCátions, ΣÂnions, Electroneutrality Error %, RAS/SAR */}
          <div
            className={`mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums`}
          >
            <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-white/[0.025] border-white/[0.06]' : 'bg-slate-50 border-slate-200/80'}`}>
              <div className="text-[10px] text-slate-400">Σ Cátions</div>
              <div className="font-bold text-emerald-400 text-sm">
                {formatNumberPtBR(ionicSummary.sumCationsMeq)} meq/L
              </div>
            </div>
            <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-white/[0.025] border-white/[0.06]' : 'bg-slate-50 border-slate-200/80'}`}>
              <div className="text-[10px] text-slate-400">Σ Ânions</div>
              <div className="font-bold text-cyan-400 text-sm">
                {formatNumberPtBR(ionicSummary.sumAnionsMeq)} meq/L
              </div>
            </div>
            <div
              className={`p-2.5 rounded-xl border ${
                ionicSummary.electroneutralityAlert
                  ? 'bg-amber-500/10 border-amber-500/35'
                  : isDark
                  ? 'bg-white/[0.025] border-white/[0.06]'
                  : 'bg-slate-50 border-slate-200/80'
              }`}
              title="Erro = (ΣCátions - ΣÂnions) / (ΣCátions + ΣÂnions) × 100. Divergências >10% indicam ânions não dosados (ex.: HCO₃⁻ ou Cl⁻)."
            >
              <div className="text-[10px] text-slate-400 flex items-center gap-1">
                {ionicSummary.electroneutralityAlert ? (
                  <AlertTriangle className="w-3 h-3 text-amber-400" />
                ) : (
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                )}
                <span>Eletroneutralidade</span>
              </div>
              <div
                className={`font-bold text-sm ${
                  ionicSummary.electroneutralityAlert ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {ionicSummary.electroneutralityErrorPct !== null
                  ? `${ionicSummary.electroneutralityErrorPct > 0 ? '+' : ''}${formatPercentPtBR(
                      ionicSummary.electroneutralityErrorPct,
                      1
                    )}`
                  : '—'}
              </div>
            </div>
            <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-white/[0.025] border-white/[0.06]' : 'bg-slate-50 border-slate-200/80'}`}>
              <div className="text-[10px] text-slate-400">RAS / SAR (Calculada)</div>
              <div className="font-bold text-sm">
                {formatNumberPtBR(ionicSummary.ras)}
                <span className="text-[10px] font-normal text-slate-400 ml-1">
                  {(ionicSummary.ras ?? 0) <= 3 ? '(Baixo risco)' : '(Atenção)'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-[240px] mt-3">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={ionicSummary.ions} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                <XAxis
                  dataKey="code"
                  tick={{ fill: isDark ? '#e2e8f0' : '#334155', fontSize: 11, fontWeight: 700 }}
                />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  unit={ionicUnit === 'meqL' ? ' meq/L' : ' mg/L'}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const row = payload[0].payload;
                    return (
                      <div className="rounded-xl border border-white/10 bg-[#070d12]/95 p-3 text-xs text-slate-100 shadow-xl tabular-nums space-y-1">
                        <div className="font-bold text-emerald-400">
                          {row.label} ({row.charge === 'cation' ? 'Cátion +' : 'Ânion −'})
                        </div>
                        <div>
                          Em meq/L: <strong>{formatNumberPtBR(row.meqL)} meq/L</strong>
                        </div>
                        <div className="text-slate-400">
                          Em mg/L: {formatNumberPtBR(row.mgL)} mg/L
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey={ionicUnit}
                  name={ionicUnit === 'meqL' ? 'Concentração (meq/L)' : 'Concentração (mg/L)'}
                  radius={[6, 6, 0, 0]}
                  barSize={32}
                >
                  {ionicSummary.ions.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={
                        entry.code === 'Na1+'
                          ? '#f59e0b'
                          : entry.charge === 'cation'
                          ? '#10b981'
                          : '#06b6d4'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Phase 2.1: Dual Y-Axis Chart — Left: C.E. (0–4 dS/m) | Right: pH (4–9) */}
      <div className={`p-5 rounded-2xl border ${cardClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-current/10">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold">
                Condutividade Elétrica (C.E.) × pH por Ponto de Coleta (Eixo Y Duplo)
              </h3>
              <p className="text-[11px] text-slate-400">
                Eixo esquerdo: C.E. (0–4 dS/m, banda ideal verde 1,5–3,0) • Eixo direito: pH (4–9, faixa ideal 5,7–7,5)
              </p>
            </div>
          </div>
        </div>

        <ResponsiveContainer width="100%" height={290}>
          <ComposedChart data={pointsSalinityData} margin={{ top: 12, right: 20, left: 4, bottom: 24 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
            <XAxis
              dataKey="amostra"
              tick={{ fill: '#94a3b8', fontSize: 10 }}
              interval={0}
              angle={-18}
              textAnchor="end"
              height={58}
            />
            <YAxis
              yAxisId="ce"
              domain={[0, 4]}
              tick={{ fill: '#22d3ee', fontSize: 11 }}
              label={{
                value: 'C.E. (dS/m)',
                angle: -90,
                position: 'insideLeft',
                fill: '#22d3ee',
                fontSize: 11,
              }}
            />
            <YAxis
              yAxisId="ph"
              orientation="right"
              domain={[4, 9]}
              tick={{ fill: '#10b981', fontSize: 11 }}
              label={{
                value: 'pH (un)',
                angle: 90,
                position: 'insideRight',
                fill: '#10b981',
                fontSize: 11,
              }}
            />
            {/* Ideal C.E. Band (1.5 - 3.0 dS/m) bound to left axis */}
            <ReferenceArea
              yAxisId="ce"
              y1={1.5}
              y2={3.0}
              fill="#06b6d4"
              fillOpacity={0.12}
              stroke="#06b6d4"
              strokeOpacity={0.35}
              strokeDasharray="3 3"
            />
            {/* Ideal pH Band (5.7 - 7.5) bound to right axis */}
            <ReferenceArea
              yAxisId="ph"
              y1={5.7}
              y2={7.5}
              fill="#10b981"
              fillOpacity={0.08}
              stroke="#10b981"
              strokeOpacity={0.3}
              strokeDasharray="4 4"
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || !payload.length) return null;
                const d = payload[0].payload;
                return (
                  <div className="rounded-xl border border-white/10 bg-[#070d12]/95 p-3 text-xs text-slate-100 shadow-xl tabular-nums space-y-1">
                    <div className="font-bold text-cyan-300">{d.amostra}</div>
                    <div>
                      C.E.: <strong className="text-cyan-400">{formatNumberPtBR(d.ce)} dS/m</strong>{' '}
                      <span className="text-slate-400">(ideal 1,5–3,0)</span>
                    </div>
                    <div>
                      pH: <strong className="text-emerald-400">{formatNumberPtBR(d.ph)}</strong>{' '}
                      <span className="text-slate-400">(ideal 5,7–7,5)</span>
                    </div>
                    <div>Nitrato (NO₃⁻): {formatNumberPtBR(d.no3)} mg/L</div>
                    <div>Sódio (Na⁺): {formatNumberPtBR(d.na)} mg/L</div>
                  </div>
                );
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Bar
              yAxisId="ce"
              dataKey="ce"
              name="Condutividade Elétrica (dS/m)"
              fill="#06b6d4"
              radius={[4, 4, 0, 0]}
              barSize={20}
            />
            <Line
              yAxisId="ph"
              type="monotone"
              dataKey="ph"
              name="pH Solução"
              stroke="#10b981"
              strokeWidth={2.5}
              dot={{ r: 4, fill: '#10b981', stroke: '#070d12', strokeWidth: 1.5 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
