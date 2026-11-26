import {
  AnalysisType,
  DatabaseStarSchema,
  NutrientEvaluation,
  NutrientStatus,
  RuleType,
} from '../types/schema';
import { computeGroupStats } from './chemistry';
import { safeDivide } from './formatters';

export interface ElementMetadata {
  code: string;
  name: string;
  unit: string;
  group: 'MACRO' | 'MICRO' | 'COMPLEMENTAR';
  ruleType: RuleType;
  agronomicRole: string;
}

export const TISSUE_ELEMENTS: ElementMetadata[] = [
  {
    code: 'N',
    name: 'Nitrogênio',
    unit: 'g/kg',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Síntese proteica, clorofila e vigor vegetativo.',
  },
  {
    code: 'P',
    name: 'Fósforo',
    unit: 'g/kg',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Transferência de energia (ATP), enraizamento e pegamento floral.',
  },
  {
    code: 'K',
    name: 'Potássio',
    unit: 'g/kg',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Regulação osmótica, translocação de fotoassimilados e enchimento de grãos.',
  },
  {
    code: 'Ca',
    name: 'Cálcio',
    unit: 'g/kg',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Estrutura de parede celular, crescimento radicular e integridade de tecidos.',
  },
  {
    code: 'Mg',
    name: 'Magnésio',
    unit: 'g/kg',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Átomo central da clorofila e ativação enzimática da fotossíntese.',
  },
  {
    code: 'S',
    name: 'Enxofre',
    unit: 'g/kg',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Aminoácidos sulfurados, nodulação (FBN) e síntese proteica.',
  },
  {
    code: 'B',
    name: 'Boro',
    unit: 'mg/kg',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Germinação do tubo polínico, fecundação floral e transporte de açúcares.',
  },
  {
    code: 'Cu',
    name: 'Cobre',
    unit: 'mg/kg',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Lignificação celular, cadeia de transporte de elétrons e resistência a patógenos.',
  },
  {
    code: 'Fe',
    name: 'Ferro',
    unit: 'mg/kg',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Biossíntese de clorofila, ferredoxina e respiração celular.',
  },
  {
    code: 'Mn',
    name: 'Manganês',
    unit: 'mg/kg',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Fotólise da água (Fotossistema II) e síntese de lignina/fenóis.',
  },
  {
    code: 'Zn',
    name: 'Zinco',
    unit: 'mg/kg',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Síntese de auxinas (AIA), alongamento de entrenós e metabolismo de RNA.',
  },
];

