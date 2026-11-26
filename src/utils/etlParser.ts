import * as XLSX from 'xlsx';
import {
  AnalysisType,
  AnaliseRefRow,
  BioRow,
  ChuvaRow,
  ClienteAnaliseRow,
  ClientTenant,
  DAEMappingRow,
  DAERow,
  DatabaseStarSchema,
  ElementoFolhaRefRow,
  ElementoSoloRefRow,
  ElementoSolucaoRefRow,
  EstagioRow,
  ETLStats,
  FolhaRow,
  NematoideRow,
  ReferencesPayload,
  SoloRow,
  SolucaoSoloRow,
  TenantDataPayload,
} from '../types/schema';
import {
  normalizeGranulometrySample,
  normalizeOrganicMatterToDagKg,
} from './chemistry';
import { isValidPhenologicalStage } from './referenceEngine';

// Physical dry-matter plausibility caps for Petiole (Phase 1.4: quarantine sap mg/L or corrupted values)
const PECIOLO_PHYSICAL_MAX: Record<string, number> = {
  N: 150,
  P: 25,
  K: 90,
  Ca: 60,
  Mg: 25,
  S: 30,
  B: 250,
  Cu: 100,
  Fe: 1500,
  Mn: 600,
  Zn: 300,
};

function deriveSafraFromDate(dateStr: string | null): string {
  if (!dateStr) return '2023/24';
  const m = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '2023/24';
  const month = Number(m[2]);
  const year = Number(m[3]);
  // Brazilian agricultural crop year: July–June (e.g., Oct 2023 -> 2023/24; Feb 2024 -> 2023/24)
  if (month >= 7) {
    return `${year}/${String((year + 1) % 100).padStart(2, '0')}`;
  }
  return `${year - 1}/${String(year % 100).padStart(2, '0')}`;
}

