import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Compass,
  Droplets,
  Layers,
  Leaf,
  Loader2,
  Sprout,
  Table2,
} from 'lucide-react';
import {
  ActiveTab,
  AnalysisType,
  AuthSession,
  DatabaseStarSchema,
  FilterState,
  NutrientEvaluation,
} from './types/schema';
import { hydrateTenantSchema, parseWorkbookBuffer } from './utils/etlParser';
import {
  evaluateNutrient,
  getReferenceBounds,
  getStageOrderScore,
  SOLO_ELEMENTS,
  SOLUCAO_ELEMENTS,
  TISSUE_ELEMENTS,
} from './utils/referenceEngine';
import {
  apiFetchClientData,
  clearAllClientCaches,
  getStoredSession,
} from './services/apiClient';
import { exportExecutiveCsv } from './utils/exportReport';
import { LoginScreen } from './components/LoginScreen';
import { HeaderBar } from './components/HeaderBar';
import { ClientPortalModal } from './components/ClientPortalModal';
import { CropPhenologyDiagram } from './components/CropPhenologyDiagram';
import { Tab1OverviewBullet } from './components/Tab1OverviewBullet';
import { Tab2FoliarBalance } from './components/Tab2FoliarBalance';
import { Tab2RadarPhenology } from './components/Tab2RadarPhenology';
import { Tab2SoilFertilityProfile } from './components/Tab2SoilFertilityProfile';
import { Tab2SoilSolutionBalance } from './components/Tab2SoilSolutionBalance';
import { Tab3IntegratedSoilLeaf } from './components/Tab3IntegratedSoilLeaf';
import { MatrixSampleItem, Tab4SampleMatrix } from './components/Tab4SampleMatrix';
import { ExpansionModuleEmptyState } from './components/ExpansionModuleEmptyState';

const DEFAULT_FILTERS: FilterState = {
  clienteId: '',
  tipoAnalise: 'PECÍOLO',
  safra: 'TODAS',
  cultura: 'Soja',
  propriedade: 'TODOS',
  variedade: 'TODOS',
  texturaSolo: 'TODOS',
  dae: 'TODOS',
  amostraMode: 'GROUP_AVG',
  profundidadeSolo: 'ALL',
};