export const SOLO_ELEMENTS: ElementMetadata[] = [
  {
    code: 'pH (CaCl2)',
    name: 'pH (CaCl₂)',
    unit: 'un',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Acidez ativa e disponibilidade química de macro e micronutrientes.',
  },
  {
    code: 'P(mel)',
    name: 'Fósforo (Mehlich)',
    unit: 'mg/dm³',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Reserva lábil de fósforo ajustada ao tampão de argila do solo.',
  },
  {
    code: 'K_1',
    name: 'Potássio (K)',
    unit: 'mg/dm³',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Potássio trocável disponível na solução e complexo sortivo.',
  },
  {
    code: 'Ca',
    name: 'Cálcio (Ca²⁺)',
    unit: 'cmolc/dm³',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Base estruturante da CTC e neutralização de impedimentos químicos.',
  },
  {
    code: 'Mg',
    name: 'Magnésio (Mg²⁺)',
    unit: 'cmolc/dm³',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Equilíbrio catiônico Ca:Mg:K na CTC efetiva.',
  },
  {
    code: 'S',
    name: 'Enxofre (S)',
    unit: 'mg/dm³',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Disponibilidade de sulfato no perfil radicular.',
  },
  {
    code: 'V',
    name: 'Saturação por Bases (V%)',
    unit: '%',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Proporção da CTC ocupada por bases trocáveis (Ca, Mg, K).',
  },
  {
    code: 'CTC',
    name: 'CTC a pH 7,0',
    unit: 'cmolc/dm³',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Capacidade total de retenção de cátions do solo.',
  },
  {
    code: 'M.O',
    name: 'Matéria Orgânica',
    unit: 'dag/kg',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Tampão físico-químico, retenção hídrica e atividade biológica (padronizada em dag/kg = %).',
  },
  {
    code: 'B',
    name: 'Boro (B)',
    unit: 'mg/dm³',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Boro disponível no solo (alta mobilidade e risco de lixiviação).',
  },
  {
    code: 'Cu',
    name: 'Cobre (Cu)',
    unit: 'mg/dm³',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Cobre disponível no complexo organomineral.',
  },
  {
    code: 'Fe',
    name: 'Ferro (Fe)',
    unit: 'mg/dm³',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Ferro disponível por extração ácida/quelante.',
  },
  {
    code: 'Mn',
    name: 'Manganês (Mn)',
    unit: 'mg/dm³',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Manganês disponível (sensível a calagem excessiva na superfície).',
  },
  {
    code: 'Zn',
    name: 'Zinco (Zn)',
    unit: 'mg/dm³',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Zinco disponível (antagonismo com altos teores de P e pH elevado).',
  },
  {
    code: 'Ca/Mg',
    name: 'Relação Ca/Mg',
    unit: 'rel',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Balanço competitivo entre Cálcio e Magnésio nos sítios de absorção.',
  },
  {
    code: 'Ca/K',
    name: 'Relação Ca/K',
    unit: 'rel',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Balanço entre Cálcio e Potássio na solução do solo.',
  },
  {
    code: 'Mg/K',
    name: 'Relação Mg/K',
    unit: 'rel',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Prevenção de inibição competitiva de Mg por excesso de K.',
  },
  // Complementary optional soil parameters (rendered only when present in client reports)
  {
    code: 'P(rem)',
    name: 'Fósforo Remanescente (P-rem)',
    unit: 'mg/L',
    group: 'COMPLEMENTAR',
    ruleType: 'range',
    agronomicRole: 'Capacidade tampão de fosfato do solo para ajuste fino de adubação fosfatada.',
  },
  {
    code: 'Al+3',
    name: 'Alumínio Trocável (Al³⁺)',
    unit: 'cmolc/dm³',
    group: 'COMPLEMENTAR',
    ruleType: 'upper_bound_only',
    agronomicRole: 'Acidez tóxica radicular — quanto menor melhor (ideal ≤ 0,20 cmolc/dm³).',
  },
  {
    code: 'H+Al',
    name: 'Acidez Potencial (H+Al)',
    unit: 'cmolc/dm³',
    group: 'COMPLEMENTAR',
    ruleType: 'upper_bound_only',
    agronomicRole: 'Reserva de acidez ligada aos coloides do solo.',
  },
  {
    code: 'SB',
    name: 'Soma de Bases (SB)',
    unit: 'cmolc/dm³',
    group: 'COMPLEMENTAR',
    ruleType: 'lower_bound_only',
    agronomicRole: 'Somatório de Ca²⁺ + Mg²⁺ + K⁺ trocáveis no solo.',
  },
  {
    code: 'm',
    name: 'Saturação por Alumínio (m%)',
    unit: '%',
    group: 'COMPLEMENTAR',
    ruleType: 'upper_bound_only',
    agronomicRole: 'Percentual da CTC efetiva ocupada por Al³⁺ tóxico (ideal ≤ 15%).',
  },
];