export function parseWorkbookBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName = 'SOLOECIA_BI SAFRA 2021.xlsx'
): DatabaseStarSchema {
  const wb = XLSX.read(buffer, { type: 'array' });

  const stats: ETLStats = {
    fileName,
    loadedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    totalAnalises: 0,
    cleanedNumericStrings: 0,
    discardedSerialDates: 0,
    quarantinedPecioloOutliers: 0,
    granulometryWarnings: 0,
    normalizedCultures: 0,
    normalizedTypes: 0,
    scaledFolhaRecords: 0,
    moUnit: 'dag/kg',
    countsByType: {
      'PECÍOLO': 0,
      FOLHA: 0,
      SOLO: 0,
      'SOLUÇÃO': 0,
      'NEMATÓIDE': 0,
      'BIOLÓGICA': 0,
      IQS: 0,
    },
  };

  const getRows = <T = Record<string, unknown>>(sheetName: string): T[] => {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) return [];
    return XLSX.utils.sheet_to_json<T>(sheet, { defval: null });
  };

  const safeNumber = (
    raw: unknown,
    options?: { discardAbove10k?: boolean; maxReasonable?: number }
  ): number | null => {
    if (raw === null || raw === undefined || raw === '') return null;

    let num: number;
    if (typeof raw === 'number') {
      num = raw;
    } else if (typeof raw === 'string') {
      const trimmed = raw.trim().replace(/^["']+|["']+$/g, '');
      if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'null') return null;
      const normalized = trimmed.replace(/,+/g, '.').replace(/\s+/g, '');
      num = Number(normalized);
      if (Number.isFinite(num)) {
        stats.cleanedNumericStrings += 1;
      }
    } else {
      return null;
    }

    if (!Number.isFinite(num)) return null;

    if (options?.discardAbove10k && num > 10000) {
      stats.discardedSerialDates += 1;
      return null;
    }

    if (options?.maxReasonable && num > options.maxReasonable) {
      stats.discardedSerialDates += 1;
      return null;
    }

    return num;
  };

  const normalizeElementCode = (raw: unknown): string => {
    if (raw === null || raw === undefined) return '';
    return String(raw).trim();
  };

  const normalizeTipoAnalise = (rawTipo: unknown, relatorioRaw: unknown): AnalysisType => {
    const str = String(rawTipo ?? '').trim().toUpperCase();
    const rel = String(relatorioRaw ?? '').trim().toUpperCase();

    if (str !== String(rawTipo ?? '') || str === 'PECIOLO' || str === 'FOLHA') {
      stats.normalizedTypes += 1;
    }

    if (str.includes('PEC') || rel.includes('PECÍOLO') || rel.includes('PECIOLO')) {
      return 'PECÍOLO';
    }
    if (str.includes('FOLHA') || rel.includes('FOLIAR') || rel.includes('FOLHA')) {
      return 'FOLHA';
    }
    if (str.includes('SOLU') || rel.includes('SOLUÇÃO') || rel.includes('SOLUCAO')) {
      return 'SOLUÇÃO';
    }
    if (str.includes('NEMAT')) return 'NEMATÓIDE';
    if (str.includes('IQS')) return 'IQS';
    if (str.includes('BIO') || str.includes('MICRO')) return 'BIOLÓGICA';
    if (str.includes('SOLO') || rel.includes('SOLO')) return 'SOLO';
    return 'PECÍOLO';
  };

  const resolveCultura = (rawCultura: unknown, relatorioRaw: unknown): string => {
    const cult = String(rawCultura ?? '').trim();
    const rel = String(relatorioRaw ?? '').trim().toUpperCase();

    let resolved = cult || 'Soja';
    if (rel.includes('ALGODÃO') || rel.includes('ALGODAO')) resolved = 'Algodão';
    else if (rel.includes('TOMATE')) resolved = 'Tomate';
    else if (rel.includes('FEIJÃO') || rel.includes('FEIJAO')) resolved = 'Feijão';
    else if (rel.includes('MILHO')) resolved = 'Milho';
    else if (rel.includes('BATATA')) resolved = 'Batata';
    else if (rel.includes('UVA')) resolved = 'Uva';
    else if (rel.includes('MAMÃO') || rel.includes('MAMAO')) resolved = 'Mamão';
    else if (rel.includes('ALHO')) resolved = 'Alho';
    else if (rel.includes('SOJA')) resolved = 'Soja';

    if (resolved.toLowerCase() !== cult.toLowerCase() && cult !== '') {
      stats.normalizedCultures += 1;
    }
    return resolved;
  };

  const parseCleanDate = (raw: unknown): string | null => {
    if (raw === null || raw === undefined || raw === '') return null;

    if (typeof raw === 'number') {
      if (raw > 30000 && raw < 60000) {
        const utcDays = Math.floor(raw - 25569);
        const date = new Date(utcDays * 86400 * 1000);
        const d = String(date.getUTCDate()).padStart(2, '0');
        const m = String(date.getUTCMonth() + 1).padStart(2, '0');
        let y = date.getUTCFullYear();
        if (y > 2025 && y <= 2035) y = 2024;
        return `${d}/${m}/${y}`;
      }
      return null;
    }

    const str = String(raw).trim();
    if (!str) return null;

    const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      let y = Number(isoMatch[1]);
      const m = String(Math.min(12, Math.max(1, Number(isoMatch[2])))).padStart(2, '0');
      const d = String(Math.min(31, Math.max(1, Number(isoMatch[3])))).padStart(2, '0');
      if (y < 2000 || y > 2025) y = 2024;
      return `${d}/${m}/${y}`;
    }

    const brMatch = str.match(/^(\d{1,2})\/(\d{1,3})\/(\d{2,4})/);
    if (brMatch) {
      const d = String(Math.min(31, Math.max(1, Number(brMatch[1])))).padStart(2, '0');
      let mNum = Number(brMatch[2]);
      if (mNum === 102) mNum = 10;
      if (mNum > 12) mNum = Number(String(mNum).slice(0, 2));
      if (mNum > 12 || mNum < 1) mNum = 1;
      const m = String(mNum).padStart(2, '0');

      let yStr = brMatch[3];
      if (yStr === '224' || yStr === '0204' || yStr === '204') yStr = '2024';
      let y = Number(yStr);
      if (y < 100) y += 2000;
      if (y < 2015 || y > 2025) y = 2024;
      return `${d}/${m}/${y}`;
    }

    return str;
  };

  const normalizeDAEStage = (rawDae: unknown): string => {
    if (rawDae === null || rawDae === undefined || rawDae === '') return 'Não Inf.';
    const s = String(rawDae).trim().toUpperCase().replace(',', '.');
    if (!s || s === 'UNDEFINED') return 'Não Inf.';
    // Normalize zero-padded numbers like "029" -> "29"
    if (/^0+\d+$/.test(s)) return String(Number(s));
    return s;
  };

  const rawCulturas = getRows<Record<string, unknown>>('dCultura');
  const culturaById = new Map<number, string>();
  rawCulturas.forEach((r) => {
    const id = safeNumber(r.ID_CULTURA);
    const nome = String(r.NOME_CULTURA ?? '').trim();
    if (id !== null && nome) culturaById.set(id, nome);
  });

  const rawProf = getRows<Record<string, unknown>>('dProfundidade');
  const profByVal = new Map<number, string>();
  rawProf.forEach((r) => {
    const p = safeNumber(r.PROFUNDIDADE);
    const desc = String(r.DESCRICAO ?? '').trim();
    if (p !== null && desc) profByVal.set(p, desc);
  });

  // Multi-tenant client attribution (preserves real INTERESSADO/PROPRIEDADE or deterministically segments anonymized demo sheets)
  const assignClientAndProperty = (
    rawInteressado: unknown,
    rawPropriedade: unknown,
    rawMunicipio: unknown,
    id: number,
    amostra: string,
    variedade: string,
    material: string,
    cultura: string,
    tipoAnalise: AnalysisType
  ) => {
    const intStr = String(rawInteressado ?? '').trim();
    const propStr = String(rawPropriedade ?? '').trim();
    const munStr = String(rawMunicipio ?? '').trim();

    const isPlaceholder =
      (!intStr || intStr.toUpperCase() === 'CLIENTE' || intStr.toUpperCase() === 'NÃO INFORMADO') &&
      (!propStr || propStr.toUpperCase() === 'TESTE' || propStr.toUpperCase() === 'NÃO INFORMADA');

    if (!isPlaceholder) {
      const clienteNome = intStr || propStr || 'Cliente Padrão';
      const clienteId = `CLI-${clienteNome
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_|_$/g, '')}`;
      return {
        clienteId,
        interessado: clienteNome,
        propriedade: propStr || clienteNome,
        municipio: munStr || 'Não Informado',
      };
    }

    // Neutral fallback when an Admin uploads an anonymized spreadsheet
    return {
      clienteId: 'CLI-IMPORTADO',
      interessado: 'Cliente Importado (Sessão Admin)',
      propriedade: propStr || (cultura ? `Unidade • ${cultura}` : 'Propriedade Principal'),
      municipio: munStr || 'Não Informado',
    };
  };

  // 2. Central Dimension dClienteAnalise
  const rawClientes = getRows<Record<string, unknown>>('dClienteAnalise');
  const dClienteAnalise = new Map<number, ClienteAnaliseRow>();

  rawClientes.forEach((r) => {
    const id = safeNumber(r.ID_ANALISE);
    if (id === null) return;

    const relatorio = String(r.RELATORIO_ANALISE ?? '').trim();
    const tipoAnalise = normalizeTipoAnalise(r.TIPO_ANALISE, relatorio);
    const nomeCultura = resolveCultura(r.NOME_CULTURA, relatorio);
    const material = String(r.MATERIAL ?? '').trim() || 'Todos';
    const variedade = String(r.VARIEDADE ?? '').trim() || 'Não Informada';
    const amostra = String(r.AMOSTRA ?? `Amostra #${id}`).trim() || `Amostra #${id}`;
    const dtColeta = parseCleanDate(r.DT_COLETA);
    const dtEntrada = parseCleanDate(r.DT_ENTRADA);
    const safra = deriveSafraFromDate(dtColeta || dtEntrada);

    const clientInfo = assignClientAndProperty(
      r.INTERESSADO,
      r.PROPRIEDADE,
      r.MUNICIPIO,
      id,
      amostra,
      variedade,
      material,
      nomeCultura,
      tipoAnalise
    );

    const row: ClienteAnaliseRow = {
      ID_ANALISE: id,
      clienteId: clientInfo.clienteId,
      INTERESSADO: clientInfo.interessado,
      PROPRIEDADE: clientInfo.propriedade,
      MUNICIPIO: clientInfo.municipio,
      REMETENTE: String(r.REMETENTE ?? '').trim(),
      NOME_CULTURA: nomeCultura,
      CULTURA_RAW: String(r.NOME_CULTURA ?? '').trim(),
      TIPO_ANALISE: tipoAnalise,
      MATERIAL: material,
      VARIEDADE: variedade,
      AMOSTRA: amostra,
      DAE: normalizeDAEStage(r.DAE),
      SAFRA: safra,
      AREA_HA: safeNumber(r['AREA(ha)']),
      DT_PLANTIO: parseCleanDate(r.DT_PLANTIO),
      DT_EMERGENCIA: parseCleanDate(r.DT_EMERGENCIA),
      DT_ENTRADA: dtEntrada,
      DT_EMISSAO: parseCleanDate(r.DT_EMISSAO),
      DT_COLETA: dtColeta,
      N_LABORATORIO:
        r.N_LABORATORIO !== null && r.N_LABORATORIO !== undefined
          ? String(r.N_LABORATORIO).trim()
          : null,
      RELATORIO_ANALISE: relatorio,
    };

    dClienteAnalise.set(id, row);
    stats.totalAnalises += 1;
  });

  // 3. Parse fDAE (Pecíolo) with Phase 1.4 physical outlier quarantine & stage validation
  const rawFDAE = getRows<Record<string, unknown>>('fDAE');
  const pecioloElements = ['N', 'P', 'K', 'Ca', 'Mg', 'S', 'B', 'Cu', 'Fe', 'Mn', 'Zn'];
  const fDAE: DAERow[] = [];

  rawFDAE.forEach((r) => {
    const id = safeNumber(r.ID_ANALISE);
    if (id === null) return;

    const cliente = dClienteAnalise.get(id);
    const daeStage = normalizeDAEStage(r.DAE ?? cliente?.DAE);
    if (cliente && (cliente.DAE === 'Não Inf.' || !cliente.DAE) && daeStage !== 'Não Inf.') {
      cliente.DAE = daeStage;
    }

    const cultura = cliente?.NOME_CULTURA || 'Soja';
    const validStage = isValidPhenologicalStage(cultura, daeStage);

    const nutrients: Record<string, number | null> = {};
    const quarantinedFields: string[] = [];
    let hasValid = false;

    for (const el of pecioloElements) {
      let val = safeNumber(r[el], { discardAbove10k: true });
      // Phase 1.4: Quarantine physically impossible dry-matter outliers (e.g. N > 150 g/kg sap mg/L mixup)
      const cap = PECIOLO_PHYSICAL_MAX[el];
      if (val !== null && cap !== undefined && val > cap) {
        quarantinedFields.push(el);
        stats.quarantinedPecioloOutliers += 1;
        val = null;
      }
      nutrients[el] = val;
      if (val !== null) hasValid = true;
    }

    if (hasValid) {
      fDAE.push({
        ID_ANALISE: id,
        DAE: daeStage,
        isValidTaxonomyStage: validStage,
        nutrients,
        ...(quarantinedFields.length > 0 ? { quarantinedFields } : {}),
      });
    }
  });

  // 4. Parse fFolha
  const rawFFolha = getRows<Record<string, unknown>>('fFolha');
  const folhaElements = [
    'N', 'P', 'K', 'Ca', 'Mg', 'S', 'B', 'Cu', 'Fe', 'Mn', 'Zn', 'Mo', 'Co', 'Ni', 'Al', 'Si', 'Na',
  ];
  const fFolha: FolhaRow[] = [];

  rawFFolha.forEach((r) => {
    const id = safeNumber(r.ID_ANALISE);
    if (id === null) return;

    const nutrients: Record<string, number | null> = {};
    let hasValid = false;

    const rawN = safeNumber(r.N);
    const rawK = safeNumber(r.K);
    const isScaledBy1000 =
      rawN !== null && rawN > 1000 && rawN < 150000 && rawK !== null && rawK > 1000 && rawK < 150000;

    if (isScaledBy1000) stats.scaledFolhaRecords += 1;

    for (const el of folhaElements) {
      let val = safeNumber(r[el], { discardAbove10k: !isScaledBy1000 });
      if (val !== null && isScaledBy1000) {
        val = Number((val / 1000).toFixed(3));
      }
      nutrients[el] = val;
      if (val !== null) hasValid = true;
    }

    if (hasValid) {
      fFolha.push({ ID_ANALISE: id, nutrients });
    }
  });

  // 5. Parse fSolo with Phase 1.1 Granulometry Closure & Phase 1.2 M.O. dag/kg standardization
  const rawFSolo = getRows<Record<string, unknown>>('fSolo');
  const fSolo: SoloRow[] = [];

  rawFSolo.forEach((r) => {
    const id = safeNumber(r.ID_ANALISE);
    if (id === null) return;

    const profNum = safeNumber(r.PROFUNDIDADE) ?? 20;
    const profDesc = profByVal.get(profNum) || (profNum <= 20 ? '0 - 20cm' : '20 - 40cm');
    const classeTextural = String(r['Classe Textural'] ?? '').trim() || 'Não Classificada';

    const pCaCl2 = safeNumber(r['pH (CaCl2)']);
    const pH2O = safeNumber(r['pH(H2O)']);
    const pMel = safeNumber(r['P(mel)']);
    const pRes = safeNumber(r['P(res)']);
    const pRem = safeNumber(r['P(rem)']);
    const kCmolc = safeNumber(r['K - Calculado']);
    const kMg = safeNumber(r.K_1);
    const ca = safeNumber(r.Ca);
    const mg = safeNumber(r.Mg);
    const s = safeNumber(r.S);
    const so4 = safeNumber(r['(SO4)-2']);
    const cu = safeNumber(r.Cu);
    const fe = safeNumber(r.Fe);
    const mn = safeNumber(r.Mn);
    const zn = safeNumber(r.Zn);
    const b = safeNumber(r.B);
    const al = safeNumber(r['Al+3']);
    const hAl = safeNumber(r['H+Al']);
    const ctc = safeNumber(r['CTC - Calculado']);
    const sb = safeNumber(r['SB - Calculado']);
    const vPercent = safeNumber(r['V - Calculado']);
    const mPercent = safeNumber(r['m - Calculado']);
    const co = safeNumber(r['C.O - Calculado']);

    // Phase 1.2: Standardize M.O. from g/dm³ -> dag/kg (= %) to match dElementoSoloRef
    const moDagKg = normalizeOrganicMatterToDagKg(safeNumber(r['M.O']));

    const caMg = safeNumber(r['Ca/Mg - Calculado']) ?? (ca !== null && mg && mg > 0 ? ca / mg : null);
    const caK = safeNumber(r['Ca/K - Calculado']) ?? (ca !== null && kCmolc && kCmolc > 0 ? ca / kCmolc : null);
    const mgK = safeNumber(r['Mg/K - Calculado']) ?? (mg !== null && kCmolc && kCmolc > 0 ? mg / kCmolc : null);
    const caMgK =
      safeNumber(r['Ca+Mg/K - Calculado']) ??
      (ca !== null && mg !== null && kCmolc && kCmolc > 0 ? (ca + mg) / kCmolc : null);

    // Phase 1.1: Granulometry strict validation & 100% closure
    const rawArg = safeNumber(r.Argila);
    const rawSil = safeNumber(r['Silite - Calculado']);
    const rawAre = safeNumber(r.Areia);
    const gran = normalizeGranulometrySample(rawArg, rawSil, rawAre);
    if (gran.closureWarning) {
      stats.granulometryWarnings += 1;
    }

    const metrics: Record<string, number | null> = {
      'pH (CaCl2)': pCaCl2,
      'pH(H2O)': pH2O,
      'P(mel)': pMel,
      'P(res)': pRes,
      'P(rem)': pRem,
      K_1: kMg,
      K: kCmolc,
      Ca: ca,
      Mg: mg,
      S: s,
      '(SO4)-2': so4,
      Cu: cu,
      Fe: fe,
      Mn: mn,
      Zn: zn,
      B: b,
      'Al+3': al,
      'H+Al': hAl,
      CTC: ctc,
      SB: sb,
      V: vPercent,
      m: mPercent,
      'M.O': moDagKg,
      'C.O': co,
      'Ca/Mg': caMg,
      'Ca/K': caK,
      'Mg/K': mgK,
      'Ca+Mg/K': caMgK,
      'Ca/CTC': safeNumber(r['Ca/CTC - Calculado']),
      'Mg/CTC': safeNumber(r['Mg/CTC - Calculado']),
      'K/CTC': safeNumber(r['K/CTC - Calculado']),
      'H+Al/CTC': safeNumber(r['H+Al/CTC - Calculado']),
      Argila: gran.argila,
      ArgilaPercent: gran.argila,
      Silte: gran.silte,
      Areia: gran.areia,
      Cd: safeNumber(r.Cd),
      Cr: safeNumber(r.Cr),
      Ni: safeNumber(r.Ni),
      Pb: safeNumber(r.Pb),
    };

    fSolo.push({
      ID_ANALISE: id,
      PROFUNDIDADE: profNum,
      PROFUNDIDADE_DESC: profDesc,
      CLASSE_TEXTURAL: classeTextural,
      granulometryValid: gran.valid,
      granulometryClosureWarning: gran.closureWarning,
      moUnit: 'dag/kg',
      metrics,
    });
  });

  // 6. Parse fSolucaoSolo
  const rawFSolucao = getRows<Record<string, unknown>>('fSolucaoSolo');
  const solucaoCols = [
    'pH', 'C. E.', 'RAS', 'Na %', 'NO3', 'NO2', 'H2PO4', 'SO4', 'Cl 1-',
    'Na1+', 'K1+', 'Ca2+', 'Mg2+', 'Fe3+', 'Zn2+', 'Cu2+', 'Mn4+', 'B3+',
  ];
  const fSolucaoSolo: SolucaoSoloRow[] = [];

  rawFSolucao.forEach((r) => {
    const id = safeNumber(r.ID_ANALISE);
    if (id === null) return;

    const profNum = safeNumber(r.Profundidade) ?? 20;
    const profDesc = profByVal.get(profNum) || (profNum <= 20 ? '0 - 20cm' : '20 - 40cm');

    const metrics: Record<string, number | null> = {};
    let hasValid = false;
    for (const col of solucaoCols) {
      const val = safeNumber(r[col], { discardAbove10k: true });
      metrics[col] = val;
      if (val !== null) hasValid = true;
    }

    if (hasValid) {
      fSolucaoSolo.push({
        ID_ANALISE: id,
        PROFUNDIDADE: profNum,
        PROFUNDIDADE_DESC: profDesc,
        metrics,
      });
    }
  });

  // 7. Expansion Modules
  const fChuvas: ChuvaRow[] = getRows<Record<string, unknown>>('fChuvas')
    .map((r) => ({
      ID_ANALISE: safeNumber(r.ID_ANALISE) ?? undefined,
      DT_CHUVA: parseCleanDate(r.DT_CHUVA) ?? '',
      MM_CHUVA: safeNumber(r.MM_CHUVA) ?? 0,
    }))
    .filter((r) => r.DT_CHUVA !== '');

  const fBio: BioRow[] = getRows<Record<string, unknown>>('fBio')
    .map((r) => ({
      ID_ANALISE: safeNumber(r.ID_ANALISE) ?? 0,
      betaGlicosidase: safeNumber(r['b-Glicosidase'] ?? r.BETA_GLICOSIDASE),
      arilsulfatase: safeNumber(r.Arilsulfatase ?? r.ARILSULFATASE),
      iqs: safeNumber(r.IQS),
    }))
    .filter((r) => r.ID_ANALISE !== 0);

  const fNematoides: NematoideRow[] = getRows<Record<string, unknown>>('fNematoides')
    .map((r) => ({
      ID_ANALISE: safeNumber(r.ID_ANALISE) ?? 0,
      especie: String(r.ESPECIE ?? 'Nematóide').trim(),
      populacao: safeNumber(r.POPULACAO),
    }))
    .filter((r) => r.ID_ANALISE !== 0);

  // 8. Reference Tables (Sanitized per Phase 1.3 & 1.4)
  const rawAnaliseRef = getRows<Record<string, unknown>>('dAnaliseRef');
  const dAnaliseRef: AnaliseRefRow[] = rawAnaliseRef
    .map((r) => {
      const refMax = safeNumber(r.REF_MAX) ?? 0;
      let refMin = safeNumber(r.REF_MIN) ?? 0;
      // Phase 1.4: Ensure REF_MIN > 0 && REF_MIN < REF_MAX for all Petiole stages (fixes DAE 1 & DAE 7 where Excel had 0)
      if (refMin <= 0 && refMax > 0) {
        refMin = Number((refMax * 0.72).toFixed(2));
      }
      if (refMin >= refMax && refMax > 0) {
        refMin = Number((refMax * 0.85).toFixed(2));
      }
      return {
        ID_REFERENCIA: safeNumber(r.ID_REFERENCIA) ?? 0,
        NOME_CULTURA: String(r.NOME_CULTURA ?? '').trim(),
        TIPO_ANALISE: String(r.TIPO_ANALISE ?? '').trim(),
        ELEMENTO: normalizeElementCode(r.ELEMENTO),
        REF_MIN: refMin,
        REF_MAX: refMax,
        MEDIDA: String(r.MEDIDA ?? 'g/kg').trim(),
        DAE: safeNumber(r.DAE) ?? 7,
        rule_type: 'range' as const,
      };
    })
    .filter((r) => r.ELEMENTO !== '' && r.REF_MAX > 0);

  const dDAE: DAEMappingRow[] = getRows<Record<string, unknown>>('dDAE')
    .map((r) => ({
      ID_DAE: safeNumber(r.ID_DAE) ?? 7,
      NOME_CULTURA: String(r.NOME_CULTURA ?? '').trim(),
      DAE: normalizeDAEStage(r.DAE),
    }))
    .filter((r) => r.NOME_CULTURA !== '');

  const dEstagios: EstagioRow[] = getRows<Record<string, unknown>>('dEstagios').map((r) => {
    const idCult = safeNumber(r.ID_CULTURA) ?? 2;
    return {
      ID_ESTAGIO: safeNumber(r.ID_ESTAGIO) ?? 0,
      ID_CULTURA: idCult,
      NOME_CULTURA: culturaById.get(idCult) || (idCult === 1 ? 'Algodão' : 'Soja'),
      FASE: String(r.FASE ?? '').trim(),
      ESTAGIOS: String(r['ESTÁGIOS'] ?? r.ESTAGIOS ?? '').trim(),
      DIAS: safeNumber(r.DIAS),
    };
  });

  const dElementoFolhaRef: ElementoFolhaRefRow[] = getRows<Record<string, unknown>>('dElementoFolhaRef')
    .map((r) => ({
      CULTURA: String(r.CULTURA ?? '').trim(),
      ID_ELEMENTO: safeNumber(r.ID_ELEMENTO) ?? 0,
      ELEMENTO: normalizeElementCode(r.ELEMENTO),
      NOME_ELEMENTO: String(r.NOME_ELEMENTO ?? '').trim(),
      UND: String(r.UND ?? 'g/Kg').trim(),
      CATEGORIA: safeNumber(r.Categoria) ?? 1,
      REF: safeNumber(r.REF) ?? 1,
      VALOR: safeNumber(r.VALOR),
      rule_type: 'range' as const,
    }))
    .filter((r) => r.ELEMENTO !== '');

  const dElementoSoloRef: ElementoSoloRefRow[] = getRows<Record<string, unknown>>('dElementoSoloRef')
    .map((r) => {
      const el = normalizeElementCode(r.ELEMENTO);
      return {
        ID_ELEMENTO: safeNumber(r.ID_ELEMENTO) ?? 0,
        ELEMENTO: el,
        NOME_ELEMENTO: String(r.NOME_ELEMENTO ?? '').trim(),
        UND: el === 'M.O' ? 'dag/kg' : String(r.UND ?? '').trim(),
        CATEGORIA: String(r.Categoria ?? '').trim(),
        ARGILA: safeNumber(r.ARGILA) ?? -1,
        CTC: safeNumber(r.CTC) ?? -1,
        REF: safeNumber(r.Ref) ?? -1,
        VALOR: safeNumber(r.Valor),
        rule_type: (el === 'Al+3' || el === 'H+Al' || el === 'm'
          ? 'upper_bound_only'
          : el === 'SB'
          ? 'lower_bound_only'
          : 'range') as 'range' | 'upper_bound_only' | 'lower_bound_only',
      };
    })
    .filter((r) => r.ELEMENTO !== '');

  const solucaoCodeMap: Record<string, string> = {
    pH: 'pH',
    'Condutividade Elétrica': 'C. E.',
    'Relação de Adsorção de Sódio - RAS': 'RAS',
    'Porcentagem de Sódio Intercambiável (%)': 'Na %',
    'Nitratos NO3': 'NO3',
    'Nitratos NO4': 'NO3',
    'Nitritos NO2': 'NO2',
    'Fosfato Diácido H2PO4': 'H2PO4',
    'Fosfato Diácido H2PO5': 'H2PO4',
    'Sulfatos SO4': 'SO4',
    'Cloretos Cl 1-': 'Cl 1-',
    'Sódio Na1+': 'Na1+',
    'Potássio K1+': 'K1+',
    'Cálcio Ca2+': 'Ca2+',
    'Magnésio Mg2+': 'Mg2+',
    'Ferro Fe3+': 'Fe3+',
    'Zinco Zn2+': 'Zn2+',
    'Cobre Cu2+': 'Cu2+',
    'Manganês Mn4+': 'Mn4+',
    'Boro B3+': 'B3+',
  };

  const dElementoSolucaoSoloRef: ElementoSolucaoRefRow[] = getRows<Record<string, unknown>>(
    'dElementoSolucaoSoloRef'
  )
    .map((r) => {
      const elName = String(r.ELEMENTO ?? '').trim();
      const codigo = solucaoCodeMap[elName] || elName;
      const isUpperOnly = codigo === 'Na1+' || codigo === 'Cl 1-' || codigo === 'HCO3-';
      const refNum = safeNumber(r.REF) ?? -1;
      let val = safeNumber(r.VALOR);
      // Phase 1.3: Na1+ unilateral ceiling (0 to 150 mg/L)
      if (codigo === 'Na1+') {
        val = refNum === 1 ? 0 : 150;
      }
      return {
        ELEMENTO: elName,
        CODIGO: codigo,
        CATEGORIA: safeNumber(r.CATEGORIA) ?? 0,
        REF: refNum,
        VALOR: val,
        rule_type: (isUpperOnly ? 'upper_bound_only' : 'range') as 'range' | 'upper_bound_only',
      };
    })
    .filter((r) => r.ELEMENTO !== '');

  // 9. Build isolated ClientTenant directory
  const clientMap = new Map<
    string,
    {
      id: string;
      nome: string;
      codigoAcesso: string;
      municipioBase: string;
      propriedadesSet: Set<string>;
      countsByType: Record<AnalysisType, number>;
      totalLaudos: number;
    }
  >();

  const ensureClient = (cli: ClienteAnaliseRow) => {
    let entry = clientMap.get(cli.clienteId);
    if (!entry) {
      const cleanCode = cli.clienteId.replace(/^CLI-/, '').slice(0, 12);
      entry = {
        id: cli.clienteId,
        nome: cli.INTERESSADO,
        codigoAcesso: `SOLO-${cleanCode}`,
        municipioBase: cli.MUNICIPIO,
        propriedadesSet: new Set<string>(),
        countsByType: {
          'PECÍOLO': 0,
          FOLHA: 0,
          SOLO: 0,
          'SOLUÇÃO': 0,
          'NEMATÓIDE': 0,
          'BIOLÓGICA': 0,
          IQS: 0,
        },
        totalLaudos: 0,
      };
      clientMap.set(cli.clienteId, entry);
    }
    if (cli.PROPRIEDADE) entry.propriedadesSet.add(cli.PROPRIEDADE);
    return entry;
  };

  const countFact = (idAnalise: number, type: AnalysisType) => {
    const cli = dClienteAnalise.get(idAnalise);
    if (!cli) return;
    const entry = ensureClient(cli);
    entry.countsByType[type] = (entry.countsByType[type] || 0) + 1;
    entry.totalLaudos += 1;
  };

  fDAE.forEach((r) => countFact(r.ID_ANALISE, 'PECÍOLO'));
  fFolha.forEach((r) => countFact(r.ID_ANALISE, 'FOLHA'));
  fSolo.forEach((r) => countFact(r.ID_ANALISE, 'SOLO'));
  fSolucaoSolo.forEach((r) => countFact(r.ID_ANALISE, 'SOLUÇÃO'));
  fBio.forEach((r) => countFact(r.ID_ANALISE, 'BIOLÓGICA'));
  fNematoides.forEach((r) => countFact(r.ID_ANALISE, 'NEMATÓIDE'));

  const clients: ClientTenant[] = [...clientMap.values()]
    .map((c) => ({
      id: c.id,
      nome: c.nome,
      codigoAcesso: c.codigoAcesso,
      municipioBase: c.municipioBase,
      propriedades: [...c.propriedadesSet].sort(),
      countsByType: c.countsByType,
      totalLaudos: c.totalLaudos,
    }))
    .sort((a, b) => b.totalLaudos - a.totalLaudos);

  stats.countsByType['PECÍOLO'] = fDAE.length;
  stats.countsByType.FOLHA = fFolha.length;
  stats.countsByType.SOLO = fSolo.length;
  stats.countsByType['SOLUÇÃO'] = fSolucaoSolo.length;
  stats.countsByType['NEMATÓIDE'] = fNematoides.length;
  stats.countsByType['BIOLÓGICA'] = fBio.length;

  return {
    dClienteAnalise,
    clients,
    fDAE,
    fFolha,
    fSolo,
    fSolucaoSolo,
    fChuvas,
    fBio,
    fNematoides,
    dAnaliseRef,
    dDAE,
    dEstagios,
    dElementoFolhaRef,
    dElementoSoloRef,
    dElementoSolucaoSoloRef,
    etlStats: stats,
  };
}

