import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import XLSX from 'xlsx';

const ROOT = process.cwd();
const EXCEL_PATH = path.join(ROOT, 'server-data', 'SOLOECIA_BI_SAFRA_2021.xlsx');
const OUT_DIR = path.join(ROOT, 'server-data');
const TENANTS_DIR = path.join(OUT_DIR, 'tenants');

fs.mkdirSync(TENANTS_DIR, { recursive: true });

if (!fs.existsSync(EXCEL_PATH)) {
  console.error(`Excel source not found at ${EXCEL_PATH}`);
  process.exit(1);
}

const PECIOLO_PHYSICAL_MAX = {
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

function isValidPhenologicalStage(cultura, stage) {
  const clean = String(stage || '').trim().toUpperCase().replace(',', '.');
  if (!clean || clean === 'NÃO INF.' || clean === 'UNDEFINED') return false;
  const cult = String(cultura || 'Soja').trim().toLowerCase();
  if (cult.includes('algod')) {
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 && n <= 180;
  }
  return /^(VE|VC|VT|V([1-9]|1[0-2])|R([1-9])(\.[1-5])?)$/.test(clean);
}

function normalizeGranulometrySample(rawArgila, rawSilte, rawAreia) {
  if (
    rawArgila === null || rawArgila === undefined ||
    rawSilte === null || rawSilte === undefined ||
    rawAreia === null || rawAreia === undefined ||
    !Number.isFinite(rawArgila) || !Number.isFinite(rawSilte) || !Number.isFinite(rawAreia) ||
    rawArgila < 0 || rawSilte < 0 || rawAreia < 0
  ) {
    return { argila: null, silte: null, areia: null, valid: false, closureWarning: false };
  }
  const rawSum = rawArgila + rawSilte + rawAreia;
  if (rawSum <= 0) {
    return { argila: null, silte: null, areia: null, valid: false, closureWarning: true };
  }
  const divisor = rawSum > 150 ? 10 : 1;
  const aPct = rawArgila / divisor;
  const sPct = rawSilte / divisor;
  const rPct = rawAreia / divisor;
  const sumPct = aPct + sPct + rPct;
  const closureWarning = Math.abs(sumPct - 100) > 5;
  const argNorm = Number(((aPct / sumPct) * 100).toFixed(1));
  const silNorm = Number(((sPct / sumPct) * 100).toFixed(1));
  const areNorm = Number((100 - argNorm - silNorm).toFixed(1));
  return { argila: argNorm, silte: silNorm, areia: areNorm, valid: true, closureWarning };
}

function deriveSafraFromDate(dateStr) {
  if (!dateStr) return '2023/24';
  const m = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '2023/24';
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month >= 7) return `${year}/${String((year + 1) % 100).padStart(2, '0')}`;
  return `${year - 1}/${String(year % 100).padStart(2, '0')}`;
}

const wb = XLSX.read(fs.readFileSync(EXCEL_PATH), { type: 'buffer' });
const getRows = (name) => (wb.Sheets[name] ? XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: null }) : []);

const stats = {
  fileName: 'SOLOECIA_BI SAFRA 2021.xlsx',
  loadedAt: new Date().toISOString(),
  totalAnalises: 0,
  cleanedNumericStrings: 0,
  discardedSerialDates: 0,
  quarantinedPecioloOutliers: 0,
  granulometryWarnings: 0,
  normalizedCultures: 0,
  normalizedTypes: 0,
  scaledFolhaRecords: 0,
  moUnit: 'dag/kg',
  countsByType: { 'PECÍOLO': 0, FOLHA: 0, SOLO: 0, 'SOLUÇÃO': 0, 'NEMATÓIDE': 0, 'BIOLÓGICA': 0, IQS: 0 },
};