export const SOLUCAO_ELEMENTS: ElementMetadata[] = [
  {
    code: 'pH',
    name: 'pH Solução',
    unit: 'un',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'pH potenciométrico direto da solução na zona radicular.',
  },
  {
    code: 'C. E.',
    name: 'Condutividade Elétrica',
    unit: 'dS/m',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Pressão osmótica e concentração total de sais solúveis.',
  },
  {
    code: 'NO3',
    name: 'Nitrato (NO₃⁻)',
    unit: 'mg/L',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Nitrogênio nítrico prontamente assimilável no fluxo de massa.',
  },
  {
    code: 'H2PO4',
    name: 'Fosfato (H₂PO₄⁻)',
    unit: 'mg/L',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Fósforo solúvel imediato na solução.',
  },
  {
    code: 'K1+',
    name: 'Potássio (K⁺)',
    unit: 'mg/L',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Potássio livre na solução do solo.',
  },
  {
    code: 'Ca2+',
    name: 'Cálcio (Ca²⁺)',
    unit: 'mg/L',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Cálcio solúvel disponível para fluxo transpiratório.',
  },
  {
    code: 'Mg2+',
    name: 'Magnésio (Mg²⁺)',
    unit: 'mg/L',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Magnésio solúvel na solução do solo.',
  },
  {
    code: 'SO4',
    name: 'Sulfato (SO₄²⁻)',
    unit: 'mg/L',
    group: 'MACRO',
    ruleType: 'range',
    agronomicRole: 'Enxofre solúvel disponível.',
  },
  {
    code: 'B3+',
    name: 'Boro (B³⁺)',
    unit: 'mg/L',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Boro na solução do solo.',
  },
  {
    code: 'Cu2+',
    name: 'Cobre (Cu²⁺)',
    unit: 'mg/L',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Cobre livre na solução.',
  },
  {
    code: 'Fe3+',
    name: 'Ferro (Fe³⁺)',
    unit: 'mg/L',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Ferro na solução.',
  },
  {
    code: 'Mn4+',
    name: 'Manganês (Mn)',
    unit: 'mg/L',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Manganês na solução.',
  },
  {
    code: 'Zn2+',
    name: 'Zinco (Zn²⁺)',
    unit: 'mg/L',
    group: 'MICRO',
    ruleType: 'range',
    agronomicRole: 'Zinco na solução.',
  },
  {
    code: 'Na1+',
    name: 'Sódio (Na⁺)',
    unit: 'mg/L',
    group: 'MICRO',
    ruleType: 'upper_bound_only',
    agronomicRole: 'Risco de salinidade sódica — parâmetro unilateral (quanto menor melhor; ideal ≤ teto).',
  },
  {
    code: 'Cl 1-',
    name: 'Cloreto (Cl⁻)',
    unit: 'mg/L',
    group: 'COMPLEMENTAR',
    ruleType: 'upper_bound_only',
    agronomicRole: 'Monitoramento de salinidade por cloretos na solução.',
  },
  {
    code: 'HCO3-',
    name: 'Bicarbonato (HCO₃⁻)',
    unit: 'mg/L',
    group: 'COMPLEMENTAR',
    ruleType: 'upper_bound_only',
    agronomicRole: 'Alcalinidade carbonática na solução extratora.',
  },
];

// Official phenological stage taxonomies (Phase 1.4)
export const SOJA_CANONICAL_STAGES = [
  'VE', 'VC', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9', 'V10',
  'R1', 'R2', 'R3', 'R4', 'R5', 'R5.1', 'R5.2', 'R5.3', 'R5.4', 'R5.5',
  'R6', 'R7', 'R8', 'R9',
];

export function isValidPhenologicalStage(cultura: string, stage: string): boolean {
  const clean = (stage || '').trim().toUpperCase().replace(',', '.');
  if (!clean || clean === 'NÃO INF.' || clean === 'UNDEFINED') return false;
  const cult = (cultura || 'Soja').trim().toLowerCase();

  if (cult.includes('algod')) {
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 && n <= 180;
  }

  // Soja, Feijão, Milho: official V/R taxonomy only (rejects stray numeric DAE like "45")
  return /^(VE|VC|VT|V([1-9]|1[0-2])|R([1-9])(\.[1-5])?)$/.test(clean);
}

/**
 * Pure classification helper supporting range, upper_bound_only, and lower_bound_only rules (Phase 1.3).
 */
export function classifyStatus(
  _elementCode: string,
  value: number | null,
  ref: { min: number | null; max: number | null; rule_type?: RuleType }
): NutrientStatus {
  if (value === null || !Number.isFinite(value)) return 'NO_REF';
  const ruleType: RuleType = ref.rule_type || 'range';

  if (ruleType === 'upper_bound_only') {
    if (ref.max === null || ref.max <= 0) return 'NO_REF';
    return value <= ref.max ? 'IDEAL' : 'HIGH';
  }

  if (ruleType === 'lower_bound_only') {
    if (ref.min === null) return 'NO_REF';
    return value >= ref.min ? 'IDEAL' : 'LOW';
  }

  if (ref.min === null || ref.max === null || (ref.min === 0 && ref.max === 0)) {
    return 'NO_REF';
  }
  if (value < ref.min) return 'LOW';
  if (value > ref.max) return 'HIGH';
  return 'IDEAL';
}

