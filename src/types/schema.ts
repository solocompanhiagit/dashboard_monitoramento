export type AnalysisType =
  | 'PECÍOLO'
  | 'FOLHA'
  | 'SOLO'
  | 'SOLUÇÃO'
  | 'NEMATÓIDE'
  | 'BIOLÓGICA'
  | 'IQS';

export type NutrientStatus = 'LOW' | 'IDEAL' | 'HIGH' | 'NO_REF';

export type RuleType = 'range' | 'upper_bound_only' | 'lower_bound_only';

export type UserRole = 'cliente' | 'consultor' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  tenant_ids: string[];
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export interface ClienteAnaliseRow {
  ID_ANALISE: number;
  clienteId: string;
  INTERESSADO: string;
  PROPRIEDADE: string;
  MUNICIPIO: string;
  REMETENTE: string;
  NOME_CULTURA: string;
  CULTURA_RAW: string;
  TIPO_ANALISE: AnalysisType;
  MATERIAL: string;
  VARIEDADE: string;
  AMOSTRA: string;
  DAE: string;
  SAFRA: string;
  AREA_HA: number | null;
  DT_PLANTIO: string | null;
  DT_EMERGENCIA: string | null;
  DT_ENTRADA: string | null;
  DT_EMISSAO: string | null;
  DT_COLETA: string | null;
  N_LABORATORIO: string | null;
  RELATORIO_ANALISE: string;
}

export interface ClientTenant {
  id: string;
  nome: string;
  codigoAcesso: string;
  municipioBase: string;
  propriedades: string[];
  countsByType: Record<AnalysisType, number>;
  totalLaudos: number;
  isAnonymizedSegment?: boolean;
}

export interface DAERow {
  ID_ANALISE: number;
  DAE: string;
  isValidTaxonomyStage: boolean;
  nutrients: Record<string, number | null>;
  quarantinedFields?: string[];
}

export interface FolhaRow {
  ID_ANALISE: number;
  nutrients: Record<string, number | null>;
}

export interface SoloRow {
  ID_ANALISE: number;
  PROFUNDIDADE: number;
  PROFUNDIDADE_DESC: string;
  CLASSE_TEXTURAL: string;
  granulometryValid: boolean;
  granulometryClosureWarning: boolean;
  moUnit: 'dag/kg';
  metrics: Record<string, number | null>;
}

export interface SolucaoSoloRow {
  ID_ANALISE: number;
  PROFUNDIDADE: number;
  PROFUNDIDADE_DESC: string;
  metrics: Record<string, number | null>;
}

export interface ChuvaRow {
  ID_ANALISE?: number;
  DT_CHUVA: string;
  MM_CHUVA: number;
}

export interface BioRow {
  ID_ANALISE: number;
  betaGlicosidase: number | null;
  arilsulfatase: number | null;
  iqs: number | null;
}

export interface NematoideRow {
  ID_ANALISE: number;
  especie: string;
  populacao: number | null;
}

export interface AnaliseRefRow {
  ID_REFERENCIA: number;
  NOME_CULTURA: string;
  TIPO_ANALISE: string;
  ELEMENTO: string;
  REF_MIN: number;
  REF_MAX: number;
  MEDIDA: string;
  DAE: number;
  rule_type: RuleType;
}

export interface DAEMappingRow {
  ID_DAE: number;
  NOME_CULTURA: string;
  DAE: string;
}

export interface EstagioRow {
  ID_ESTAGIO: number;
  ID_CULTURA: number;
  NOME_CULTURA: string;
  FASE: string;
  ESTAGIOS: string;
  DIAS: number | null;
}

export interface ElementoFolhaRefRow {
  CULTURA: string;
  ID_ELEMENTO: number;
  ELEMENTO: string;
  NOME_ELEMENTO: string;
  UND: string;
  CATEGORIA: number;
  REF: number;
  VALOR: number | null;
  rule_type?: RuleType;
}

export interface ElementoSoloRefRow {
  ID_ELEMENTO: number;
  ELEMENTO: string;
  NOME_ELEMENTO: string;
  UND: string;
  CATEGORIA: string;
  ARGILA: number;
  CTC: number;
  REF: number;
  VALOR: number | null;
  rule_type?: RuleType;
}

export interface ElementoSolucaoRefRow {
  ELEMENTO: string;
  CODIGO: string;
  CATEGORIA: number;
  REF: number;
  VALOR: number | null;
  rule_type: RuleType;
}

export interface ETLStats {
  fileName: string;
  loadedAt: string;
  totalAnalises: number;
  cleanedNumericStrings: number;
  discardedSerialDates: number;
  quarantinedPecioloOutliers: number;
  granulometryWarnings: number;
  normalizedCultures: number;
  normalizedTypes: number;
  scaledFolhaRecords: number;
  moUnit: 'dag/kg';
  countsByType: Record<AnalysisType, number>;
}

export interface ReferencesPayload {
  dAnaliseRef: AnaliseRefRow[];
  dDAE: DAEMappingRow[];
  dEstagios: EstagioRow[];
  dElementoFolhaRef: ElementoFolhaRefRow[];
  dElementoSoloRef: ElementoSoloRefRow[];
  dElementoSolucaoSoloRef: ElementoSolucaoRefRow[];
}

export interface TenantDataPayload {
  tenant: ClientTenant;
  dClienteAnalise: ClienteAnaliseRow[];
  fDAE: DAERow[];
  fFolha: FolhaRow[];
  fSolo: SoloRow[];
  fSolucaoSolo: SolucaoSoloRow[];
  fChuvas: ChuvaRow[];
  fBio: BioRow[];
  fNematoides: NematoideRow[];
  etlStats: ETLStats;
}

export interface DatabaseStarSchema {
  dClienteAnalise: Map<number, ClienteAnaliseRow>;
  clients: ClientTenant[];
  fDAE: DAERow[];
  fFolha: FolhaRow[];
  fSolo: SoloRow[];
  fSolucaoSolo: SolucaoSoloRow[];
  fChuvas: ChuvaRow[];
  fBio: BioRow[];
  fNematoides: NematoideRow[];
  dAnaliseRef: AnaliseRefRow[];
  dDAE: DAEMappingRow[];
  dEstagios: EstagioRow[];
  dElementoFolhaRef: ElementoFolhaRefRow[];
  dElementoSoloRef: ElementoSoloRefRow[];
  dElementoSolucaoSoloRef: ElementoSolucaoRefRow[];
  etlStats: ETLStats;
}

export interface NutrientEvaluation {
  code: string;
  name: string;
  unit: string;
  group: 'MACRO' | 'MICRO' | 'COMPLEMENTAR';
  ruleType: RuleType;
  value: number | null;
  refMin: number | null;
  refMax: number | null;
  refMid: number | null;
  status: NutrientStatus;
  deficitPercent: number;
  excessPercent: number;
  radarNormalized: number | null; // 0..200 visual ceiling
  rawRadarPercent: number | null; // Unclipped real % for tooltips
  isRadarClipped: boolean;
  sampleCount: number;
  minVal: number | null;
  maxVal: number | null;
  cvPercent: number | null;
  belowMinCount: number;
  belowMinTotal: number;
}

export interface FilterState {
  clienteId: string;
  tipoAnalise: AnalysisType;
  safra: string;
  cultura: string;
  propriedade: string;
  variedade: string;
  texturaSolo: string;
  dae: string;
  amostraMode: 'GROUP_AVG' | string;
  profundidadeSolo: string;
}

export type ActiveTab = 'OVERVIEW' | 'RADAR_PHENOLOGY' | 'INTEGRATED_SOIL' | 'SAMPLE_MATRIX';
