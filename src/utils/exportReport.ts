import { AnalysisType, NutrientEvaluation } from '../types/schema';
import { formatNumberPtBR } from './formatters';
import { MatrixSampleItem } from '../components/Tab4SampleMatrix';

export function exportExecutiveCsv(params: {
  clientName: string;
  tipoAnalise: AnalysisType;
  cultura: string;
  safra: string;
  evaluations: NutrientEvaluation[];
  rows: MatrixSampleItem[];
}) {
  const { clientName, tipoAnalise, cultura, safra, evaluations, rows } = params;
  const bom = '\uFEFF';
  const lines: string[] = [];

  lines.push(`LABORATÓRIO SOLO & COMPANHIA — LAUDO EXECUTIVO`);
  lines.push(`Cliente;${clientName}`);
  lines.push(`Matriz;${tipoAnalise};Cultura;${cultura};Safra;${safra};Amostras;${rows.length}`);
  lines.push('');
  lines.push('RESUMO NUTRICIONAL CONSOLIDADO');
  lines.push('Parâmetro;Código;Unidade;Medido;Ref. Mín.;Ref. Máx.;Status;Amostras (n);Mínimo;Máximo;CV (%)');

  for (const ev of evaluations) {
    if (ev.value === null) continue;
    lines.push(
      [
        ev.name,
        ev.code,
        ev.unit,
        formatNumberPtBR(ev.value),
        ev.refMin !== null ? formatNumberPtBR(ev.refMin) : '',
        ev.refMax !== null ? formatNumberPtBR(ev.refMax) : '',
        ev.status,
        ev.sampleCount,
        ev.minVal !== null ? formatNumberPtBR(ev.minVal) : '',
        ev.maxVal !== null ? formatNumberPtBR(ev.maxVal) : '',
        ev.cvPercent !== null ? formatNumberPtBR(ev.cvPercent, 1) : '',
      ].join(';')
    );
  }

  lines.push('');
  lines.push('DETALHAMENTO POR AMOSTRA');
  const elemCodes = evaluations.filter((e) => e.value !== null).map((e) => e.code);
  lines.push(['ID', 'Amostra', 'Propriedade', 'Atributo', 'Estágio/Prof.', 'Coleta', ...elemCodes].join(';'));

  for (const r of rows) {
    const vals = elemCodes.map((c) => {
      const v = r.nutrients[c];
      return v !== null && v !== undefined ? formatNumberPtBR(v) : '';
    });
    lines.push(
      [r.idAnalise, r.amostra, r.propriedade, r.variedade, r.dae, r.dtColeta, ...vals].join(';')
    );
  }

  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = clientName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-');
  a.href = url;
  a.download = `laudo-${slug}-${tipoAnalise.toLowerCase()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