export function resolvePecioloIdDAE(
  db: DatabaseStarSchema,
  cultura: string,
  daeLabel: string
): number {
  const cleanCult = (cultura || 'Soja').trim().toLowerCase();
  const cleanDae = (daeLabel || 'R1').trim().toUpperCase();

  const exact = db.dDAE.find(
    (m) =>
      m.NOME_CULTURA.toLowerCase() === cleanCult &&
      String(m.DAE).toUpperCase() === cleanDae
  );

  if (cleanCult === 'soja' || !cleanCult.includes('algod')) {
    if (cleanDae.startsWith('V')) return 7;
    if (cleanDae === 'R1' || cleanDae === 'R2' || cleanDae === 'R1/R2') return 8;
    if (cleanDae === 'R3') return 9;
    if (cleanDae === 'R4') return 10;
    if (
      cleanDae.startsWith('R5') ||
      cleanDae.startsWith('R6') ||
      cleanDae.startsWith('R7') ||
      cleanDae.startsWith('R8') ||
      cleanDae.startsWith('R9')
    ) {
      return 11;
    }
    if (exact) return exact.ID_DAE;
    return 8;
  }

  if (exact) return exact.ID_DAE;
  const numDays = parseFloat(cleanDae.replace(/[^\d.]/g, ''));
  if (Number.isFinite(numDays)) {
    if (numDays <= 15) return 1;
    if (numDays <= 40) return 2;
    if (numDays <= 60) return 3;
    if (numDays <= 85) return 4;
    if (numDays <= 110) return 5;
    return 6;
  }
  return 3;
}

