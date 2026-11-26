// Analytical chemistry utilities: Granulometry closure, meq/L ionic balance, electroneutrality & SAR/RAS

export interface GranulometryResult {
  argila: number | null;
  silte: number | null;
  areia: number | null;
  valid: boolean;
  closureWarning: boolean;
  rawSumPercent: number | null;
}

/**
 * Phase 1.1: Granulometry normalization & closure
 * - Discards rows where any of the 3 fractions is null or negative.
 * - Converts g/kg -> % when argila + silte + areia > 150.
 * - Flags closureWarning if raw sum diverges > 5% from 100%.
 * - Proportionally closes valid samples so argila + silte + areia === 100.0% (±0.1).
 */
export function normalizeGranulometrySample(
  rawArgila: number | null | undefined,
  rawSilte: number | null | undefined,
  rawAreia: number | null | undefined
): GranulometryResult {
  if (
    rawArgila === null ||
    rawArgila === undefined ||
    rawSilte === null ||
    rawSilte === undefined ||
    rawAreia === null ||
    rawAreia === undefined ||
    !Number.isFinite(rawArgila) ||
    !Number.isFinite(rawSilte) ||
    !Number.isFinite(rawAreia) ||
    rawArgila < 0 ||
    rawSilte < 0 ||
    rawAreia < 0
  ) {
    return {
      argila: null,
      silte: null,
      areia: null,
      valid: false,
      closureWarning: false,
      rawSumPercent: null,
    };
  }

  const rawSum = rawArgila + rawSilte + rawAreia;
  if (rawSum <= 0) {
    return {
      argila: null,
      silte: null,
      areia: null,
      valid: false,
      closureWarning: true,
      rawSumPercent: 0,
    };
  }

  const divisor = rawSum > 150 ? 10 : 1;
  const aPct = rawArgila / divisor;
  const sPct = rawSilte / divisor;
  const rPct = rawAreia / divisor;
  const sumPct = aPct + sPct + rPct;

  const closureWarning = Math.abs(sumPct - 100) > 5;

  // Proportional closure so a + s + r === 100.0
  const argNorm = Number(((aPct / sumPct) * 100).toFixed(1));
  const silNorm = Number(((sPct / sumPct) * 100).toFixed(1));
  const areNorm = Number((100 - argNorm - silNorm).toFixed(1));

  return {
    argila: argNorm,
    silte: silNorm,
    areia: areNorm,
    valid: true,
    closureWarning,
    rawSumPercent: Number(sumPct.toFixed(1)),
  };
}

/**
 * Aggregates granulometry across a group of valid samples with guaranteed 100% closure (±0.1).
 */
export function aggregateGranulometry(
  samples: Array<{
    argila: number | null;
    silte: number | null;
    areia: number | null;
    valid: boolean;
    closureWarning?: boolean;
  }>
): GranulometryResult & { validCount: number; warningCount: number } {
  const validRows = samples.filter(
    (s) =>
      s.valid &&
      s.argila !== null &&
      s.silte !== null &&
      s.areia !== null &&
      Number.isFinite(s.argila) &&
      Number.isFinite(s.silte) &&
      Number.isFinite(s.areia)
  );

  const warningCount = samples.filter((s) => s.closureWarning).length;

  if (validRows.length === 0) {
    return {
      argila: null,
      silte: null,
      areia: null,
      valid: false,
      closureWarning: warningCount > 0,
      rawSumPercent: null,
      validCount: 0,
      warningCount,
    };
  }

  const meanA = validRows.reduce((acc, r) => acc + (r.argila as number), 0) / validRows.length;
  const meanS = validRows.reduce((acc, r) => acc + (r.silte as number), 0) / validRows.length;
  const meanR = validRows.reduce((acc, r) => acc + (r.areia as number), 0) / validRows.length;
  const sum = meanA + meanS + meanR;

  if (sum <= 0) {
    return {
      argila: null,
      silte: null,
      areia: null,
      valid: false,
      closureWarning: true,
      rawSumPercent: 0,
      validCount: 0,
      warningCount,
    };
  }

  const argNorm = Number(((meanA / sum) * 100).toFixed(1));
  const silNorm = Number(((meanS / sum) * 100).toFixed(1));
  const areNorm = Number((100 - argNorm - silNorm).toFixed(1));

  return {
    argila: argNorm,
    silte: silNorm,
    areia: areNorm,
    valid: true,
    closureWarning: Math.abs(sum - 100) > 5 || warningCount > 0,
    rawSumPercent: Number(sum.toFixed(1)),
    validCount: validRows.length,
    warningCount,
  };
}

/**
 * Phase 1.2: Standardize M.O. to dag/kg (= %).
 * In SOLOECIA_BI fSolo, M.O. is stored in g/dm³ (range ~2.7–23.2 g/dm³), while dElementoSoloRef uses dag/kg (1.6–3.0).
 * Dividing g/dm³ by 10 converts cleanly to dag/kg.
 */
export function normalizeOrganicMatterToDagKg(rawMO: number | null | undefined): number | null {
  if (rawMO === null || rawMO === undefined || !Number.isFinite(rawMO) || rawMO < 0) {
    return null;
  }
  return Number((rawMO / 10).toFixed(2));
}

