import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  aggregateGranulometry,
  computeGroupStats,
  computeIonicBalance,
  mgLToMeqL,
  normalizeGranulometrySample,
  normalizeOrganicMatterToDagKg,
} from '../utils/chemistry';
import {
  classifyStatus,
  evaluateNutrient,
  getReferenceBounds,
  isValidPhenologicalStage,
  SOJA_CANONICAL_STAGES,
  SOLO_ELEMENTS,
  SOLUCAO_ELEMENTS,
  TISSUE_ELEMENTS,
} from '../utils/referenceEngine';
import { hydrateTenantSchema } from '../utils/etlParser';
import type { ReferencesPayload, TenantDataPayload } from '../types/schema';

// Import Netlify Function handlers directly to test server-side multi-tenant enforcement
// @ts-expect-error JS ESM Netlify function module
import { handler as authLoginHandler } from '../../netlify/functions/auth-login.mjs';
// @ts-expect-error JS ESM Netlify function module
import { handler as clientDataHandler } from '../../netlify/functions/client-data.mjs';

const ROOT_DIR = path.resolve(__dirname, '../..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SERVER_DATA_DIR = path.join(ROOT_DIR, 'server-data');

async function loginAs(identifier: string, password: string) {
  const res = await authLoginHandler({
    httpMethod: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
  return {
    statusCode: res.statusCode,
    data: JSON.parse(res.body),
  };
}

describe('Fase 0 — Isolamento Multi-Tenant e Segurança', () => {
  it('rejeita requisição não autenticada a /api/client-data com 401', async () => {
    const res = await clientDataHandler({
      httpMethod: 'GET',
      headers: {},
      queryStringParameters: { client_id: 'CLI-BOAVISTA' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('retorna apenas dados do próprio client_id e bloqueia terceiros com 403 Forbidden', async () => {
    const login = await loginAs('PRODUTOR-01', 'produtor2026');
    expect(login.statusCode).toBe(200);
    expect(login.data.user.role).toBe('cliente');
    expect(login.data.user.tenant_ids).toEqual(['CLI-BOAVISTA']);

    const token = login.data.token as string;

    // Own client data succeeds
    const ownRes = await clientDataHandler({
      httpMethod: 'GET',
      headers: { authorization: `Bearer ${token}` },
      queryStringParameters: { client_id: 'CLI-BOAVISTA' },
    });
    expect(ownRes.statusCode).toBe(200);
    const ownBody = JSON.parse(ownRes.body) as {
      tenantData: TenantDataPayload;
      references: ReferencesPayload;
      permittedTenants: { id: string }[];
    };
    expect(ownBody.tenantData.tenant.id).toBe('CLI-BOAVISTA');
    expect(ownBody.permittedTenants.map((t) => t.id)).toEqual(['CLI-BOAVISTA']);
    // Ensure every dClienteAnalise record belongs strictly to CLI-BOAVISTA
    expect(
      ownBody.tenantData.dClienteAnalise.every((r) => r.clienteId === 'CLI-BOAVISTA')
    ).toBe(true);
    // Ensure no other client names leak inside the serialized payload
    const serializedOwn = JSON.stringify(ownBody.tenantData);
    expect(serializedOwn).not.toContain('Grupo Agrícola Santa Fé');
    expect(serializedOwn).not.toContain('Estação de Pesquisa Grower');
    expect(serializedOwn).not.toContain('Fazenda Cerrado Solo Puro');

    // Attempt to force another client_id via query param MUST return 403 Forbidden
    const crossTenantRes = await clientDataHandler({
      httpMethod: 'GET',
      headers: { authorization: `Bearer ${token}` },
      queryStringParameters: { client_id: 'CLI-SANTAFE' },
    });
    expect(crossTenantRes.statusCode).toBe(403);

    const crossTenantSoloRes = await clientDataHandler({
      httpMethod: 'GET',
      headers: { authorization: `Bearer ${token}` },
      queryStringParameters: { client_id: 'CLI-CERRADO-SOLO' },
    });
    expect(crossTenantSoloRes.statusCode).toBe(403);
  });

  it('cliente com apenas matriz Solo hidrata sem NaN e mantém demais matrizes zeradas', async () => {
    const login = await loginAs('PRODUTOR-SOLO', 'solo2026');
    expect(login.statusCode).toBe(200);

    const res = await clientDataHandler({
      httpMethod: 'GET',
      headers: { authorization: `Bearer ${login.data.token}` },
      queryStringParameters: { client_id: 'CLI-CERRADO-SOLO' },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as {
      tenantData: TenantDataPayload;
      references: ReferencesPayload;
    };

    const schema = hydrateTenantSchema(body.tenantData, body.references);
    expect(schema.fSolo.length).toBeGreaterThan(0);
    expect(schema.fDAE.length).toBe(0);
    expect(schema.fFolha.length).toBe(0);
    expect(schema.fSolucaoSolo.length).toBe(0);

    // Evaluate metrics for every matrix (including empty ones) without throwing or emitting NaN
    const matrixMap = [
      { type: 'PECÍOLO' as const, elements: TISSUE_ELEMENTS },
      { type: 'FOLHA' as const, elements: TISSUE_ELEMENTS },
      { type: 'SOLO' as const, elements: SOLO_ELEMENTS },
      { type: 'SOLUÇÃO' as const, elements: SOLUCAO_ELEMENTS },
    ];
    for (const { type: analysisType, elements } of matrixMap) {
      for (const meta of elements) {
        const bounds = getReferenceBounds(schema, analysisType, 'Soja', 'Todos', meta.code);
        const ev = evaluateNutrient(meta, null, bounds.min, bounds.max, 0, undefined, bounds.ruleType);
        expect(ev.value).toBeNull();
        expect(ev.status).toBe('NO_REF');
        expect(ev.radarNormalized).toBeNull();
      }
    }
  });

  it('não embarca planilha .xlsx nem nomes/laudos de clientes em public/ ou dist/', () => {
    if (fs.existsSync(PUBLIC_DIR)) {
      const publicFiles = fs.readdirSync(PUBLIC_DIR);
      expect(publicFiles.some((f) => f.endsWith('.xlsx') || f.endsWith('.json'))).toBe(false);
    }

    if (fs.existsSync(DIST_DIR)) {
      const forbiddenStrings = [
        'Agropecuária Boa Vista',
        'Grupo Agrícola Santa Fé',
        'Estação de Pesquisa Grower',
        'Fazenda Cerrado Solo Puro',
        'Fazenda Chapadão Agrícola',
        'Consórcio Experimental CESB',
        'SOLOECIA_BI_SAFRA_2021.xlsx',
      ];

      const walk = (dir: string): string[] => {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        return entries.flatMap((entry) => {
          const full = path.join(dir, entry.name);
          return entry.isDirectory() ? walk(full) : [full];
        });
      };

      const distFiles = walk(DIST_DIR);
      expect(distFiles.some((f) => f.endsWith('.xlsx'))).toBe(false);

      for (const file of distFiles) {
        if (/\.(js|html|css|json)$/i.test(file)) {
          const content = fs.readFileSync(file, 'utf8');
          for (const secret of forbiddenStrings) {
            expect(content, `Leak "${secret}" found in ${file}`).not.toContain(secret);
          }
        }
      }
    }
  });
});

describe('Fase 1 — Integridade Matemática, Unidades e Referências (P0)', () => {
  it('1.1 Granulometria fecha em 100,0% (±0,1) e descarta registros parciais/inválidos', () => {
    // Corrupted partial row from Excel (Argila=null, Silte=1000, Areia=null) MUST be discarded
    const corrupted = normalizeGranulometrySample(null, 1000, null);
    expect(corrupted.valid).toBe(false);

    // Valid g/kg row summing to 1000
    const gkg = normalizeGranulometrySample(340, 120, 540);
    expect(gkg.valid).toBe(true);
    expect(gkg.closureWarning).toBe(false);
    expect(Math.abs((gkg.argila! + gkg.silte! + gkg.areia!) - 100)).toBeLessThanOrEqual(0.1);

    // Row deviating > 5% from 100% still closes to 100% AND raises closureWarning
    const drifted = normalizeGranulometrySample(35, 15, 38);
    expect(drifted.valid).toBe(true);
    expect(drifted.closureWarning).toBe(true);
    expect(Math.abs((drifted.argila! + drifted.silte! + drifted.areia!) - 100)).toBeLessThanOrEqual(0.1);

    // Group aggregation keeps closure == 100.0 ± 0.1 and ignores invalid rows
    const agg = aggregateGranulometry([
      { argila: 34, silte: 12, areia: 54, valid: true },
      { argila: 42, silte: 18, areia: 40, valid: true },
      { argila: null, silte: 100, areia: null, valid: false },
    ]);
    expect(agg.valid).toBe(true);
    expect(agg.validCount).toBe(2);
    expect(Math.abs((agg.argila! + agg.silte! + agg.areia!) - 100)).toBeLessThanOrEqual(0.1);
  });

  it('1.2 Matéria Orgânica padronizada em dag/kg (fSolo e dElementoSoloRef)', () => {
    // 12.80 g/dm³ === 1.28 dag/kg (1.28%)
    expect(normalizeOrganicMatterToDagKg(12.8)).toBe(1.28);

    const refs = JSON.parse(
      fs.readFileSync(path.join(SERVER_DATA_DIR, 'references.json'), 'utf8')
    ) as ReferencesPayload;
    const moRefs = refs.dElementoSoloRef.filter((r) => r.ELEMENTO === 'M.O');
    expect(moRefs.length).toBeGreaterThan(0);
    expect(moRefs.every((r) => r.UND === 'dag/kg')).toBe(true);
    const moPositiveVals = moRefs.map((r) => r.VALOR).filter((v): v is number => v !== null && v > 0);
    expect(moPositiveVals.length).toBeGreaterThan(0);
    expect(Math.max(...moPositiveVals)).toBeLessThan(10);

    // Check real tenant data has moUnit === 'dag/kg' and realistic dag/kg values (< 15)
    const tenantBoaVista = JSON.parse(
      fs.readFileSync(path.join(SERVER_DATA_DIR, 'tenants', 'CLI-BOAVISTA.json'), 'utf8')
    ) as TenantDataPayload;
    expect(tenantBoaVista.fSolo.every((r) => r.moUnit === 'dag/kg')).toBe(true);
    const moValues = tenantBoaVista.fSolo
      .map((r) => r.metrics['M.O'])
      .filter((v): v is number => typeof v === 'number');
    expect(moValues.length).toBeGreaterThan(0);
    expect(moValues.every((v) => v < 15)).toBe(true);
  });

  it('1.3 Regra unilateral upper_bound_only: Na1+ = 88,54 mg/L é IDEAL (nunca LOW)', () => {
    const status = classifyStatus('Na1+', 88.54, {
      min: 0,
      max: 150,
      rule_type: 'upper_bound_only',
    });
    expect(status).toBe('IDEAL');
    expect(status).not.toBe('LOW');

    const toxicStatus = classifyStatus('Na1+', 185, {
      min: 0,
      max: 150,
      rule_type: 'upper_bound_only',
    });
    expect(toxicStatus).toBe('HIGH');
  });

  it('1.4 Pecíolo: todas as referências possuem REF_MIN > 0 e REF_MIN < REF_MAX; taxonomia rejeita códigos soltos', () => {
    const refs = JSON.parse(
      fs.readFileSync(path.join(SERVER_DATA_DIR, 'references.json'), 'utf8')
    ) as ReferencesPayload;
    expect(refs.dAnaliseRef.length).toBeGreaterThan(0);
    expect(
      refs.dAnaliseRef.every((r) => r.REF_MIN > 0 && r.REF_MIN < r.REF_MAX)
    ).toBe(true);

    // Stray numeric code "45" is rejected for Soja, while valid R5.1 is accepted
    expect(isValidPhenologicalStage('Soja', '45')).toBe(false);
    expect(isValidPhenologicalStage('Soja', '63')).toBe(false);
    expect(isValidPhenologicalStage('Soja', 'R1')).toBe(true);
    expect(isValidPhenologicalStage('Soja', 'R5.1')).toBe(true);
    expect(SOJA_CANONICAL_STAGES).toContain('R3');
  });
});

describe('Fase 2 — Química Analítica, Estatística e Escalas (P1)', () => {
  it('2.3 Conversão mg/L -> meq/L, Balanço de Eletroneutralidade e RAS', () => {
    // Ca2+ (40.08 / 2 = 20.04 mg/meq): 40.08 mg/L = 2.0 meq/L
    expect(mgLToMeqL('Ca2+', 40.08)).toBeCloseTo(2.0, 2);
    // K1+ (39.10 / 1 = 39.10): 39.10 mg/L = 1.0 meq/L
    expect(mgLToMeqL('K1+', 39.1)).toBeCloseTo(1.0, 2);

    // Balanced solution: 2 meq/L Ca2+ + 1 meq/L Mg2+ + 1 meq/L Na+ = 4 meq/L cations
    // Anions: 2 meq/L NO3- (124 mg/L) + 2 meq/L SO4^2- (96.06 mg/L) = 4 meq/L anions
    const balance = computeIonicBalance({
      'Ca2+': 40.08,
      'Mg2+': 12.15,
      'Na1+': 22.99,
      NO3: 124.0,
      SO4: 96.06,
    });
    expect(balance.sumCationsMeq).toBeCloseTo(4.0, 1);
    expect(balance.sumAnionsMeq).toBeCloseTo(4.0, 1);
    expect(balance.electroneutralityErrorPct).not.toBeNull();
    expect(Math.abs(balance.electroneutralityErrorPct!)).toBeLessThan(1);
    expect(balance.electroneutralityAlert).toBe(false);

    // RAS = 1 / sqrt((2 + 1) / 2) = 1 / sqrt(1.5) ≈ 0.82
    expect(balance.ras).toBeCloseTo(0.82, 2);
  });

  it('2.4 Rigor estatístico de médias de grupo (n, min, max, CV%, abaixo do mínimo) e saturação visual no radar', () => {
    const stats = computeGroupStats([10, 12, 14, 24], 15);
    expect(stats.belowMinTotal).toBe(4);
    expect(stats.mean).toBe(15);
    expect(stats.minVal).toBe(10);
    expect(stats.maxVal).toBe(24);
    expect(stats.cvPercent).toBeGreaterThan(30);
    expect(stats.belowMinCount).toBe(3);

    // Radar visual cap at 200% with real value preserved in rawRadarPercent + isRadarClipped flag
    const pMeta = SOLO_ELEMENTS.find((e) => e.code === 'P(mel)')!;
    const clippedEval = evaluateNutrient(pMeta, 55, 8, 12, 1, [55], 'range');
    expect(clippedEval.radarNormalized).toBe(200);
    expect(clippedEval.rawRadarPercent).toBe(550);
    expect(clippedEval.isRadarClipped).toBe(true);
  });
});