export function getReferenceBounds(
  db: DatabaseStarSchema,
  tipoAnalise: AnalysisType,
  cultura: string,
  daeLabel: string,
  elementCode: string,
  soilContext?: { argilaPercent?: number | null; ctc?: number | null }
): { min: number | null; max: number | null; rule_type: RuleType } {
  const code = elementCode.trim();

  if (tipoAnalise === 'PECÍOLO') {
    const refCultura = cultura.toLowerCase().includes('algod') ? 'Algodão' : 'Soja';
    const idDae = resolvePecioloIdDAE(db, refCultura, daeLabel);

    const row =
      db.dAnaliseRef.find(
        (r) =>
          r.NOME_CULTURA.toLowerCase() === refCultura.toLowerCase() &&
          r.ELEMENTO.toLowerCase() === code.toLowerCase() &&
          r.DAE === idDae
      ) ||
      db.dAnaliseRef.find(
        (r) =>
          r.NOME_CULTURA.toLowerCase() === refCultura.toLowerCase() &&
          r.ELEMENTO.toLowerCase() === code.toLowerCase()
      );

    if (row) {
      return { min: row.REF_MIN, max: row.REF_MAX, rule_type: row.rule_type || 'range' };
    }
  }

  if (tipoAnalise === 'FOLHA') {
    const cleanCult = (cultura || 'Soja').trim().toLowerCase();
    let matches = db.dElementoFolhaRef.filter(
      (r) =>
        r.CULTURA.toLowerCase() === cleanCult &&
        r.ELEMENTO.toLowerCase() === code.toLowerCase()
    );
    if (matches.length === 0) {
      matches = db.dElementoFolhaRef.filter(
        (r) =>
          r.CULTURA.toLowerCase() === 'soja' &&
          r.ELEMENTO.toLowerCase() === code.toLowerCase()
      );
    }
    const minRow = matches.find((r) => r.REF === 1);
    const maxRow = matches.find((r) => r.REF === 2);
    return {
      min: minRow?.VALOR ?? null,
      max: maxRow?.VALOR ?? null,
      rule_type: minRow?.rule_type || 'range',
    };
  }

  if (tipoAnalise === 'SOLO') {
    const upperOnlyCodes = ['Al+3', 'H+Al', 'm'];
    if (code === 'm') {
      return { min: 0, max: 15, rule_type: 'upper_bound_only' };
    }

    const rows = db.dElementoSoloRef.filter(
      (r) => r.ELEMENTO.toLowerCase() === code.toLowerCase() && r.REF >= 0 && r.VALOR !== null
    );
    if (rows.length === 0) return { min: null, max: null, rule_type: 'range' };

    const argila = soilContext?.argilaPercent ?? 35;
    const ctc = soilContext?.ctc ?? 6;

    let filtered = rows;
    const distinctArgilas = [...new Set(rows.map((r) => r.ARGILA))]
      .filter((a) => a > 0)
      .sort((a, b) => a - b);
    if (distinctArgilas.length > 0) {
      let targetArg = distinctArgilas[distinctArgilas.length - 1];
      for (const threshold of distinctArgilas) {
        if (argila <= threshold) {
          targetArg = threshold;
          break;
        }
      }
      filtered = rows.filter((r) => Math.abs(r.ARGILA - targetArg) < 0.5);
    }

    const distinctCtcs = [...new Set(filtered.map((r) => r.CTC))]
      .filter((c) => c > 0)
      .sort((a, b) => a - b);
    if (distinctCtcs.length > 0) {
      const targetCtc = ctc < 4 ? distinctCtcs[0] : distinctCtcs[distinctCtcs.length - 1];
      filtered = filtered.filter((r) => Math.abs(r.CTC - targetCtc) < 0.05);
    }

    const sorted = [...filtered].sort((a, b) => a.REF - b.REF);
    const isUpperOnly = upperOnlyCodes.includes(code);
    if (isUpperOnly) {
      const ref0 = sorted.find((r) => r.REF === 0) ?? sorted[0];
      const ref1 = sorted.find((r) => r.REF === 1) ?? ref0;
      return {
        min: 0,
        max: code === 'Al+3' ? ref0?.VALOR ?? 0.2 : ref1?.VALOR ?? 2.5,
        rule_type: 'upper_bound_only',
      };
    }

    const ref1 = sorted.find((r) => r.REF === 1) ?? sorted[0];
    const ref3 =
      sorted.find((r) => r.REF === 3) ??
      sorted.find((r) => r.REF === 2) ??
      sorted[sorted.length - 1];
    return {
      min: ref1?.VALOR ?? null,
      max: ref3?.VALOR ?? null,
      rule_type: code === 'SB' ? 'lower_bound_only' : 'range',
    };
  }

  if (tipoAnalise === 'SOLUÇÃO') {
    if (code === 'Na1+' || code === 'Na') {
      return { min: 0, max: 150, rule_type: 'upper_bound_only' };
    }
    if (code === 'Cl 1-') {
      return { min: 0, max: 100, rule_type: 'upper_bound_only' };
    }
    if (code === 'HCO3-') {
      return { min: 0, max: 150, rule_type: 'upper_bound_only' };
    }

    const matches = db.dElementoSolucaoSoloRef.filter(
      (r) => r.CODIGO.toLowerCase() === code.toLowerCase() && r.REF > 0
    );
    const minRow = matches.find((r) => r.REF === 1);
    const maxRow = matches.find((r) => r.REF === 2);
    return {
      min: minRow?.VALOR ?? null,
      max: maxRow?.VALOR ?? null,
      rule_type: minRow?.rule_type || 'range',
    };
  }

  return { min: null, max: null, rule_type: 'range' };
}