// Phase 2.3: Soil Solution Ionic Balance in meq/L, Electroneutrality Error & SAR (RAS)
export const ION_CONVERSION_FACTORS: Record<
  string,
  { valence: number; molarMass: number; charge: 'cation' | 'anion'; label: string }
> = {
  'K1+': { valence: 1, molarMass: 39.1, charge: 'cation', label: 'Potássio (K⁺)' },
  'Ca2+': { valence: 2, molarMass: 40.08, charge: 'cation', label: 'Cálcio (Ca²⁺)' },
  'Mg2+': { valence: 2, molarMass: 24.31, charge: 'cation', label: 'Magnésio (Mg²⁺)' },
  'Na1+': { valence: 1, molarMass: 22.99, charge: 'cation', label: 'Sódio (Na⁺)' },
  NO3: { valence: 1, molarMass: 62.0, charge: 'anion', label: 'Nitrato (NO₃⁻)' },
  SO4: { valence: 2, molarMass: 96.06, charge: 'anion', label: 'Sulfato (SO₄²⁻)' },
  H2PO4: { valence: 1, molarMass: 96.99, charge: 'anion', label: 'Fosfato (H₂PO₄⁻)' },
  'Cl 1-': { valence: 1, molarMass: 35.45, charge: 'anion', label: 'Cloreto (Cl⁻)' },
  'HCO3-': { valence: 1, molarMass: 61.02, charge: 'anion', label: 'Bicarbonato (HCO₃⁻)' },
};

export function mgLToMeqL(ionCode: string, mgL: number | null | undefined): number | null {
  if (mgL === null || mgL === undefined || !Number.isFinite(mgL) || mgL < 0) return null;
  const factor = ION_CONVERSION_FACTORS[ionCode];
  if (!factor) return null;
  return Number(((mgL * factor.valence) / factor.molarMass).toFixed(3));
}

export interface IonicBalanceSummary {
  ions: Array<{
    code: string;
    label: string;
    charge: 'cation' | 'anion';
    mgL: number;
    meqL: number;
  }>;
  sumCationsMeq: number;
  sumAnionsMeq: number;
  electroneutralityErrorPct: number | null;
  electroneutralityAlert: boolean;
  ras: number | null;
}

export function computeIonicBalance(metrics: Record<string, number | null | undefined>): IonicBalanceSummary {
  const ions: IonicBalanceSummary['ions'] = [];
  let sumCationsMeq = 0;
  let sumAnionsMeq = 0;

  for (const [code, meta] of Object.entries(ION_CONVERSION_FACTORS)) {
    const raw = metrics[code];
    if (raw === null || raw === undefined || !Number.isFinite(raw)) continue;
    const meq = mgLToMeqL(code, raw) ?? 0;
    ions.push({
      code,
      label: meta.label,
      charge: meta.charge,
      mgL: Number(raw.toFixed(2)),
      meqL: meq,
    });
    if (meta.charge === 'cation') sumCationsMeq += meq;
    else sumAnionsMeq += meq;
  }

  sumCationsMeq = Number(sumCationsMeq.toFixed(3));
  sumAnionsMeq = Number(sumAnionsMeq.toFixed(3));

  const denom = sumCationsMeq + sumAnionsMeq;
  const electroneutralityErrorPct =
    denom > 0 ? Number((((sumCationsMeq - sumAnionsMeq) / denom) * 100).toFixed(1)) : null;

  const naMeq = mgLToMeqL('Na1+', metrics['Na1+']);
  const caMeq = mgLToMeqL('Ca2+', metrics['Ca2+']) ?? 0;
  const mgMeq = mgLToMeqL('Mg2+', metrics['Mg2+']) ?? 0;
  const caMgHalf = (caMeq + mgMeq) / 2;
  const ras =
    naMeq !== null && caMgHalf > 0 ? Number((naMeq / Math.sqrt(caMgHalf)).toFixed(2)) : null;

  return {
    ions,
    sumCationsMeq,
    sumAnionsMeq,
    electroneutralityErrorPct,
    electroneutralityAlert:
      electroneutralityErrorPct !== null && Math.abs(electroneutralityErrorPct) > 10,
    ras,
  };
}

/**
 * Phase 2.4: Group statistical metrics (n, min, max, CV%, count below min)
 */
export function computeGroupStats(values: number[], refMin: number | null, ruleType: string = 'range') {
  const valid = values.filter((v) => Number.isFinite(v));
  const n = valid.length;
  if (n === 0) {
    return {
      mean: null,
      minVal: null,
      maxVal: null,
      cvPercent: null,
      belowMinCount: 0,
      belowMinTotal: 0,
    };
  }
  const mean = valid.reduce((a, b) => a + b, 0) / n;
  const minVal = Math.min(...valid);
  const maxVal = Math.max(...valid);

  let cvPercent: number | null = null;
  if (n >= 2 && Math.abs(mean) > 1e-9) {
    const variance = valid.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1);
    cvPercent = Number(((Math.sqrt(variance) / Math.abs(mean)) * 100).toFixed(1));
  }

  const belowMinCount =
    ruleType !== 'upper_bound_only' && refMin !== null
      ? valid.filter((v) => v < refMin).length
      : 0;

  return {
    mean: Number(mean.toFixed(2)),
    minVal: Number(minVal.toFixed(2)),
    maxVal: Number(maxVal.toFixed(2)),
    cvPercent,
    belowMinCount,
    belowMinTotal: n,
  };
}