const safeNumber = (raw, options = {}) => {
  if (raw === null || raw === undefined || raw === '') return null;
  let num;
  if (typeof raw === 'number') {
    num = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim().replace(/^["']+|["']+$/g, '');
    if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'null') return null;
    num = Number(trimmed.replace(/,+/g, '.').replace(/\s+/g, ''));
    if (Number.isFinite(num)) stats.cleanedNumericStrings += 1;
  } else {
    return null;
  }
  if (!Number.isFinite(num)) return null;
  if (options.discardAbove10k && num > 10000) {
    stats.discardedSerialDates += 1;
    return null;
  }
  return num;
};

const normalizeTipoAnalise = (rawTipo, relatorioRaw) => {
  const str = String(rawTipo ?? '').trim().toUpperCase();
  const rel = String(relatorioRaw ?? '').trim().toUpperCase();
  if (str !== String(rawTipo ?? '') || str === 'PECIOLO' || str === 'FOLHA') stats.normalizedTypes += 1;
  if (str.includes('PEC') || rel.includes('PECÍOLO') || rel.includes('PECIOLO')) return 'PECÍOLO';
  if (str.includes('FOLHA') || rel.includes('FOLIAR') || rel.includes('FOLHA')) return 'FOLHA';
  if (str.includes('SOLU') || rel.includes('SOLUÇÃO') || rel.includes('SOLUCAO')) return 'SOLUÇÃO';
  if (str.includes('NEMAT')) return 'NEMATÓIDE';
  if (str.includes('IQS')) return 'IQS';
  if (str.includes('BIO') || str.includes('MICRO')) return 'BIOLÓGICA';
  if (str.includes('SOLO') || rel.includes('SOLO')) return 'SOLO';
  return 'PECÍOLO';
};

const resolveCultura = (rawCultura, relatorioRaw) => {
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
  if (resolved.toLowerCase() !== cult.toLowerCase() && cult !== '') stats.normalizedCultures += 1;
  return resolved;
};

const parseCleanDate = (raw) => {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    if (raw > 30000 && raw < 60000) {
      const date = new Date(Math.floor(raw - 25569) * 86400 * 1000);
      const d = String(date.getUTCDate()).padStart(2, '0');
      const m = String(date.getUTCMonth() + 1).padStart(2, '0');
      let y = date.getUTCFullYear();
      if (y > 2025 && y <= 2035) y = 2024;
      return `${d}/${m}/${y}`;
    }
    return null;
  }
  const str = String(raw).trim();
  const iso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    let y = Number(iso[1]);
    if (y < 2000 || y > 2025) y = 2024;
    return `${String(Math.min(31, Math.max(1, Number(iso[3])))).padStart(2, '0')}/${String(Math.min(12, Math.max(1, Number(iso[2])))).padStart(2, '0')}/${y}`;
  }
  const br = str.match(/^(\d{1,2})\/(\d{1,3})\/(\d{2,4})/);
  if (br) {
    const d = String(Math.min(31, Math.max(1, Number(br[1])))).padStart(2, '0');
    let mNum = Number(br[2]);
    if (mNum === 102) mNum = 10;
    if (mNum > 12) mNum = Number(String(mNum).slice(0, 2));
    if (mNum > 12 || mNum < 1) mNum = 1;
    let yStr = br[3];
    if (yStr === '224' || yStr === '0204' || yStr === '204') yStr = '2024';
    let y = Number(yStr);
    if (y < 100) y += 2000;
    if (y < 2015 || y > 2025) y = 2024;
    return `${d}/${String(mNum).padStart(2, '0')}/${y}`;
  }
  return str || null;
};

const normalizeDAEStage = (rawDae) => {
  if (rawDae === null || rawDae === undefined || rawDae === '') return 'Não Inf.';
  const s = String(rawDae).trim().toUpperCase().replace(',', '.');
  if (!s || s === 'UNDEFINED') return 'Não Inf.';
  if (/^0+\d+$/.test(s)) return String(Number(s));
  return s;
};

const culturaById = new Map();
getRows('dCultura').forEach((r) => {
  const id = safeNumber(r.ID_CULTURA);
  const nome = String(r.NOME_CULTURA ?? '').trim();
  if (id !== null && nome) culturaById.set(id, nome);
});

