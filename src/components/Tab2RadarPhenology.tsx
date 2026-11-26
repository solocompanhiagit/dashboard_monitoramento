import React, { useMemo, useState } from 'react';
import {
  Area,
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
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BarChart2,
  ChevronDown,
  ChevronUp,
  Compass,
  Sprout,
} from 'lucide-react';
import {
  DatabaseStarSchema,
  FilterState,
  NutrientEvaluation,
} from '../types/schema';
import { formatNumberPtBR, formatPercentPtBR, safeDivide } from '../utils/formatters';
import {
  getReferenceBounds,
  getStageOrderScore,
  isValidPhenologicalStage,
  SOJA_CANONICAL_STAGES,
  TISSUE_ELEMENTS,
} from '../utils/referenceEngine';
import { MatrixSampleItem } from './Tab4SampleMatrix';

interface Tab2RadarPhenologyProps {
  db: DatabaseStarSchema;
  filters: FilterState;
  evaluations: NutrientEvaluation[];
  groupEvaluations: NutrientEvaluation[];
  groupRecords: MatrixSampleItem[];
  activeRecords: MatrixSampleItem[];
  isDark: boolean;
}

export const Tab2RadarPhenology: React.FC<Tab2RadarPhenologyProps> = ({
  db,
  filters,
  evaluations,
  groupEvaluations,
  groupRecords,
  activeRecords,
  isDark,
}) => {
  const isSingleSample = filters.amostraMode !== 'GROUP_AVG' && activeRecords.length === 1;
  const inspectedSample = isSingleSample ? activeRecords[0] : null;

  const availableElements = TISSUE_ELEMENTS;
  const [selectedElement, setSelectedElement] = useState<string>('N');
  const [showStagesGuide, setShowStagesGuide] = useState<boolean>(false);
  const [connectGaps, setConnectGaps] = useState<boolean>(false);
  const [singleSampleView, setSingleSampleView] = useState<'DEVIATION' | 'PROPERTY_CURVE'>('DEVIATION');

  const activeElementCode = useMemo(() => {
    if (availableElements.some((e) => e.code === selectedElement)) return selectedElement;
    return availableElements[0]?.code || 'N';
  }, [availableElements, selectedElement]);

  const activeElementMeta = useMemo(
    () => availableElements.find((e) => e.code === activeElementCode) || availableElements[0],
    [availableElements, activeElementCode]
  );

  // Phase 2.4: Radar with unclipped real % in tooltip & ▲ saturation marker
  const radarData = useMemo(() => {
    return evaluations
      .filter((e) => e.radarNormalized !== null && e.refMin !== null && e.refMax !== null)
      .map((e) => {
        const groupItem = groupEvaluations.find((g) => g.code === e.code);
        return {
          subject: e.isRadarClipped ? `${e.code}▲` : e.code,
          code: e.code,
          fullName: e.name,
          unit: e.unit,
          measuredPct: e.radarNormalized ?? 0,
          rawPct: e.rawRadarPercent ?? e.radarNormalized ?? 0,
          isClipped: e.isRadarClipped,
          groupPct: groupItem?.radarNormalized ?? 100,
          idealCenterPct: 100,
          rawVal: e.value,
          groupRawVal: groupItem?.value ?? null,
          refMin: e.refMin,
          refMax: e.refMax,
        };
      });
  }, [evaluations, groupEvaluations]);

  // Phase 1.4: Phenological Curve — strict taxonomy filtering + explicit null gaps (NEVER 0!)
  const { curveData, validStageCount, rejectedStageCount } = useMemo(() => {
    const byStage = new Map<string, { sum: number; count: number }>();
    let rejected = 0;

    for (const rec of groupRecords) {
      const stage = (rec.dae || '').trim().toUpperCase();
      if (!isValidPhenologicalStage(filters.cultura, stage)) {
        if (stage && stage !== 'NÃO INF.') rejected += 1;
        continue;
      }
      const val = rec.nutrients[activeElementCode];
      if (val === null || val === undefined || !Number.isFinite(val)) continue;

      const cur = byStage.get(stage) || { sum: 0, count: 0 };
      cur.sum += val;
      cur.count += 1;
      byStage.set(stage, cur);
    }

    const presentStages = [...byStage.keys()].sort(
      (a, b) => getStageOrderScore(a) - getStageOrderScore(b)
    );

    if (presentStages.length === 0) {
      return { curveData: [], validStageCount: 0, rejectedStageCount: rejected };
    }

    // For Soja/Feijão, build continuous canonical axis between first and last observed stage,
    // inserting medido: null on missing intermediate stages (e.g., R5.1 -> R5.2 null -> R5.5)
    let axisStages = presentStages;
    const isSojaLike = !filters.cultura.toLowerCase().includes('algod');
    if (isSojaLike && presentStages.length >= 2) {
      const firstIdx = SOJA_CANONICAL_STAGES.indexOf(presentStages[0]);
      const lastIdx = SOJA_CANONICAL_STAGES.indexOf(presentStages[presentStages.length - 1]);
      if (firstIdx >= 0 && lastIdx > firstIdx) {
        const spanned = SOJA_CANONICAL_STAGES.slice(firstIdx, lastIdx + 1);
        // Keep observed stages + any missing intermediate R5.x / R1..R6 stages so gaps show explicitly as null
        axisStages = spanned.filter(
          (st) =>
            byStage.has(st) ||
            (st.startsWith('R5.') && presentStages.some((p) => p.startsWith('R5.'))) ||
            (/^R[1-6]$/.test(st) && presentStages.some((p) => /^R[1-6]/.test(p)))
        );
      }
    }

    const hasRealRain = db.fChuvas.length > 0;
    const data = axisStages.map((stage, idx) => {
      const item = byStage.get(stage);
      const medido = item ? Number((item.sum / item.count).toFixed(2)) : null;
      const bounds = getReferenceBounds(
        db,
        filters.tipoAnalise,
        filters.cultura,
        stage,
        activeElementCode
      );
      const mmChuva = hasRealRain ? db.fChuvas[idx % db.fChuvas.length]?.MM_CHUVA ?? null : null;

      return {
        stage,
        medido,
        amostras: item?.count ?? 0,
        refMin: bounds.min ?? null,
        refMax: bounds.max ?? null,
        mmChuva,
      };
    });

    return {
      curveData: data,
      validStageCount: presentStages.length,
      rejectedStageCount: rejected,
    };
  }, [groupRecords, activeElementCode, db, filters.tipoAnalise, filters.cultura]);

  const hasMultiStageCurve = validStageCount >= 2;

  const sampleDeviationData = useMemo(() => {
    return evaluations
      .filter((e) => e.value !== null && e.refMid !== null)
      .map((e) => {
        const gItem = groupEvaluations.find((g) => g.code === e.code);
        const rawPct = safeDivide((e.value ?? 0) * 100, e.refMid, 100) ?? 100;
        const pctVsGroup =
          gItem?.value && gItem.value > 0
            ? safeDivide(((e.value ?? 0) - gItem.value) * 100, gItem.value, 0) ?? 0
            : 0;
        return {
          code: e.code,
          name: e.name,
          unit: e.unit,
          pctOfIdeal: Math.min(200, Number(rawPct.toFixed(1))),
          rawPct: Number(rawPct.toFixed(1)),
          pctVsGroup: Number(pctVsGroup.toFixed(1)),
          rawVal: e.value,
          groupVal: gItem?.value ?? null,
          color:
            e.status === 'LOW' ? '#fb7185' : e.status === 'HIGH' ? '#22d3ee' : '#10b981',
        };
      });
  }, [evaluations, groupEvaluations]);

  const talhaoComparisonData = useMemo(() => {
    const activeBounds = getReferenceBounds(
      db,
      filters.tipoAnalise,
      filters.cultura,
      filters.dae !== 'TODOS' ? filters.dae : 'R1',
      activeElementCode
    );
    return groupRecords
      .filter(
        (r) => r.nutrients[activeElementCode] !== null && r.nutrients[activeElementCode] !== undefined
      )
      .slice(0, 18)
      .map((r) => {
        const val = r.nutrients[activeElementCode] ?? 0;
        let color = '#10b981';
        if (activeBounds.min !== null && val < activeBounds.min) color = '#fb7185';
        else if (activeBounds.max !== null && val > activeBounds.max) color = '#22d3ee';
        return {
          label: `${r.amostra} (#${r.idAnalise})`,
          valor: val,
          refMin: activeBounds.min,
          refMax: activeBounds.max,
          color,
        };
      });
  }, [groupRecords, activeElementCode, db, filters.tipoAnalise, filters.cultura, filters.dae]);

  const cropStages = useMemo(() => {
    const cleanCult = filters.cultura.toLowerCase();
    const matched = db.dEstagios.filter((e) => e.NOME_CULTURA.toLowerCase().includes(cleanCult));
    return matched.length > 0 ? matched : db.dEstagios;
  }, [db.dEstagios, filters.cultura]);

  const cardClass = isDark
    ? 'bg-[#0e1726]/80 border-white/[0.07] text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.04)]';

  const inspectedSampleStageVal =
    inspectedSample && inspectedSample.nutrients[activeElementCode] !== null
      ? inspectedSample.nutrients[activeElementCode]
      : null;
  const inspectedSampleInCurve =
    inspectedSample && curveData.some((c) => c.stage === inspectedSample.dae);

  const showDeviationBars =
    isSingleSample && (!hasMultiStageCurve || singleSampleView === 'DEVIATION');

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left 5 cols: Nutritional Balance Radar */}
        <div className={`xl:col-span-5 p-5 rounded-2xl border flex flex-col ${cardClass}`}>
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-current/10">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
                <Compass className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold">Radar de Equilíbrio Nutricional</h2>
                <p className="text-xs text-slate-400">
                  100% = centro ideal • Teto visual 200% (▲ indica saturação; valor real no tooltip)
                </p>
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-[330px] mt-3">
            {radarData.length > 0 ? (
              <ResponsiveContainer width="100%" height={330}>
                <RadarChart cx="50%" cy="50%" outerRadius="72%" data={radarData}>
                  <PolarGrid stroke={isDark ? '#1e293b' : '#cbd5e1'} />
                  <PolarAngleAxis
                    dataKey="subject"
                    tick={{ fill: isDark ? '#e2e8f0' : '#1e293b', fontSize: 12, fontWeight: 700 }}
                  />
                  <PolarRadiusAxis
                    angle={30}
                    domain={[0, 200]}
                    tickCount={5}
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
                    fillOpacity={0.1}
                  />
                  {isSingleSample && (
                    <Radar
                      name="Média do Grupo (%)"
                      dataKey="groupPct"
                      stroke="#94a3b8"
                      strokeWidth={1.5}
                      strokeDasharray="2 2"
                      fill="#94a3b8"
                      fillOpacity={0.08}
                    />
                  )}
                  <Radar
                    name={isSingleSample ? `Amostra ${inspectedSample?.amostra}` : 'Leitura Medida (%)'}
                    dataKey="measuredPct"
                    stroke="#06b6d4"
                    strokeWidth={2.5}
                    fill="#06b6d4"
                    fillOpacity={0.32}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="rounded-xl border border-white/10 bg-[#070d12]/95 p-3 text-xs text-slate-100 shadow-xl tabular-nums space-y-1">
                          <div className="font-bold text-emerald-400">
                            {d.fullName} ({d.code})
                          </div>
                          <div>
                            Valor Medido:{' '}
                            <strong className="text-white">
                              {formatNumberPtBR(d.rawVal)} {d.unit}
                            </strong>
                          </div>
                          {isSingleSample && d.groupRawVal !== null && (
                            <div className="text-slate-300">
                              Média do Grupo: {formatNumberPtBR(d.groupRawVal)} {d.unit}
                            </div>
                          )}
                          <div className="text-slate-400">
                            Faixa Ideal: {formatNumberPtBR(d.refMin)} – {formatNumberPtBR(d.refMax)}{' '}
                            {d.unit}
                          </div>
                          <div className="pt-1 border-t border-slate-800 text-cyan-300 font-semibold">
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
                Sem faixas de referência cadastradas para os parâmetros atuais.
              </div>
            )}
          </div>
        </div>

        {/* Right 7 cols: Smart Context Chart */}
        <div className={`xl:col-span-7 p-5 rounded-2xl border flex flex-col ${cardClass}`}>
          {showDeviationBars ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-current/10">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400">
                    <BarChart2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold">
                      Diagnóstico Pontual ({inspectedSample?.amostra} • {inspectedSample?.dae})
                    </h2>
                    <p className="text-xs text-slate-400">
                      Desempenho relativo ao centro ideal (100%) e comparação com a média da fazenda
                    </p>
                  </div>
                </div>

                {hasMultiStageCurve && (
                  <button
                    onClick={() => setSingleSampleView('PROPERTY_CURVE')}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 transition cursor-pointer shrink-0"
                  >
                    Ver Posição na Curva →
                  </button>
                )}
              </div>

              <div className="flex-1 min-h-[330px] mt-4">
                <ResponsiveContainer width="100%" height={330}>
                  <BarChart data={sampleDeviationData} margin={{ top: 12, right: 20, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                    <XAxis
                      dataKey="code"
                      tick={{ fill: isDark ? '#e2e8f0' : '#334155', fontSize: 12, fontWeight: 700 }}
                    />
                    <YAxis domain={[0, 200]} unit="%" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <ReferenceLine y={100} stroke="#10b981" strokeDasharray="4 4" />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="rounded-xl border border-white/10 bg-[#070d12]/95 p-3 text-xs text-slate-100 shadow-xl tabular-nums space-y-1">
                            <div className="font-bold text-emerald-400">
                              {d.name} ({d.code})
                            </div>
                            <div>
                              Amostra: <strong>{formatNumberPtBR(d.rawVal)} {d.unit}</strong>
                            </div>
                            {d.groupVal !== null && (
                              <div>
                                Média do Grupo: {formatNumberPtBR(d.groupVal)} {d.unit} (
                                {d.pctVsGroup >= 0 ? '+' : ''}
                                {formatPercentPtBR(d.pctVsGroup, 1)})
                              </div>
                            )}
                            <div className="text-cyan-300 font-semibold">
                              Índice real: {formatPercentPtBR(d.rawPct, 1)}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="pctOfIdeal" name="% do Centro Ideal" radius={[6, 6, 0, 0]} barSize={28}>
                      {sampleDeviationData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          ) : !hasMultiStageCurve ? (
            <>
              <div className="flex items-center gap-2 pb-3 border-b border-current/10">
                <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400">
                  <BarChart2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold">
                    Comparativo entre Amostras — {activeElementMeta?.name} ({activeElementMeta?.unit})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Menos de 2 estágios fenológicos válidos neste filtro; exibindo variação espacial entre talhões
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto py-3">
                {availableElements.map((el) => (
                  <button
                    key={el.code}
                    onClick={() => setSelectedElement(el.code)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                      el.code === activeElementCode
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : isDark
                        ? 'bg-[#070d12] text-slate-300 border-white/10'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {el.code}
                  </button>
                ))}
              </div>

              <div className="flex-1 min-h-[280px]">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={talhaoComparisonData} margin={{ top: 10, right: 16, left: 0, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                    <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={58} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    {talhaoComparisonData[0]?.refMin !== null && (
                      <ReferenceLine y={talhaoComparisonData[0].refMin as number} stroke="#fb7185" strokeDasharray="4 4" />
                    )}
                    {talhaoComparisonData[0]?.refMax !== null && (
                      <ReferenceLine y={talhaoComparisonData[0].refMax as number} stroke="#10b981" strokeDasharray="4 4" />
                    )}
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="rounded-xl border border-white/10 bg-[#070d12]/95 p-3 text-xs text-slate-100 tabular-nums">
                            <div className="font-bold text-emerald-400">{d.label}</div>
                            <div>
                              {activeElementCode}: <strong>{formatNumberPtBR(d.valor)} {activeElementMeta?.unit}</strong>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="valor" radius={[4, 4, 0, 0]} barSize={22}>
                      {talhaoComparisonData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-current/10">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold">
                      {isSingleSample
                        ? `Posição de ${inspectedSample?.amostra} na Curva (${activeElementMeta?.name})`
                        : `Curva Fenológica — ${activeElementMeta?.name} (${activeElementMeta?.unit})`}
                    </h2>
                    <p className="text-xs text-slate-400">
                      Estágios oficiais ordenados • Lacunas sem coleta preservadas como nulas
                      {rejectedStageCount > 0 ? ` (${rejectedStageCount} rótulo(s) fora da taxonomia filtrados)` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConnectGaps((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                      connectGaps
                        ? 'bg-cyan-500/15 text-cyan-400 border-cyan-500/35'
                        : isDark
                        ? 'bg-white/[0.03] text-slate-400 border-white/10'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {connectGaps ? 'Interpolar lacunas: Sim' : 'Lacunas explícitas (null)'}
                  </button>

                  {isSingleSample && (
                    <button
                      onClick={() => setSingleSampleView('DEVIATION')}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 cursor-pointer"
                    >
                      ← Desvio
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto py-3">
                {availableElements.map((el) => (
                  <button
                    key={el.code}
                    onClick={() => setSelectedElement(el.code)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition border cursor-pointer whitespace-nowrap ${
                      el.code === activeElementCode
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : isDark
                        ? 'bg-[#070d12] text-slate-300 border-white/10 hover:border-emerald-500/40'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {el.code}
                  </button>
                ))}
              </div>

              <div className="flex-1 min-h-[290px]">
                <ResponsiveContainer width="100%" height={290}>
                  <ComposedChart data={curveData} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                    <XAxis
                      dataKey="stage"
                      tick={{ fill: isDark ? '#cbd5e1' : '#334155', fontSize: 12, fontWeight: 600 }}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      unit={` ${activeElementMeta?.unit || ''}`}
                    />
                    {db.fChuvas.length > 0 && (
                      <YAxis yAxisId="right" orientation="right" tick={{ fill: '#38bdf8', fontSize: 11 }} unit=" mm" />
                    )}
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload || !payload.length) return null;
                        const row = payload[0].payload;
                        return (
                          <div className="rounded-xl border border-white/10 bg-[#070d12]/95 p-3 text-xs text-slate-100 shadow-xl tabular-nums space-y-1">
                            <div className="font-bold text-emerald-400">
                              Estágio: {label} ({row.amostras} leituras)
                            </div>
                            <div>
                              Média ({activeElementCode}):{' '}
                              <strong className="text-white">
                                {row.medido !== null
                                  ? `${formatNumberPtBR(row.medido)} ${activeElementMeta?.unit}`
                                  : 'Sem coleta (null)'}
                              </strong>
                            </div>
                            <div>
                              Faixa Ideal:{' '}
                              <span className="text-emerald-300">
                                {formatNumberPtBR(row.refMin)} – {formatNumberPtBR(row.refMax)}{' '}
                                {activeElementMeta?.unit}
                              </span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />

                    {db.fChuvas.length > 0 && (
                      <Bar
                        yAxisId="right"
                        dataKey="mmChuva"
                        name="Precipitação (mm)"
                        fill="#06b6d4"
                        fillOpacity={0.25}
                        barSize={24}
                        radius={[4, 4, 0, 0]}
                      />
                    )}

                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="refMax"
                      name="REF_MAX"
                      stroke="#10b981"
                      strokeDasharray="3 3"
                      fill="#10b981"
                      fillOpacity={0.12}
                      connectNulls
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="refMin"
                      name="REF_MIN"
                      stroke="#fb7185"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      dot={false}
                      connectNulls
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="medido"
                      name={`Teor Medido (${activeElementCode})`}
                      stroke="#22d3ee"
                      strokeWidth={3}
                      connectNulls={connectGaps}
                      strokeDasharray={connectGaps ? '5 3' : undefined}
                      dot={{ r: 5, fill: '#22d3ee', strokeWidth: 2, stroke: '#070d12' }}
                      activeDot={{ r: 7 }}
                    />
                    {isSingleSample && inspectedSampleInCurve && inspectedSampleStageVal !== null && (
                      <ReferenceDot
                        yAxisId="left"
                        x={inspectedSample!.dae}
                        y={inspectedSampleStageVal}
                        r={8}
                        fill="#fb7185"
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Collapsible Phenological Reference Guide */}
      <div className={`rounded-2xl border overflow-hidden ${cardClass}`}>
        <button
          onClick={() => setShowStagesGuide((v) => !v)}
          className="w-full px-5 py-3 flex items-center justify-between text-xs font-semibold hover:bg-white/[0.02] transition cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Sprout className="w-4 h-4 text-emerald-400" />
            <span>
              Guia de Estágios Fenológicos ({filters.cultura} • {cropStages.length} estágios)
            </span>
          </span>
          {showStagesGuide ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showStagesGuide && (
          <div className="px-5 pb-4 pt-1 border-t border-current/10">
            <div className="max-h-56 overflow-y-auto rounded-xl border border-current/10">
              <table className="w-full text-left text-xs">
                <thead className={isDark ? 'bg-[#070d12] text-slate-400' : 'bg-slate-100 text-slate-600'}>
                  <tr>
                    <th className="py-2 px-3 font-semibold">Fase</th>
                    <th className="py-2 px-3 font-semibold">Estágio Fenológico</th>
                    <th className="py-2 px-3 font-semibold text-right">DAE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-current/10">
                  {cropStages.map((st) => (
                    <tr key={st.ID_ESTAGIO}>
                      <td className="py-2 px-3 text-slate-400">{st.FASE}</td>
                      <td className="py-2 px-3 font-medium">{st.ESTAGIOS}</td>
                      <td className="py-2 px-3 text-right tabular-nums text-slate-400">
                        {st.DIAS !== null ? `${st.DIAS} dias` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