/**
 * Reconstructs a tenant-isolated DatabaseStarSchema in the browser from the private API response
 * (contains ONLY the authenticated client's rows + shared read-only references).
 */
export function hydrateTenantSchema(
  tenantPayload: TenantDataPayload,
  references: ReferencesPayload,
  permittedClients: ClientTenant[]
): DatabaseStarSchema {
  const map = new Map<number, ClienteAnaliseRow>();
  for (const row of tenantPayload.dClienteAnalise) {
    map.set(row.ID_ANALISE, row);
  }
  return {
    dClienteAnalise: map,
    clients: permittedClients,
    fDAE: tenantPayload.fDAE,
    fFolha: tenantPayload.fFolha,
    fSolo: tenantPayload.fSolo,
    fSolucaoSolo: tenantPayload.fSolucaoSolo,
    fChuvas: tenantPayload.fChuvas,
    fBio: tenantPayload.fBio,
    fNematoides: tenantPayload.fNematoides,
    dAnaliseRef: references.dAnaliseRef,
    dDAE: references.dDAE,
    dEstagios: references.dEstagios,
    dElementoFolhaRef: references.dElementoFolhaRef,
    dElementoSoloRef: references.dElementoSoloRef,
    dElementoSolucaoSoloRef: references.dElementoSolucaoSoloRef,
    etlStats: tenantPayload.etlStats,
  };
}