export function evaluateNutrient(
  meta: ElementMetadata,
  value: number | null,
  refMin: number | null,
  refMax: number | null,
  sampleCount: number,
  options?: { ruleType?: RuleType; groupValues?: number[] }
): NutrientEvaluation {
  const ruleType: RuleType = options?.ruleType || meta.ruleType || 'range';
  const stats = options?.groupValues
    ? computeGroupStats(options.groupValues, refMin, ruleType)
    : null;

  if (value === null || !Number.isFinite(value)) {
    return {
      code: meta.code,
      name: meta.name,
      unit: meta.unit,
      group: meta.group,
      ruleType,
      value: null,
      refMin,
      refMax,
      refMid: refMin !== null && refMax !== null ? (refMin + refMax) / 2 : null,
      status: 'NO_REF',
      deficitPercent: 0,
      excessPercent: 0,
      radarNormalized: null,
      rawRadarPercent: null,
      isRadarClipped: false,
      sampleCount,
      minVal: stats?.minVal ?? null,
      maxVal: stats?.maxVal ?? null,
      cvPercent: stats?.cvPercent ?? null,
      belowMinCount: stats?.belowMinCount ?? 0,
      belowMinTotal: stats?.belowMinTotal ?? sampleCount,
    };
  }

  const status = classifyStatus(meta.code, value, {
    min: refMin,
    max: refMax,
    rule_type: ruleType,
  });

  if (status === 'NO_REF') {
    return {
      code: meta.code,
      name: meta.name,
      unit: meta.unit,
      group: meta.group,
      ruleType,
      value,
      refMin: null,
      refMax: null,
      refMid: null,
      status: 'NO_REF',
      deficitPercent: 0,
      excessPercent: 0,
      radarNormalized: null,
      rawRadarPercent: null,
      isRadarClipped: false,
      sampleCount,
      minVal: stats?.minVal ?? value,
      maxVal: stats?.maxVal ?? value,
      cvPercent: stats?.cvPercent ?? null,
      belowMinCount: 0,
      belowMinTotal: sampleCount,
    };
  }

  let refMid: number | null = null;
  if (ruleType === 'upper_bound_only' && refMax !== null) {
    refMid = refMax / 2;
  } else if (refMin !== null && refMax !== null) {
    refMid = (refMin + refMax) / 2;
  }

  let deficitPercent = 0;
  let excessPercent = 0;

  if (status === 'LOW' && refMin !== null && refMin > 0) {
    deficitPercent = Math.max(0, ((refMin - value) / refMin) * 100);
  } else if (status === 'HIGH' && refMax !== null && refMax > 0) {
    excessPercent = Math.max(0, ((value - refMax) / refMax) * 100);
  }

  // Radar normalization:
  // - For 'range': only when refMin > 0; 100% = (refMin + refMax)/2; visual cap at 200%, real value preserved in rawRadarPercent
  // - For 'upper_bound_only': exclude from 100%-target radar or scale against refMax (<= 100% = safe)
  let rawRadarPercent: number | null = null;
  let radarNormalized: number | null = null;
  let isRadarClipped = false;

  if (ruleType === 'range' && refMin !== null && refMin > 0 && refMid !== null && refMid > 0) {
    const raw = safeDivide(value * 100, refMid, null);
    if (raw !== null) {
      rawRadarPercent = Number(raw.toFixed(1));
      isRadarClipped = rawRadarPercent > 200;
      radarNormalized = Math.min(200, Math.max(0, rawRadarPercent));
    }
  } else if (ruleType === 'upper_bound_only' && refMax !== null && refMax > 0) {
    // Upper-bound parameters: 100% = at ceiling, <100% = ideal/safe
    const raw = safeDivide(value * 100, refMax, null);
    if (raw !== null) {
      rawRadarPercent = Number(raw.toFixed(1));
      isRadarClipped = rawRadarPercent > 200;
      radarNormalized = Math.min(200, Math.max(0, rawRadarPercent));
    }
  }

  return {
    code: meta.code,
    name: meta.name,
    unit: meta.unit,
    group: meta.group,
    ruleType,
    value,
    refMin: ruleType === 'upper_bound_only' ? 0 : refMin,
    refMax,
    refMid,
    status,
    deficitPercent,
    excessPercent,
    radarNormalized,
    rawRadarPercent,
    isRadarClipped,
    sampleCount,
    minVal: stats?.minVal ?? value,
    maxVal: stats?.maxVal ?? value,
    cvPercent: stats?.cvPercent ?? null,
    belowMinCount: stats?.belowMinCount ?? (status === 'LOW' ? sampleCount : 0),
    belowMinTotal: stats?.belowMinTotal ?? sampleCount,
  };
}

export function getStageOrderScore(stage: string): number {
  const s = (stage || '').trim().toUpperCase();
  if (s === 'VE') return 0;
  if (s === 'VC') return 1;
  const vMatch = s.match(/^V(\d+(\.\d+)?)/);
  if (vMatch) return 10 + parseFloat(vMatch[1]);
  if (s === 'VT') return 50;
  const rMatch = s.match(/^R(\d+(\.\d+)?)/);
  if (rMatch) return 100 + parseFloat(rMatch[1]) * 10;
  const numMatch = s.match(/^(\d+(\.\d+)?)/);
  if (numMatch) return 500 + parseFloat(numMatch[1]);
  return 999;
}