export const App: React.FC = () => {
  const [session, setSession] = useState<AuthSession | null>(() => getStoredSession());
  const [db, setDb] = useState<DatabaseStarSchema | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isDark, setIsDark] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('OVERVIEW');
  const [clientModalOpen, setClientModalOpen] = useState<boolean>(false);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);

  // Load ONLY the authenticated tenant's isolated payload from /api/client-data
  const loadTenantFromApi = async (activeSession: AuthSession, targetClientId: string) => {
    setLoading(true);
    setError(null);
    setDb(null);
    try {
      const { tenantData, references, permittedTenants } = await apiFetchClientData(
        activeSession.token,
        targetClientId
      );
      const hydrated = hydrateTenantSchema(tenantData, references, permittedTenants);
      setDb(hydrated);

      const counts = tenantData.tenant.countsByType;
      const firstAvailableType: AnalysisType =
        counts['PECÍOLO'] > 0
          ? 'PECÍOLO'
          : counts.FOLHA > 0
          ? 'FOLHA'
          : counts.SOLO > 0
          ? 'SOLO'
          : counts['SOLUÇÃO'] > 0
          ? 'SOLUÇÃO'
          : 'SOLO';

      setFilters({
        ...DEFAULT_FILTERS,
        clienteId: tenantData.tenant.id,
        tipoAnalise: firstAvailableType,
      });
      setActiveTab('OVERVIEW');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar dados do cliente.';
      setError(msg);
      if (msg.includes('Sessão expirada')) {
        setSession(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!session) {
      setDb(null);
      return;
    }
    const initialClientId = session.user.tenant_ids[0];
    if (initialClientId) {
      loadTenantFromApi(session, initialClientId);
    }
  }, [session]);

  const handleLogout = () => {
    clearAllClientCaches(false);
    setDb(null);
    setFilters(DEFAULT_FILTERS);
    setActiveTab('OVERVIEW');
    setSession(null);
  };

  // Switch active client (only permitted for consultor/admin) with strict cache wipe
  const handleSelectClient = (clientId: string) => {
    if (!session || session.user.role === 'cliente') return;
    clearAllClientCaches(true);
    setDb(null);
    setFilters(DEFAULT_FILTERS);
    loadTenantFromApi(session, clientId);
  };

  // Admin-only live Excel preview upload
  const handleUploadFile = async (file: File) => {
    if (!session || session.user.role !== 'admin') return;
    try {
      setLoading(true);
      const buf = await file.arrayBuffer();
      const parsed = parseWorkbookBuffer(buf, file.name);
      setDb(parsed);
      const firstClient = parsed.clients[0];
      const counts = firstClient?.countsByType;
      const nextType: AnalysisType =
        counts && counts['PECÍOLO'] > 0
          ? 'PECÍOLO'
          : counts && counts.FOLHA > 0
          ? 'FOLHA'
          : counts && counts.SOLO > 0
          ? 'SOLO'
          : 'PECÍOLO';

      setFilters({
        ...DEFAULT_FILTERS,
        clienteId: firstClient ? firstClient.id : 'CLI-BOAVISTA',
        tipoAnalise: nextType,
      });
      setLoading(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível ler o arquivo Excel enviado.'
      );
      setLoading(false);
    }
  };

  const handleUpdateFilter = <K extends keyof FilterState>(
    key: K,
    value: FilterState[K]
  ) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'tipoAnalise') {
        next.safra = 'TODAS';
        next.propriedade = 'TODOS';
        next.variedade = 'TODOS';
        next.texturaSolo = 'TODOS';
        next.dae = 'TODOS';
        next.amostraMode = 'GROUP_AVG';
        next.profundidadeSolo = 'ALL';
      } else if (key === 'safra' || key === 'cultura') {
        next.propriedade = 'TODOS';
        next.variedade = 'TODOS';
        next.dae = 'TODOS';
        next.amostraMode = 'GROUP_AVG';
      } else if (key === 'propriedade') {
        next.variedade = 'TODOS';
        next.texturaSolo = 'TODOS';
        next.amostraMode = 'GROUP_AVG';
      } else if (
        key === 'variedade' ||
        key === 'texturaSolo' ||
        key === 'dae' ||
        key === 'profundidadeSolo'
      ) {
        next.amostraMode = 'GROUP_AVG';
      }
      return next;
    });
  };

  const handleResetFilters = () => {
    setFilters((prev) => ({
      ...prev,
      safra: 'TODAS',
      propriedade: 'TODOS',
      variedade: 'TODOS',
      texturaSolo: 'TODOS',
      dae: 'TODOS',
      amostraMode: 'GROUP_AVG',
      profundidadeSolo: 'ALL',
    }));
  };

  const activeClient = useMemo(() => {
    if (!db) return null;
    return db.clients.find((c) => c.id === filters.clienteId) || db.clients[0] || null;
  }, [db, filters.clienteId]);

  const activeClientCounts = useMemo<Record<AnalysisType, number>>(() => {
    if (!db) {
      return {
        'PECÍOLO': 0,
        FOLHA: 0,
        SOLO: 0,
        'SOLUÇÃO': 0,
        'NEMATÓIDE': 0,
        'BIOLÓGICA': 0,
        IQS: 0,
      };
    }
    if (activeClient) return activeClient.countsByType;
    return db.etlStats.countsByType;
  }, [db, activeClient]);

  const hasIntegratedSoilTissue =
    activeClientCounts.SOLO > 0 &&
    (activeClientCounts.FOLHA > 0 || activeClientCounts['PECÍOLO'] > 0);

  useEffect(() => {
    if (activeTab === 'INTEGRATED_SOIL' && !hasIntegratedSoilTissue) {
      setActiveTab('OVERVIEW');
    }
  }, [activeTab, hasIntegratedSoilTissue]);

  // Unified records scoped strictly to active tenant
  const baseRecordsForType = useMemo<MatrixSampleItem[]>(() => {
    if (!db) return [];

    const matchesClient = (idAnalise: number): boolean => {
      if (!filters.clienteId) return true;
      const cli = db.dClienteAnalise.get(idAnalise);
      return cli?.clienteId === filters.clienteId;
    };

    if (filters.tipoAnalise === 'PECÍOLO') {
      return db.fDAE
        .filter((r) => matchesClient(r.ID_ANALISE))
        .map((r, idx) => {
          const cli = db.dClienteAnalise.get(r.ID_ANALISE);
          return {
            sampleKey: `PEC::${r.ID_ANALISE}::${idx}`,
            idAnalise: r.ID_ANALISE,
            amostra: cli?.AMOSTRA || `Amostra #${r.ID_ANALISE}`,
            propriedade: cli?.PROPRIEDADE || 'Não Informada',
            interessado: cli?.INTERESSADO || 'Não Informado',
            variedade: cli?.VARIEDADE || 'Não Informada',
            cultura: cli?.NOME_CULTURA || 'Soja',
            dae: r.DAE !== 'Não Inf.' ? r.DAE : cli?.DAE || 'R1',
            dtColeta: cli?.DT_COLETA || cli?.DT_ENTRADA || '—',
            nutrients: r.nutrients,
          };
        });
    }

    if (filters.tipoAnalise === 'FOLHA') {
      return db.fFolha
        .filter((r) => matchesClient(r.ID_ANALISE))
        .map((r, idx) => {
          const cli = db.dClienteAnalise.get(r.ID_ANALISE);
          return {
            sampleKey: `FOL::${r.ID_ANALISE}::${idx}`,
            idAnalise: r.ID_ANALISE,
            amostra: cli?.AMOSTRA || `Amostra #${r.ID_ANALISE}`,
            propriedade: cli?.PROPRIEDADE || 'Não Informada',
            interessado: cli?.INTERESSADO || 'Não Informado',
            variedade: cli?.VARIEDADE || 'Não Informada',
            cultura: cli?.NOME_CULTURA || 'Soja',
            dae: cli?.DAE || 'R1',
            dtColeta: cli?.DT_COLETA || cli?.DT_ENTRADA || '—',
            nutrients: r.nutrients,
          };
        });
    }

    if (filters.tipoAnalise === 'SOLO') {
      return db.fSolo
        .filter((r) => matchesClient(r.ID_ANALISE))
        .map((r, idx) => {
          const cli = db.dClienteAnalise.get(r.ID_ANALISE);
          return {
            sampleKey: `SOL::${r.ID_ANALISE}::${r.PROFUNDIDADE}::${idx}`,
            idAnalise: r.ID_ANALISE,
            amostra: `${cli?.AMOSTRA || `Lote #${r.ID_ANALISE}`} (${r.PROFUNDIDADE_DESC})`,
            propriedade: cli?.PROPRIEDADE || 'Não Informada',
            interessado: cli?.INTERESSADO || 'Não Informado',
            variedade: r.CLASSE_TEXTURAL || 'Não Classificada',
            cultura: cli?.NOME_CULTURA || 'Solo',
            dae: r.PROFUNDIDADE_DESC,
            dtColeta: cli?.DT_COLETA || cli?.DT_ENTRADA || '—',
            nutrients: r.metrics,
          };
        });
    }

    if (filters.tipoAnalise === 'SOLUÇÃO') {
      return db.fSolucaoSolo
        .filter((r) => matchesClient(r.ID_ANALISE))
        .map((r, idx) => {
          const cli = db.dClienteAnalise.get(r.ID_ANALISE);
          return {
            sampleKey: `SSOL::${r.ID_ANALISE}::${idx}`,
            idAnalise: r.ID_ANALISE,
            amostra: cli?.AMOSTRA || `Solução #${r.ID_ANALISE}`,
            propriedade: cli?.PROPRIEDADE || 'Não Informada',
            interessado: cli?.INTERESSADO || 'Não Informado',
            variedade: cli?.NOME_CULTURA || 'Cultura Geral',
            cultura: cli?.NOME_CULTURA || 'Soja',
            dae: r.PROFUNDIDADE_DESC,
            dtColeta: cli?.DT_COLETA || cli?.DT_ENTRADA || '—',
            nutrients: r.metrics,
          };
        });
    }

    return [];
  }, [db, filters.clienteId, filters.tipoAnalise]);

  // Phase 3: Safra filter options
  const safraOptions = useMemo(() => {
    if (!db) return [];
    const set = new Set<string>();
    baseRecordsForType.forEach((r) => {
      const safra = db.dClienteAnalise.get(r.idAnalise)?.SAFRA;
      if (safra) set.add(safra);
    });
    return [...set].sort().reverse();
  }, [db, baseRecordsForType]);

  const recordsAfterSafra = useMemo(() => {
    if (!db || filters.safra === 'TODAS') return baseRecordsForType;
    return baseRecordsForType.filter(
      (r) => db.dClienteAnalise.get(r.idAnalise)?.SAFRA === filters.safra
    );
  }, [db, baseRecordsForType, filters.safra]);

  const culturaOptions = useMemo(() => {
    const set = new Set<string>();
    recordsAfterSafra.forEach((r) => {
      if (r.cultura) set.add(r.cultura);
    });
    const list = [...set];
    return list.length > 0 ? list : ['Soja'];
  }, [recordsAfterSafra]);

  useEffect(() => {
    if (
      filters.tipoAnalise !== 'SOLO' &&
      culturaOptions.length > 0 &&
      !culturaOptions.includes(filters.cultura)
    ) {
      setFilters((prev) => ({ ...prev, cultura: culturaOptions[0] }));
    }
  }, [culturaOptions, filters.cultura, filters.tipoAnalise]);

  const recordsAfterCultura = useMemo(() => {
    if (filters.tipoAnalise === 'SOLO') return recordsAfterSafra;
    return recordsAfterSafra.filter(
      (r) => r.cultura.toLowerCase() === filters.cultura.toLowerCase()
    );
  }, [recordsAfterSafra, filters.cultura, filters.tipoAnalise]);

  const propriedadeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    recordsAfterCultura.forEach((r) => {
      counts.set(r.propriedade, (counts.get(r.propriedade) || 0) + 1);
    });
    return [...counts.entries()]
      .map(([value, count]) => ({ value, label: value, count }))
      .sort((a, b) => b.count - a.count);
  }, [recordsAfterCultura]);

  const recordsAfterPropriedade = useMemo(() => {
    if (filters.propriedade === 'TODOS') return recordsAfterCultura;
    return recordsAfterCultura.filter((r) => r.propriedade === filters.propriedade);
  }, [recordsAfterCultura, filters.propriedade]);

  const texturaOptions = useMemo(() => {
    if (filters.tipoAnalise !== 'SOLO') return [];
    const set = new Set<string>();
    recordsAfterPropriedade.forEach((r) => {
      if (r.variedade) set.add(r.variedade);
    });
    return [...set].sort();
  }, [recordsAfterPropriedade, filters.tipoAnalise]);

  const variedadeOptions = useMemo(() => {
    if (filters.tipoAnalise === 'SOLO') return [];
    const set = new Set<string>();
    recordsAfterPropriedade.forEach((r) => {
      if (r.variedade && r.variedade !== 'Não Informada') set.add(r.variedade);
    });
    return [...set].sort();
  }, [recordsAfterPropriedade, filters.tipoAnalise]);

  const recordsAfterAttribute = useMemo(() => {
    if (filters.tipoAnalise === 'SOLO') {
      if (filters.texturaSolo === 'TODOS') return recordsAfterPropriedade;
      return recordsAfterPropriedade.filter((r) => r.variedade === filters.texturaSolo);
    }
    if (filters.variedade === 'TODOS') return recordsAfterPropriedade;
    return recordsAfterPropriedade.filter((r) => r.variedade === filters.variedade);
  }, [recordsAfterPropriedade, filters.tipoAnalise, filters.texturaSolo, filters.variedade]);

  const profundidadeOptions = useMemo(() => {
    if (filters.tipoAnalise !== 'SOLO' && filters.tipoAnalise !== 'SOLUÇÃO') return [];
    const set = new Set<string>();
    recordsAfterAttribute.forEach((r) => {
      if (r.dae) set.add(r.dae);
    });
    return [...set].sort();
  }, [recordsAfterAttribute, filters.tipoAnalise]);

  const daeOptions = useMemo(() => {
    if (filters.tipoAnalise === 'SOLO' || filters.tipoAnalise === 'SOLUÇÃO') return [];
    const set = new Set<string>();
    recordsAfterAttribute.forEach((r) => {
      if (r.dae && r.dae !== 'Não Inf.') set.add(r.dae);
    });
    return [...set].sort((a, b) => getStageOrderScore(a) - getStageOrderScore(b));
  }, [recordsAfterAttribute, filters.tipoAnalise]);

  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    recordsAfterAttribute.forEach((r) => {
      if (r.dae && r.dae !== 'Não Inf.') {
        counts[r.dae] = (counts[r.dae] || 0) + 1;
      }
    });
    return counts;
  }, [recordsAfterAttribute]);

  useEffect(() => {
    if (filters.dae !== 'TODOS' && daeOptions.length > 0 && !daeOptions.includes(filters.dae)) {
      setFilters((prev) => ({ ...prev, dae: 'TODOS' }));
    }
  }, [daeOptions, filters.dae]);

  const filteredGroupRecords = useMemo(() => {
    let list = recordsAfterAttribute;
    if (filters.tipoAnalise === 'SOLO' || filters.tipoAnalise === 'SOLUÇÃO') {
      if (filters.profundidadeSolo !== 'ALL') {
        list = list.filter((r) => r.dae === filters.profundidadeSolo);
      }
    } else if (filters.dae !== 'TODOS') {
      list = list.filter((r) => r.dae === filters.dae);
    }
    return list;
  }, [recordsAfterAttribute, filters.tipoAnalise, filters.profundidadeSolo, filters.dae]);

  const activeRecords = useMemo(() => {
    if (filters.amostraMode === 'GROUP_AVG') return filteredGroupRecords;
    const exact = filteredGroupRecords.find((r) => r.sampleKey === filters.amostraMode);
    if (exact) return [exact];
    const globalExact = baseRecordsForType.find((r) => r.sampleKey === filters.amostraMode);
    return globalExact ? [globalExact] : filteredGroupRecords;
  }, [filteredGroupRecords, baseRecordsForType, filters.amostraMode]);

  const sampleOptions = useMemo(() => {
    return filteredGroupRecords.slice(0, 250).map((r) => ({
      key: r.sampleKey,
      label: `#${r.idAnalise} • ${r.amostra}`,
      subLabel: `${r.propriedade} (${r.dae})`,
    }));
  }, [filteredGroupRecords]);

  const contextSummary = useMemo(() => {
    if (!db || activeRecords.length === 0) {
      return {
        municipio: activeClient?.municipioBase || '—',
        interessado: activeClient?.nome || '—',
        areaHa: null,
        dtColeta: '—',
        dtEntrada: '—',
        dtPlantio: '—',
        dtEmergencia: '—',
        totalFiltered: 0,
        selectedSampleName: null,
      };
    }

    const first = activeRecords[0];
    const cli = db.dClienteAnalise.get(first.idAnalise);
    let totalArea = 0;
    let hasArea = false;

    activeRecords.forEach((r) => {
      const c = db.dClienteAnalise.get(r.idAnalise);
      if (c?.AREA_HA !== null && c?.AREA_HA !== undefined && c.AREA_HA > 0) {
        totalArea = Math.max(totalArea, c.AREA_HA);
        hasArea = true;
      }
    });

    return {
      municipio: cli?.MUNICIPIO || activeClient?.municipioBase || '—',
      interessado: activeClient?.nome || cli?.INTERESSADO || '—',
      areaHa: hasArea ? totalArea : cli?.AREA_HA ?? null,
      dtColeta: cli?.DT_COLETA || '—',
      dtEntrada: cli?.DT_ENTRADA || '—',
      dtPlantio: cli?.DT_PLANTIO || '—',
      dtEmergencia: cli?.DT_EMERGENCIA || '—',
      totalFiltered: filteredGroupRecords.length,
      selectedSampleName:
        filters.amostraMode !== 'GROUP_AVG' ? `#${first.idAnalise} ${first.amostra}` : null,
    };
  }, [db, activeClient, activeRecords, filteredGroupRecords.length, filters.amostraMode]);

  // Evaluate record set with Phase 2.4 statistical rigor (n, min, max, CV%, belowMinCount)
  const evaluateRecordSet = (records: MatrixSampleItem[]): NutrientEvaluation[] => {
    if (!db) return [];
    const metaList =
      filters.tipoAnalise === 'SOLO'
        ? SOLO_ELEMENTS
        : filters.tipoAnalise === 'SOLUÇÃO'
        ? SOLUCAO_ELEMENTS
        : TISSUE_ELEMENTS;

    let avgArgila = 35;
    let avgCtc = 6;
    if (filters.tipoAnalise === 'SOLO' && records.length > 0) {
      const argVals = records
        .map((r) => r.nutrients.ArgilaPercent)
        .filter((v): v is number => v !== null && v !== undefined);
      const ctcVals = records
        .map((r) => r.nutrients.CTC)
        .filter((v): v is number => v !== null && v !== undefined);
      if (argVals.length > 0) avgArgila = argVals.reduce((a, b) => a + b, 0) / argVals.length;
      if (ctcVals.length > 0) avgCtc = ctcVals.reduce((a, b) => a + b, 0) / ctcVals.length;
    }

    const effectiveDae = filters.dae !== 'TODOS' ? filters.dae : 'R1';

    return metaList.map((meta) => {
      const groupValues: number[] = [];
      for (const rec of records) {
        const v = rec.nutrients[meta.code];
        if (v !== null && v !== undefined && Number.isFinite(v)) {
          groupValues.push(v);
        }
      }

      const avgVal =
        groupValues.length > 0
          ? Number((groupValues.reduce((a, b) => a + b, 0) / groupValues.length).toFixed(2))
          : null;
      const bounds = getReferenceBounds(
        db,
        filters.tipoAnalise,
        filters.cultura,
        effectiveDae,
        meta.code,
        { argilaPercent: avgArgila, ctc: avgCtc }
      );

      return evaluateNutrient(meta, avgVal, bounds.min, bounds.max, groupValues.length, {
        ruleType: bounds.rule_type,
        groupValues,
      });
    });
  };

  const evaluations = useMemo(
    () => evaluateRecordSet(activeRecords),
    [db, filters.tipoAnalise, filters.cultura, filters.dae, activeRecords]
  );

  const groupEvaluations = useMemo(
    () => evaluateRecordSet(filteredGroupRecords),
    [db, filters.tipoAnalise, filters.cultura, filters.dae, filteredGroupRecords]
  );

  const handleInspectSampleFromMatrix = (sampleKey: string) => {
    setFilters((prev) => ({ ...prev, amostraMode: sampleKey }));
    setActiveTab('OVERVIEW');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExportCsv = () => {
    exportExecutiveCsv({
      clientName: activeClient?.nome || session?.user.name || 'Cliente',
      tipoAnalise: filters.tipoAnalise,
      cultura: filters.tipoAnalise === 'SOLO' ? 'Solo Agrícola' : filters.cultura,
      safra: filters.safra,
      evaluations,
      rows: activeRecords,
    });
  };

  // Phase 0: Mandatory Login Gate before any dashboard data loads
  if (!session) {
    return <LoginScreen onAuthenticated={setSession} isDark={isDark} />;
  }

  if (loading || !db) {
    return (
      <div className="min-h-screen bg-[#070d12] text-slate-100 flex flex-col items-center justify-center p-6">
        {error ? (
          <div className="max-w-md p-6 rounded-2xl border border-rose-500/40 bg-[#0e1726] text-center space-y-4">
            <h2 className="text-base font-bold text-rose-400">Erro de Acesso / Carregamento</h2>
            <p className="text-xs text-slate-300">{error}</p>
            <button
              onClick={handleLogout}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500 text-slate-950 cursor-pointer"
            >
              Voltar ao Login
            </button>
          </div>
        ) : (
          <>
            <Loader2 className="w-9 h-9 text-emerald-400 animate-spin mb-4" />
            <h2 className="text-base font-bold">Carregando base isolada do cliente...</h2>
            <p className="text-xs text-slate-400 mt-1">
              Validando sessão JWT e referências agronômicas ({session.user.name})
            </p>
          </>
        )}
      </div>
    );
  }

  const isExpansionModule =
    filters.tipoAnalise === 'NEMATÓIDE' ||
    filters.tipoAnalise === 'BIOLÓGICA' ||
    filters.tipoAnalise === 'IQS';

  const isSingleSample = filters.amostraMode !== 'GROUP_AVG' && activeRecords.length === 1;

  const tab2Label =
    filters.tipoAnalise === 'SOLO'
      ? 'Complexo Sortivo (CTC) & Perfil'
      : filters.tipoAnalise === 'SOLUÇÃO'
      ? 'Balanço Iônico (meq/L) & C.E. × pH'
      : filters.tipoAnalise === 'FOLHA'
      ? 'Desvio ao Centro Ideal & Relações'
      : isSingleSample
      ? 'Radar & Diagnóstico da Amostra'
      : 'Radar & Curva Fenológica';

  const Tab2Icon =
    filters.tipoAnalise === 'SOLO'
      ? Layers
      : filters.tipoAnalise === 'SOLUÇÃO'
      ? Droplets
      : filters.tipoAnalise === 'FOLHA'
      ? Leaf
      : Compass;

  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        isDark ? 'bg-[#070d12] text-slate-100' : 'bg-[#f8fafc] text-slate-900'
      }`}
    >
      <HeaderBar
        authUser={session.user}
        onLogout={handleLogout}
        filters={filters}
        onUpdateFilter={handleUpdateFilter}
        onResetFilters={handleResetFilters}
        activeClient={activeClient}
        activeClientCounts={activeClientCounts}
        onOpenClientPortal={() => setClientModalOpen(true)}
        safraOptions={safraOptions}
        culturaOptions={culturaOptions}
        propriedadeOptions={propriedadeOptions}
        variedadeOptions={variedadeOptions}
        texturaOptions={texturaOptions}
        daeOptions={daeOptions}
        profundidadeOptions={profundidadeOptions}
        sampleOptions={sampleOptions}
        contextSummary={contextSummary}
        etlStats={db.etlStats}
        onUploadFile={handleUploadFile}
        onExportCsv={handleExportCsv}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />

      <ClientPortalModal
        isOpen={clientModalOpen}
        onClose={() => setClientModalOpen(false)}
        clients={db.clients}
        activeClientId={filters.clienteId}
        userRole={session.user.role}
        onSelectClient={handleSelectClient}
        isDark={isDark}
      />

      <main className="max-w-[1480px] mx-auto px-4 lg:px-8 py-6">
        {isExpansionModule ? (
          <ExpansionModuleEmptyState
            tipoAnalise={filters.tipoAnalise}
            onSelectActiveModule={(t) => handleUpdateFilter('tipoAnalise', t)}
            isDark={isDark}
          />
        ) : baseRecordsForType.length === 0 ? (
          <div
            className={`p-8 rounded-2xl border max-w-2xl mx-auto my-8 text-center space-y-4 ${
              isDark
                ? 'bg-[#0e1726]/85 border-white/[0.08] text-slate-100'
                : 'bg-white border-slate-200 text-slate-900 shadow-sm'
            }`}
          >
            <div className="w-12 h-12 rounded-2xl mx-auto bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Sprout className="w-6 h-6 text-emerald-400" />
            </div>
            <h2 className="text-lg font-bold">
              {activeClient?.nome} ainda não possui laudos de {filters.tipoAnalise}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Apenas as matrizes laboratoriais contratadas por esta conta ficam disponíveis neste
              portal.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {(['PECÍOLO', 'FOLHA', 'SOLO', 'SOLUÇÃO'] as AnalysisType[])
                .filter((t) => activeClientCounts[t] > 0)
                .map((t) => (
                  <button
                    key={t}
                    onClick={() => handleUpdateFilter('tipoAnalise', t)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition cursor-pointer"
                  >
                    Ver {t} ({activeClientCounts[t]})
                  </button>
                ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Sleek Underline Tab Navigation Bar */}
            <div
              className={`flex flex-wrap items-center justify-between gap-3 border-b print:hidden ${
                isDark ? 'border-white/[0.07]' : 'border-slate-200'
              }`}
            >
              <nav aria-label="Abas analíticas" className="flex items-center gap-1 overflow-x-auto -mb-px">
                {[
                  { id: 'OVERVIEW' as ActiveTab, label: 'Visão Geral', icon: BarChart3 },
                  { id: 'RADAR_PHENOLOGY' as ActiveTab, label: tab2Label, icon: Tab2Icon },
                  ...(hasIntegratedSoilTissue
                    ? [{ id: 'INTEGRATED_SOIL' as ActiveTab, label: 'Solo × Planta', icon: Layers }]
                    : []),
                  {
                    id: 'SAMPLE_MATRIX' as ActiveTab,
                    label: `Matriz (${filteredGroupRecords.length})`,
                    icon: Table2,
                  },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-emerald-500 text-emerald-500'
                          : isDark
                          ? 'border-transparent text-slate-400 hover:text-slate-200 hover:border-white/15'
                          : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="hidden lg:flex items-center gap-4 pb-2 text-[11px] text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#fb7185]" />
                  <span>Baixo</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                  <span>Ideal</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#22d3ee]" />
                  <span>Alto</span>
                </span>
              </div>
            </div>

            {(filters.tipoAnalise === 'PECÍOLO' || filters.tipoAnalise === 'FOLHA') &&
              (activeTab === 'OVERVIEW' || activeTab === 'RADAR_PHENOLOGY') && (
                <CropPhenologyDiagram
                  cultura={filters.cultura}
                  selectedDae={filters.dae}
                  availableDaes={daeOptions}
                  stageCounts={stageCounts}
                  onSelectDae={(dae) => handleUpdateFilter('dae', dae)}
                  estagiosRef={db.dEstagios}
                  isDark={isDark}
                />
              )}

            {activeTab === 'OVERVIEW' && (
              <Tab1OverviewBullet
                evaluations={evaluations}
                tipoAnalise={filters.tipoAnalise}
                cultura={filters.tipoAnalise === 'SOLO' ? 'Solo Agrícola' : filters.cultura}
                daeLabel={
                  filters.tipoAnalise === 'SOLO' || filters.tipoAnalise === 'SOLUÇÃO'
                    ? filters.profundidadeSolo === 'ALL'
                      ? '0–20 e 20–40cm'
                      : filters.profundidadeSolo
                    : filters.dae
                }
                isDark={isDark}
                totalSamples={activeRecords.length}
              />
            )}

            {activeTab === 'RADAR_PHENOLOGY' && filters.tipoAnalise === 'SOLO' && (
              <Tab2SoilFertilityProfile
                filters={filters}
                evaluations={evaluations}
                clientSoilRecords={recordsAfterAttribute}
                activeRecords={activeRecords}
                isDark={isDark}
              />
            )}

            {activeTab === 'RADAR_PHENOLOGY' && filters.tipoAnalise === 'SOLUÇÃO' && (
              <Tab2SoilSolutionBalance
                filters={filters}
                evaluations={evaluations}
                clientSolutionRecords={recordsAfterAttribute}
                activeRecords={activeRecords}
                isDark={isDark}
              />
            )}

            {activeTab === 'RADAR_PHENOLOGY' && filters.tipoAnalise === 'FOLHA' && (
              <Tab2FoliarBalance
                db={db}
                filters={filters}
                evaluations={evaluations}
                groupRecords={recordsAfterAttribute}
                activeRecords={activeRecords}
                isDark={isDark}
              />
            )}

            {activeTab === 'RADAR_PHENOLOGY' && filters.tipoAnalise === 'PECÍOLO' && (
              <Tab2RadarPhenology
                db={db}
                filters={filters}
                evaluations={evaluations}
                groupEvaluations={groupEvaluations}
                groupRecords={recordsAfterAttribute}
                activeRecords={activeRecords}
                isDark={isDark}
              />
            )}

            {activeTab === 'INTEGRATED_SOIL' && (
              <Tab3IntegratedSoilLeaf db={db} filters={filters} isDark={isDark} />
            )}

            {activeTab === 'SAMPLE_MATRIX' && (
              <Tab4SampleMatrix
                db={db}
                filters={filters}
                rows={filteredGroupRecords}
                onInspectSample={handleInspectSampleFromMatrix}
                isDark={isDark}
              />
            )}
          </div>
        )}
      </main>

      <footer
        className={`mt-12 border-t py-4 px-6 text-[11px] ${
          isDark
            ? 'border-white/[0.06] bg-[#070d12] text-slate-500'
            : 'border-slate-200/80 bg-white text-slate-400'
        }`}
      >
        <div className="max-w-[1480px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-emerald-500" />
            <span>
              <strong>Laboratório Solo & Companhia</strong> (@soloecompanhia) • (62) 3261-4562
            </span>
          </div>
          <div className="tabular-nums">
            {activeClient?.nome} • {activeClient?.totalLaudos ?? 0} laudos isolados
          </div>
        </div>
      </footer>
    </div>
  );
};

export default App;