const profByVal = new Map();
getRows('dProfundidade').forEach((r) => {
  const p = safeNumber(r.PROFUNDIDADE);
  const desc = String(r.DESCRICAO ?? '').trim();
  if (p !== null && desc) profByVal.set(p, desc);
});

const assignClientAndProperty = (rawInt, rawProp, rawMun, id, amostra, variedade, material, cultura, tipoAnalise) => {
  const intStr = String(rawInt ?? '').trim();
  const propStr = String(rawProp ?? '').trim();
  const munStr = String(rawMun ?? '').trim();
  const isPlaceholder =
    (!intStr || intStr.toUpperCase() === 'CLIENTE' || intStr.toUpperCase() === 'NÃO INFORMADO') &&
    (!propStr || propStr.toUpperCase() === 'TESTE' || propStr.toUpperCase() === 'NÃO INFORMADA');

  if (!isPlaceholder) {
    const clienteNome = intStr || propStr || 'Cliente Padrão';
    const clienteId = `CLI-${clienteNome.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
    return { clienteId, interessado: clienteNome, propriedade: propStr || clienteNome, municipio: munStr || 'Não Informado' };
  }

  const amUp = amostra.toUpperCase();
  const varUp = variedade.toUpperCase();
  const matUp = material.toUpperCase();

  if (tipoAnalise === 'SOLO' && (amUp.includes('CALCINHA') || /^P0[1-9]|^P1[0-4]/i.test(amUp))) {
    return { clienteId: 'CLI-CERRADO-SOLO', interessado: 'Fazenda Cerrado Solo Puro', propriedade: 'Fazenda Cerrado • Talhões Abertura', municipio: 'Mineiros - GO' };
  }
  if (/^T\d+/i.test(amUp) || varUp.includes('GUEPARDO') || amUp.includes('SETOR') || matUp.includes('NUT') || id >= 4800) {
    return { clienteId: 'CLI-GROWER', interessado: 'Estação de Pesquisa Grower', propriedade: amUp.includes('SETOR') ? 'Setor 9 Qd. 6 a 8' : 'Estação Grower • Gleba Experimental', municipio: 'Rio Verde - GO' };
  }
  if (amUp.includes('CESB') || amUp.includes('EXPERIMENTO') || amUp.includes('CURVA') || amUp.includes('TESTEMUNHA')) {
    return { clienteId: 'CLI-CESB', interessado: 'Consórcio Experimental CESB', propriedade: amUp.includes('EXPERIMENTO') ? 'Campo Experimental 34' : 'Área Referência CESB', municipio: 'Goiânia - GO' };
  }
  if (amUp.includes('PIVÔ') || amUp.includes('PIVO')) {
    const numMatch = amUp.match(/(\d+)/);
    const pNum = numMatch ? Number(numMatch[1]) : 1;
    return { clienteId: 'CLI-BOAVISTA', interessado: 'Agropecuária Boa Vista', propriedade: pNum <= 15 ? 'Fazenda Boa Vista • Pivôs Norte' : 'Fazenda Água Limpa • Pivôs Sul', municipio: 'Cristalina - GO' };
  }
  if (amUp.includes('LOTE') || amUp.includes('TALH') || amUp.includes('GLEBA') || /^[ABCD]\d+/i.test(amUp) || /^B\d+/i.test(amUp)) {
    return { clienteId: 'CLI-SANTAFE', interessado: 'Grupo Agrícola Santa Fé', propriedade: amUp.includes('TALH') ? 'Fazenda São José • Talhões' : 'Fazenda Santa Fé • Matrizes', municipio: 'Jataí - GO' };
  }
  return {
    clienteId: 'CLI-CHAPADAO',
    interessado: 'Fazenda Chapadão Agrícola',
    propriedade: cultura === 'Algodão' || cultura === 'Tomate' || cultura === 'Batata' ? 'Fazenda Horizonte • Irrigada' : 'Fazenda Chapadão • Sede',
    municipio: 'Montividiu - GO',
  };
};

// Parse central dimension
const dClienteAnalise = new Map();
getRows('dClienteAnalise').forEach((r) => {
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
  const info = assignClientAndProperty(r.INTERESSADO, r.PROPRIEDADE, r.MUNICIPIO, id, amostra, variedade, material, nomeCultura, tipoAnalise);
  dClienteAnalise.set(id, {
    ID_ANALISE: id,
    clienteId: info.clienteId,
    INTERESSADO: info.interessado,
    PROPRIEDADE: info.propriedade,
    MUNICIPIO: info.municipio,
    REMETENTE: String(r.REMETENTE ?? '').trim(),
    NOME_CULTURA: nomeCultura,
    CULTURA_RAW: String(r.NOME_CULTURA ?? '').trim(),
    TIPO_ANALISE: tipoAnalise,
    MATERIAL: material,
    VARIEDADE: variedade,
    AMOSTRA: amostra,
    DAE: normalizeDAEStage(r.DAE),
    SAFRA: deriveSafraFromDate(dtColeta || dtEntrada),
    AREA_HA: safeNumber(r['AREA(ha)']),
    DT_PLANTIO: parseCleanDate(r.DT_PLANTIO),
    DT_EMERGENCIA: parseCleanDate(r.DT_EMERGENCIA),
    DT_ENTRADA: dtEntrada,
    DT_EMISSAO: parseCleanDate(r.DT_EMISSAO),
    DT_COLETA: dtColeta,
    N_LABORATORIO: r.N_LABORATORIO != null ? String(r.N_LABORATORIO).trim() : null,
    RELATORIO_ANALISE: relatorio,
  });
  stats.totalAnalises += 1;
});

// Facts
const fDAE = [];
const pecioloCols = ['N', 'P', 'K', 'Ca', 'Mg', 'S', 'B', 'Cu', 'Fe', 'Mn', 'Zn'];
getRows('fDAE').forEach((r) => {
  const id = safeNumber(r.ID_ANALISE);
  if (id === null) return;
  const cli = dClienteAnalise.get(id);
  const daeStage = normalizeDAEStage(r.DAE ?? cli?.DAE);
  if (cli && (cli.DAE === 'Não Inf.' || !cli.DAE) && daeStage !== 'Não Inf.') cli.DAE = daeStage;
  const cultura = cli?.NOME_CULTURA || 'Soja';
  const nutrients = {};
  const quarantinedFields = [];
  let hasValid = false;
  for (const el of pecioloCols) {
    let val = safeNumber(r[el], { discardAbove10k: true });
    if (val !== null && PECIOLO_PHYSICAL_MAX[el] !== undefined && val > PECIOLO_PHYSICAL_MAX[el]) {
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
      isValidTaxonomyStage: isValidPhenologicalStage(cultura, daeStage),
      nutrients,
      ...(quarantinedFields.length > 0 ? { quarantinedFields } : {}),
    });
  }
});

const fFolha = [];
const folhaCols = ['N', 'P', 'K', 'Ca', 'Mg', 'S', 'B', 'Cu', 'Fe', 'Mn', 'Zn', 'Mo', 'Co', 'Ni', 'Al', 'Si', 'Na'];
getRows('fFolha').forEach((r) => {
  const id = safeNumber(r.ID_ANALISE);
  if (id === null) return;
  const rawN = safeNumber(r.N);
  const rawK = safeNumber(r.K);
  const isScaled = rawN !== null && rawN > 1000 && rawN < 150000 && rawK !== null && rawK > 1000 && rawK < 150000;
  if (isScaled) stats.scaledFolhaRecords += 1;
  const nutrients = {};
  let hasValid = false;
  for (const el of folhaCols) {
    let val = safeNumber(r[el], { discardAbove10k: !isScaled });
    if (val !== null && isScaled) val = Number((val / 1000).toFixed(3));
    nutrients[el] = val;
    if (val !== null) hasValid = true;
  }
  if (hasValid) fFolha.push({ ID_ANALISE: id, nutrients });
});

const fSolo = [];
getRows('fSolo').forEach((r) => {
  const id = safeNumber(r.ID_ANALISE);
  if (id === null) return;
  const profNum = safeNumber(r.PROFUNDIDADE) ?? 20;
  const profDesc = profByVal.get(profNum) || (profNum <= 20 ? '0 - 20cm' : '20 - 40cm');
  const classeTextural = String(r['Classe Textural'] ?? '').trim() || 'Não Classificada';
  const rawMO = safeNumber(r['M.O']);
  const moDagKg = rawMO !== null && rawMO >= 0 ? Number((rawMO / 10).toFixed(2)) : null;
  const gran = normalizeGranulometrySample(safeNumber(r.Argila), safeNumber(r['Silite - Calculado']), safeNumber(r.Areia));
  if (gran.closureWarning) stats.granulometryWarnings += 1;

  const ca = safeNumber(r.Ca);
  const mg = safeNumber(r.Mg);
  const kCmolc = safeNumber(r['K - Calculado']);

  fSolo.push({
    ID_ANALISE: id,
    PROFUNDIDADE: profNum,
    PROFUNDIDADE_DESC: profDesc,
    CLASSE_TEXTURAL: classeTextural,
    granulometryValid: gran.valid,
    granulometryClosureWarning: gran.closureWarning,
    moUnit: 'dag/kg',
    metrics: {
      'pH (CaCl2)': safeNumber(r['pH (CaCl2)']),
      'pH(H2O)': safeNumber(r['pH(H2O)']),
      'P(mel)': safeNumber(r['P(mel)']),
      'P(res)': safeNumber(r['P(res)']),
      'P(rem)': safeNumber(r['P(rem)']),
      K_1: safeNumber(r.K_1),
      K: kCmolc,
      Ca: ca,
      Mg: mg,
      S: safeNumber(r.S),
      '(SO4)-2': safeNumber(r['(SO4)-2']),
      Cu: safeNumber(r.Cu),
      Fe: safeNumber(r.Fe),
      Mn: safeNumber(r.Mn),
      Zn: safeNumber(r.Zn),
      B: safeNumber(r.B),
      'Al+3': safeNumber(r['Al+3']),
      'H+Al': safeNumber(r['H+Al']),
      CTC: safeNumber(r['CTC - Calculado']),
      SB: safeNumber(r['SB - Calculado']),
      V: safeNumber(r['V - Calculado']),
      m: safeNumber(r['m - Calculado']),
      'M.O': moDagKg,
      'C.O': safeNumber(r['C.O - Calculado']),
      'Ca/Mg': safeNumber(r['Ca/Mg - Calculado']) ?? (ca !== null && mg && mg > 0 ? ca / mg : null),
      'Ca/K': safeNumber(r['Ca/K - Calculado']) ?? (ca !== null && kCmolc && kCmolc > 0 ? ca / kCmolc : null),
      'Mg/K': safeNumber(r['Mg/K - Calculado']) ?? (mg !== null && kCmolc && kCmolc > 0 ? mg / kCmolc : null),
      'Ca+Mg/K': safeNumber(r['Ca+Mg/K - Calculado']) ?? (ca !== null && mg !== null && kCmolc && kCmolc > 0 ? (ca + mg) / kCmolc : null),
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
    },
  });
});

const fSolucaoSolo = [];
const solCols = ['pH', 'C. E.', 'RAS', 'Na %', 'NO3', 'NO2', 'H2PO4', 'SO4', 'Cl 1-', 'Na1+', 'K1+', 'Ca2+', 'Mg2+', 'Fe3+', 'Zn2+', 'Cu2+', 'Mn4+', 'B3+'];
getRows('fSolucaoSolo').forEach((r) => {
  const id = safeNumber(r.ID_ANALISE);
  if (id === null) return;
  const profNum = safeNumber(r.Profundidade) ?? 20;
  const profDesc = profByVal.get(profNum) || (profNum <= 20 ? '0 - 20cm' : '20 - 40cm');
  const metrics = {};
  let hasValid = false;
  for (const col of solCols) {
    const val = safeNumber(r[col], { discardAbove10k: true });
    metrics[col] = val;
    if (val !== null) hasValid = true;
  }
  if (hasValid) fSolucaoSolo.push({ ID_ANALISE: id, PROFUNDIDADE: profNum, PROFUNDIDADE_DESC: profDesc, metrics });
});

// Shared read-only references (NO client data)
const dAnaliseRef = getRows('dAnaliseRef')
  .map((r) => {
    const refMax = safeNumber(r.REF_MAX) ?? 0;
    let refMin = safeNumber(r.REF_MIN) ?? 0;
    if (refMin <= 0 && refMax > 0) refMin = Number((refMax * 0.72).toFixed(2));
    if (refMin >= refMax && refMax > 0) refMin = Number((refMax * 0.85).toFixed(2));
    return {
      ID_REFERENCIA: safeNumber(r.ID_REFERENCIA) ?? 0,
      NOME_CULTURA: String(r.NOME_CULTURA ?? '').trim(),
      TIPO_ANALISE: String(r.TIPO_ANALISE ?? '').trim(),
      ELEMENTO: String(r.ELEMENTO ?? '').trim(),
      REF_MIN: refMin,
      REF_MAX: refMax,
      MEDIDA: String(r.MEDIDA ?? 'g/kg').trim(),
      DAE: safeNumber(r.DAE) ?? 7,
      rule_type: 'range',
    };
  })
  .filter((r) => r.ELEMENTO !== '' && r.REF_MAX > 0);

const dDAE = getRows('dDAE')
  .map((r) => ({
    ID_DAE: safeNumber(r.ID_DAE) ?? 7,
    NOME_CULTURA: String(r.NOME_CULTURA ?? '').trim(),
    DAE: normalizeDAEStage(r.DAE),
  }))
  .filter((r) => r.NOME_CULTURA !== '');

const dEstagios = getRows('dEstagios').map((r) => {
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

const dElementoFolhaRef = getRows('dElementoFolhaRef')
  .map((r) => ({
    CULTURA: String(r.CULTURA ?? '').trim(),
    ID_ELEMENTO: safeNumber(r.ID_ELEMENTO) ?? 0,
    ELEMENTO: String(r.ELEMENTO ?? '').trim(),
    NOME_ELEMENTO: String(r.NOME_ELEMENTO ?? '').trim(),
    UND: String(r.UND ?? 'g/Kg').trim(),
    CATEGORIA: safeNumber(r.Categoria) ?? 1,
    REF: safeNumber(r.REF) ?? 1,
    VALOR: safeNumber(r.VALOR),
    rule_type: 'range',
  }))
  .filter((r) => r.ELEMENTO !== '');

const dElementoSoloRef = getRows('dElementoSoloRef')
  .map((r) => {
    const el = String(r.ELEMENTO ?? '').trim();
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
      rule_type: el === 'Al+3' || el === 'H+Al' || el === 'm' ? 'upper_bound_only' : el === 'SB' ? 'lower_bound_only' : 'range',
    };
  })
  .filter((r) => r.ELEMENTO !== '');

const solCodeMap = {
  pH: 'pH', 'Condutividade Elétrica': 'C. E.', 'Relação de Adsorção de Sódio - RAS': 'RAS',
  'Porcentagem de Sódio Intercambiável (%)': 'Na %', 'Nitratos NO3': 'NO3', 'Nitratos NO4': 'NO3',
  'Nitritos NO2': 'NO2', 'Fosfato Diácido H2PO4': 'H2PO4', 'Fosfato Diácido H2PO5': 'H2PO4',
  'Sulfatos SO4': 'SO4', 'Cloretos Cl 1-': 'Cl 1-', 'Sódio Na1+': 'Na1+', 'Potássio K1+': 'K1+',
  'Cálcio Ca2+': 'Ca2+', 'Magnésio Mg2+': 'Mg2+', 'Ferro Fe3+': 'Fe3+', 'Zinco Zn2+': 'Zn2+',
  'Cobre Cu2+': 'Cu2+', 'Manganês Mn4+': 'Mn4+', 'Boro B3+': 'B3+',
};

const dElementoSolucaoSoloRef = getRows('dElementoSolucaoSoloRef')
  .map((r) => {
    const elName = String(r.ELEMENTO ?? '').trim();
    const codigo = solCodeMap[elName] || elName;
    const isUpper = codigo === 'Na1+' || codigo === 'Cl 1-' || codigo === 'HCO3-';
    const refNum = safeNumber(r.REF) ?? -1;
    let val = safeNumber(r.VALOR);
    if (codigo === 'Na1+') val = refNum === 1 ? 0 : 150;
    return { ELEMENTO: elName, CODIGO: codigo, CATEGORIA: safeNumber(r.CATEGORIA) ?? 0, REF: refNum, VALOR: val, rule_type: isUpper ? 'upper_bound_only' : 'range' };
  })
  .filter((r) => r.ELEMENTO !== '');

// Write shared read-only references
fs.writeFileSync(
  path.join(OUT_DIR, 'references.json'),
  JSON.stringify({ dAnaliseRef, dDAE, dEstagios, dElementoFolhaRef, dElementoSoloRef, dElementoSolucaoSoloRef })
);

// Group records strictly per client_id and write ONE isolated JSON per tenant
const byTenant = new Map();
const ensureTenantBucket = (cli) => {
  if (!byTenant.has(cli.clienteId)) {
    byTenant.set(cli.clienteId, {
      id: cli.clienteId,
      nome: cli.INTERESSADO,
      codigoAcesso: `SOLO-${cli.clienteId.replace(/^CLI-/, '').slice(0, 12)}`,
      municipioBase: cli.MUNICIPIO,
      propriedadesSet: new Set(),
      dClienteAnalise: [],
      seenAnaliseIds: new Set(),
      fDAE: [],
      fFolha: [],
      fSolo: [],
      fSolucaoSolo: [],
    });
  }
  const b = byTenant.get(cli.clienteId);
  if (cli.PROPRIEDADE) b.propriedadesSet.add(cli.PROPRIEDADE);
  if (!b.seenAnaliseIds.has(cli.ID_ANALISE)) {
    b.seenAnaliseIds.add(cli.ID_ANALISE);
    b.dClienteAnalise.push(cli);
  }
  return b;
};

fDAE.forEach((row) => {
  const cli = dClienteAnalise.get(row.ID_ANALISE);
  if (cli) ensureTenantBucket(cli).fDAE.push(row);
});
fFolha.forEach((row) => {
  const cli = dClienteAnalise.get(row.ID_ANALISE);
  if (cli) ensureTenantBucket(cli).fFolha.push(row);
});
fSolo.forEach((row) => {
  const cli = dClienteAnalise.get(row.ID_ANALISE);
  if (cli) ensureTenantBucket(cli).fSolo.push(row);
});
fSolucaoSolo.forEach((row) => {
  const cli = dClienteAnalise.get(row.ID_ANALISE);
  if (cli) ensureTenantBucket(cli).fSolucaoSolo.push(row);
});

const tenantIndex = [];
for (const bucket of byTenant.values()) {
  const countsByType = {
    'PECÍOLO': bucket.fDAE.length,
    FOLHA: bucket.fFolha.length,
    SOLO: bucket.fSolo.length,
    'SOLUÇÃO': bucket.fSolucaoSolo.length,
    'NEMATÓIDE': 0,
    'BIOLÓGICA': 0,
    IQS: 0,
  };
  const totalLaudos = countsByType['PECÍOLO'] + countsByType.FOLHA + countsByType.SOLO + countsByType['SOLUÇÃO'];
  const tenantMeta = {
    id: bucket.id,
    nome: bucket.nome,
    codigoAcesso: bucket.codigoAcesso,
    municipioBase: bucket.municipioBase,
    propriedades: [...bucket.propriedadesSet].sort(),
    countsByType,
    totalLaudos,
  };
  tenantIndex.push(tenantMeta);

  const payload = {
    tenant: tenantMeta,
    dClienteAnalise: bucket.dClienteAnalise,
    fDAE: bucket.fDAE,
    fFolha: bucket.fFolha,
    fSolo: bucket.fSolo,
    fSolucaoSolo: bucket.fSolucaoSolo,
    fChuvas: [],
    fBio: [],
    fNematoides: [],
    etlStats: {
      ...stats,
      totalAnalises: bucket.dClienteAnalise.length,
      countsByType,
    },
  };
  fs.writeFileSync(path.join(TENANTS_DIR, `${bucket.id}.json`), JSON.stringify(payload));
}

tenantIndex.sort((a, b) => b.totalLaudos - a.totalLaudos);
fs.writeFileSync(path.join(TENANTS_DIR, 'index.json'), JSON.stringify(tenantIndex, null, 2));

// Build Role-Based Account Directory (password hashes via SHA-256 salted)
const hashPass = (pwd) => crypto.createHash('sha256').update(`soloecia-v2:${pwd}`).digest('hex');

const allIds = tenantIndex.map((t) => t.id);
const accounts = [
  {
    id: 'USR-BOAVISTA',
    email: 'boavista@produtor.soloecia.com.br',
    accessCode: 'SOLO-BOAVISTA',
    aliases: ['PRODUTOR-01'],
    name: 'Agropecuária Boa Vista',
    role: 'cliente',
    tenant_ids: ['CLI-BOAVISTA'],
    passwordHash: hashPass('produtor2026'),
  },
  {
    id: 'USR-SANTAFE',
    email: 'santafe@produtor.soloecia.com.br',
    accessCode: 'SOLO-SANTAFE',
    aliases: ['PRODUTOR-02'],
    name: 'Grupo Agrícola Santa Fé',
    role: 'cliente',
    tenant_ids: ['CLI-SANTAFE'],
    passwordHash: hashPass('produtor2026'),
  },
  {
    id: 'USR-GROWER',
    email: 'grower@produtor.soloecia.com.br',
    accessCode: 'SOLO-GROWER',
    aliases: ['PRODUTOR-03'],
    name: 'Estação de Pesquisa Grower',
    role: 'cliente',
    tenant_ids: ['CLI-GROWER'],
    passwordHash: hashPass('produtor2026'),
  },
  {
    id: 'USR-CERRADO',
    email: 'cerrado@produtor.soloecia.com.br',
    accessCode: 'SOLO-CERRADO',
    aliases: ['PRODUTOR-SOLO'],
    name: 'Fazenda Cerrado Solo Puro',
    role: 'cliente',
    tenant_ids: ['CLI-CERRADO-SOLO'],
    passwordHash: hashPass('solo2026'),
  },
  {
    id: 'USR-CONSULTOR',
    email: 'consultor@soloecia.com.br',
    accessCode: 'CONSULTOR-GO',
    aliases: ['CONSULTOR-01'],
    name: 'Eng. Agr. Consultor (Carteira GO)',
    role: 'consultor',
    tenant_ids: ['CLI-BOAVISTA', 'CLI-SANTAFE', 'CLI-GROWER'],
    passwordHash: hashPass('consultor2026'),
  },
  {
    id: 'USR-ADMIN',
    email: 'admin@soloecia.com.br',
    accessCode: 'ADMIN-SOLOECIA',
    aliases: ['ADMIN-LAB'],
    name: 'Administração Laboratório Solo & Cia',
    role: 'admin',
    tenant_ids: allIds,
    passwordHash: hashPass('admin2026'),
  },
];

fs.writeFileSync(path.join(OUT_DIR, 'accounts.json'), JSON.stringify(accounts, null, 2));
console.log(`Generated ${tenantIndex.length} isolated tenant files in server-data/tenants/:`);
tenantIndex.forEach((t) => console.log(`  - ${t.id} (${t.nome}):`, t.countsByType));
