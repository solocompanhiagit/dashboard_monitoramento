import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Layers,
  PieChart as PieIcon,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FilterState, NutrientEvaluation } from '../types/schema';
import { aggregateGranulometry } from '../utils/chemistry';
import { formatNumberPtBR, formatPercentPtBR } from '../utils/formatters';
import { MatrixSampleItem } from './Tab4SampleMatrix';

interface Tab2SoilFertilityProfileProps {
  filters: FilterState;
  evaluations: NutrientEvaluation[];
  clientSoilRecords: MatrixSampleItem[];
  activeRecords: MatrixSampleItem[];
  isDark: boolean;
}

export const Tab2SoilFertilityProfile: React.FC<Tab2SoilFertilityProfileProps> = ({
  filters,
  evaluations,
  clientSoilRecords,
  activeRecords,
  isDark,
}) => {
  const isSingleSample = filters.amostraMode !== 'GROUP_AVG' && activeRecords.length === 1;

  const computeAvg = (rows: MatrixSampleItem[], code: string): number | null => {
    let sum = 0;
    let cnt = 0;
    for (const r of rows) {
      const v = r.nutrients[code];
      if (v !== null && v !== undefined && Number.isFinite(v)) {
        sum += v;
        cnt += 1;
      }
    }
    return cnt > 0 ? Number((sum / cnt).toFixed(2)) : null;
  };

  // Phase 1.1: Strict 100%-closed granulometry aggregation (only valid 3-fraction rows)
  const granSummary = useMemo(() => {
    const samples = activeRecords.map((r) => ({
      argila: r.nutrients.Argila ?? null,
      silte: r.nutrients.Silte ?? null,
      areia: r.nutrients.Areia ?? null,
      valid:
        r.nutrients.Argila !== null &&
        r.nutrients.Argila !== undefined &&
        r.nutrients.Silte !== null &&
        r.nutrients.Silte !== undefined &&
        r.nutrients.Areia !== null &&
        r.nutrients.Areia !== undefined,
    }));
    return aggregateGranulometry(samples);
  }, [activeRecords]);

  // Phase 2.4: Soil Fertility Radar with unclipped real % in tooltip
  const soilRadarData = useMemo(() => {
    const priorityCodes = ['pH (CaCl2)', 'V', 'Ca', 'Mg', 'K_1', 'P(mel)', 'S', 'M.O', 'B', 'Zn'];
    return evaluations
      .filter((e) => priorityCodes.includes(e.code) && e.radarNormalized !== null)
      .map((e) => {
        const baseLabel =
          e.code === 'pH (CaCl2)' ? 'pH' : e.code === 'K_1' ? 'K' : e.code === 'P(mel)' ? 'P' : e.code;
        return {
          subject: e.isRadarClipped ? `${baseLabel}▲` : baseLabel,
          fullName: e.name,
          unit: e.unit,
          measuredPct: e.radarNormalized ?? 0,
          rawPct: e.rawRadarPercent ?? e.radarNormalized ?? 0,
          isClipped: e.isRadarClipped,
          idealCenterPct: 100,
          rawVal: e.value,
          refMin: e.refMin,
          refMax: e.refMax,
        };
      });
  }, [evaluations]);

  // CTC Cation Saturation (%Ca/CTC, %Mg/CTC, %K/CTC, %H+Al/CTC)
  const ctcPartitionData = useMemo(() => {
    return [
      {
        ion: 'Cálcio (%Ca/CTC)',
        medido: computeAvg(activeRecords, 'Ca/CTC') ?? 0,
        alvoIdeal: 45,
        faixaIdeal: '35% – 55%',
        color: '#10b981',
      },
      {
        ion: 'Magnésio (%Mg/CTC)',
        medido: computeAvg(activeRecords, 'Mg/CTC') ?? 0,
        alvoIdeal: 15,
        faixaIdeal: '10% – 20%',
        color: '#22d3ee',
      },
      {
        ion: 'Potássio (%K/CTC)',
        medido: computeAvg(activeRecords, 'K/CTC') ?? 0,
        alvoIdeal: 4,
        faixaIdeal: '3% – 5%',
        color: '#34d399',
      },
      {
        ion: 'Acidez (%H+Al/CTC)',
        medido: computeAvg(activeRecords, 'H+Al/CTC') ?? 0,
        alvoIdeal: 25,
        faixaIdeal: '< 30%',
        color: '#fb7185',
      },
    ];
  }, [activeRecords]);

  // Phase 2.2: Small Multiples Depth Gradient (6 independent mini-charts in real units, NO V%/10 hack!)
  const depthSmallMultiples = useMemo(() => {
    let targetRows = clientSoilRecords;
    if (isSingleSample) {
      const sampleBase = activeRecords[0].amostra
        .replace(/\s*\([^)]*\)\s*$/, '')
        .trim()
        .toLowerCase();
      const paired = clientSoilRecords.filter(
        (r) => r.amostra.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase() === sampleBase
      );
      if (paired.length > 0) targetRows = paired;
    }

    const r0_20 = targetRows.filter((r) => r.dae.includes('0 - 20'));
    const r20_40 = targetRows.filter((r) => r.dae.includes('20 - 40'));

    const params = [
      { code: 'pH (CaCl2)', label: 'pH (CaCl₂)', unit: 'un', domainMax: 8 },
      { code: 'V', label: 'Sat. Bases (V%)', unit: '%', domainMax: 100 },
      { code: 'Ca', label: 'Cálcio (Ca²⁺)', unit: 'cmolc/dm³', domainMax: null },
      { code: 'Mg', label: 'Magnésio (Mg²⁺)', unit: 'cmolc/dm³', domainMax: null },
      { code: 'S', label: 'Enxofre (S)', unit: 'mg/dm³', domainMax: null },
      { code: 'M.O', label: 'Matéria Orgânica', unit: 'dag/kg', domainMax: null },
    ];

    return params.map((p) => {
      const v20 = computeAvg(r0_20, p.code);
      const v40 = computeAvg(r20_40, p.code);
      const deltaAbs =
        v20 !== null && v40 !== null ? Number((v40 - v20).toFixed(2)) : null;
      const deltaPct =
        v20 !== null && v40 !== null && Math.abs(v20) > 1e-6
          ? Number((((v40 - v20) / v20) * 100).toFixed(1))
          : null;
      const maxScale =
        p.domainMax ??
        Math.max((v20 ?? 0) * 1.25, (v40 ?? 0) * 1.25, 1);

      return {
        ...p,
        v20,
        v40,
        deltaAbs,
        deltaPct,
        maxScale: Number(maxScale.toFixed(1)),
        chartData: [
          { layer: '0–20 cm', valor: v20 ?? 0, fill: '#10b981' },
          { layer: '20–40 cm', valor: v40 ?? 0, fill: '#06b6d4' },
        ],
      };
    });
  }, [clientSoilRecords, activeRecords, isSingleSample]);

  const ratios = useMemo(
    () => ({
      caMg: computeAvg(activeRecords, 'Ca/Mg'),
      caK: computeAvg(activeRecords, 'Ca/K'),
      mgK: computeAvg(activeRecords, 'Mg/K'),
      ctc: computeAvg(activeRecords, 'CTC'),
      vPct: computeAvg(activeRecords, 'V'),
      mPct: computeAvg(activeRecords, 'm'),
      texturaDominante: activeRecords[0]?.variedade || 'Não Classificada',
    }),
    [activeRecords]
  );

  const cardClass = isDark
    ? 'bg-[#0e1726]/80 border-white/[0.07] text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.04)]';

  return (
    <div className="space-y-6">
      {/* Top Row: Soil Radar (5 cols) + CTC Cation Partition (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className={`xl:col-span-5 p-5 rounded-2xl border flex flex-col ${cardClass}`}>
          <div className="flex items-center gap-2 pb-3 border-b border-current/10">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold">Radar de Equilíbrio Químico do Solo</h3>
              <p className="text-[11px] text-slate-400">
                100% = centro ideal • Teto visual 200% (▲ = saturação; passe o mouse para valor real)
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-[300px] mt-2">
            {soilRadarData.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <RadarChart cx="50%" cy="50%" outerRadius="72%" data={soilRadarData}>
                  <PolarGrid stroke={isDark ? '#1e293b' : '#cbd5e1'} />
                  <PolarAngleAxis
                    dataKey="subject"
                    tick={{ fill: isDark ? '#e2e8f0' : '#1e293b', fontSize: 12, fontWeight: 700 }}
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
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    fill="#10b981"
                    fillOpacity={0.12}
                  />
                  <Radar
                    name="Solo Medido (%)"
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
                          <div className="font-bold text-emerald-400">{d.fullName}</div>
                          <div>
                            Valor Medido: <strong>{formatNumberPtBR(d.rawVal)} {d.unit}</strong>
                          </div>
                          <div className="text-slate-400">
                            Faixa Ideal: {formatNumberPtBR(d.refMin)} – {formatNumberPtBR(d.refMax)} {d.unit}
                          </div>
                          <div className="text-cyan-300 font-semibold">
                            Equilíbrio real: {formatPercentPtBR(d.rawPct, 1)}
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
                Sem dados suficientes de solo para o radar.
              </div>
            )}
          </div>
        </div>

        {/* Right 7 cols: CTC Cation Saturation */}
        <div className={`xl:col-span-7 p-5 rounded-2xl border flex flex-col ${cardClass}`}>
          <div className="flex items-center justify-between pb-3 border-b border-current/10">
            <div className="flex items-center gap-2">
              <PieIcon className="w-4 h-4 text-cyan-400" />
              <div>
                <h3 className="text-sm font-bold">
                  Participação das Bases & Acidez na CTC a pH 7,0 (%)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Ocupação medida vs. alvo agronômico (Ca 45%, Mg 15%, K 4%, H+Al &lt;30%)
                </p>
              </div>
            </div>
            <span className="text-xs font-bold tabular-nums text-emerald-400">
              V% = {formatPercentPtBR(ratios.vPct, 1)}
            </span>
          </div>

          <div className="flex-1 min-h-[280px] mt-3">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart
                data={ctcPartitionData}
                layout="vertical"
                margin={{ top: 8, right: 24, left: 20, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                <XAxis type="number" domain={[0, 75]} unit="%" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="ion"
                  width={135}
                  tick={{ fill: isDark ? '#e2e8f0' : '#334155', fontSize: 11, fontWeight: 600 }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const row = payload[0].payload;
                    return (
                      <div className="rounded-xl border border-white/10 bg-[#070d12]/95 p-3 text-xs text-slate-100 shadow-xl tabular-nums">
                        <div className="font-bold text-emerald-400 mb-1">{row.ion}</div>
                        <div>
                          Medido na CTC: <strong>{formatPercentPtBR(row.medido, 1)}</strong>
                        </div>
                        <div className="text-cyan-300">Faixa ideal: {row.faixaIdeal}</div>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="medido" name="Ocupação Medida (%)" radius={[0, 6, 6, 0]} barSize={20}>
                  {ctcPartitionData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
                <Bar
                  dataKey="alvoIdeal"
                  name="Alvo Ideal (%)"
                  fill="#64748b"
                  fillOpacity={0.35}
                  radius={[0, 6, 6, 0]}
                  barSize={12}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Phase 2.2: Small Multiples Depth Gradient (0-20 cm vs 20-40 cm in real individual scales!) */}
      <div className={`p-5 rounded-2xl border ${cardClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-current/10">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold">
                Gradiente Químico por Profundidade (0–20 cm vs. 20–40 cm)
              </h3>
              <p className="text-[11px] text-slate-400">
                Pequenos múltiplos independentes na unidade real de cada indicador, com variação (Δ) entre camadas
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> 0–20 cm
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-cyan-500" /> 20–40 cm
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {depthSmallMultiples.map((item) => (
            <div
              key={item.code}
              className={`p-4 rounded-xl border ${
                isDark ? 'bg-white/[0.02] border-white/[0.06]' : 'bg-slate-50/70 border-slate-200/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div>
                  <div className="text-xs font-bold">{item.label}</div>
                  <div className="text-[10px] text-slate-400">{item.unit}</div>
                </div>
                {item.deltaAbs !== null && (
                  <span
                    className={`text-[10px] font-bold tabular-nums px-2 py-0.5 rounded-full ${
                      item.deltaAbs >= 0
                        ? 'bg-cyan-500/15 text-cyan-400'
                        : 'bg-rose-500/15 text-[#fb7185]'
                    }`}
                  >
                    Δ {item.deltaAbs >= 0 ? '+' : ''}
                    {formatNumberPtBR(item.deltaAbs)}
                    {item.deltaPct !== null ? ` (${item.deltaPct >= 0 ? '+' : ''}${formatPercentPtBR(item.deltaPct, 0)})` : ''}
                  </span>
                )}
              </div>

              <div className="h-[110px]">
                <ResponsiveContainer width="100%" height={110}>
                  <BarChart
                    data={item.chartData}
                    layout="vertical"
                    margin={{ top: 4, right: 14, left: 4, bottom: 4 }}
                  >
                    <XAxis type="number" domain={[0, item.maxScale]} hide />
                    <YAxis
                      type="category"
                      dataKey="layer"
                      width={62}
                      tick={{ fill: '#94a3b8', fontSize: 10 }}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="rounded-lg border border-white/10 bg-[#070d12]/95 px-2.5 py-1.5 text-xs text-slate-100 tabular-nums">
                            {d.layer}: <strong>{formatNumberPtBR(d.valor)} {item.unit}</strong>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="valor" radius={[0, 5, 5, 0]} barSize={16}>
                      {item.chartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-slate-400">
                <span>
                  0–20: <strong className="text-emerald-400">{formatNumberPtBR(item.v20)}</strong>
                </span>
                <span>
                  20–40: <strong className="text-cyan-400">{formatNumberPtBR(item.v40)}</strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Row: Phase 1.1 Granulometry (100% Closed) + Stoichiometric Cation Ratios */}
      <div className={`p-5 rounded-2xl border ${cardClass}`}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold">Granulometria (Fechamento 100%)</h3>
              </div>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-semibold">
                {ratios.texturaDominante}
              </span>
            </div>

            {granSummary.valid &&
            granSummary.argila !== null &&
            granSummary.silte !== null &&
            granSummary.areia !== null ? (
              <>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-400">
                    Base: {granSummary.validCount} amostras completas (fechamento{' '}
                    {formatPercentPtBR(
                      granSummary.argila + granSummary.silte + granSummary.areia,
                      1
                    )}
                    )
                  </span>
                  <span className="font-semibold">
                    Argila {formatPercentPtBR(granSummary.argila, 1)} • Silte{' '}
                    {formatPercentPtBR(granSummary.silte, 1)} • Areia{' '}
                    {formatPercentPtBR(granSummary.areia, 1)}
                  </span>
                </div>
                <div className="h-4 w-full rounded-full overflow-hidden flex border border-current/10">
                  <div style={{ width: `${granSummary.argila}%` }} className="bg-emerald-500 h-full" />
                  <div style={{ width: `${granSummary.silte}%` }} className="bg-cyan-400 h-full" />
                  <div style={{ width: `${granSummary.areia}%` }} className="bg-amber-400/85 h-full" />
                </div>
                {granSummary.closureWarning && (
                  <div className="flex items-center gap-1.5 text-[11px] text-amber-400">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Aviso de auditoria: fechamento bruto divergiu mais de 5% de 100% em{' '}
                      {granSummary.warningCount} amostra(s); normalizado proporcionalmente.
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="text-xs text-slate-400 py-2">
                Nenhuma amostra deste grupo possui as 3 frações granulométricas completas (Argila,
                Silte e Areia). Amostras incompletas foram descartadas para evitar distorção.
              </div>
            )}
          </div>

          <div className="lg:col-span-6 grid grid-cols-3 gap-3 tabular-nums">
            {[
              { label: 'Rel. Ca/Mg', val: ratios.caMg, ideal: '3,0 – 5,0', color: 'text-emerald-400' },
              { label: 'Rel. Ca/K', val: ratios.caK, ideal: '10 – 25', color: 'text-cyan-400' },
              { label: 'Rel. Mg/K', val: ratios.mgK, ideal: '3,0 – 10', color: 'text-emerald-300' },
            ].map((r) => (
              <div
                key={r.label}
                className={`p-3 rounded-xl border ${
                  isDark ? 'bg-white/[0.025] border-white/[0.06]' : 'bg-slate-50 border-slate-200/80'
                }`}
              >
                <div className="text-[10px] text-slate-400 uppercase font-semibold">{r.label}</div>
                <div className={`text-lg font-extrabold mt-0.5 ${r.color}`}>
                  {formatNumberPtBR(r.val)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Ideal: {r.ideal}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
