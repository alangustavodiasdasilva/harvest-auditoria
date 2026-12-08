import { ROTULO_SEVERIDADE, type RelatorioAgente } from './agente';
import type { Alerta, Carga, Entidade } from './tipos';

/** Relatórios em Excel. Tudo é montado no navegador; o arquivo vai direto para os downloads. */

type Celula = string | number;
type LinhaRel = Record<string, Celula>;

/** Monta uma aba com larguras de coluna ajustadas ao conteúdo e filtro no cabeçalho. */
function aba(xlsx: typeof import('xlsx'), linhas: LinhaRel[]) {
  const ws = xlsx.utils.json_to_sheet(linhas);
  const colunas = Object.keys(linhas[0] ?? {});
  ws['!cols'] = colunas.map(c => ({
    wch: Math.min(60, Math.max(c.length, ...linhas.slice(0, 500).map(l => String(l[c] ?? '').length)) + 2),
  }));
  if (linhas.length && colunas.length) ws['!autofilter'] = { ref: xlsx.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: linhas.length, c: colunas.length - 1 } }) };
  return ws;
}

export const linhaDeCarga = (c: Carga): LinhaRel => ({
  Data: c.data,
  'Horário': c.horario,
  Filial: c.unidade,
  Produtor: c.produtor,
  'CPF/CNPJ produtor': c.cnpj,
  'Resultado do teste': c.resultadoTeste,
  Acompanhada: c.naoAcompanhada ? 'Não' : 'Sim',
  Auditor: c.auditor,
  Romaneio: c.documento,
  Placa: c.placa,
  'Peso (kg)': c.peso,
  'Peso auditado (kg)': c.pesoAuditado,
});

async function salvar(abas: [string, LinhaRel[]][], nomeArquivo: string) {
  const xlsx = await import('xlsx');
  const wb = xlsx.utils.book_new();
  for (const [nome, linhas] of abas) {
    if (linhas.length) xlsx.utils.book_append_sheet(wb, aba(xlsx, linhas), nome.slice(0, 31));
  }
  xlsx.writeFile(wb, nomeArquivo);
}

/** Resumo por filial ou por produtor, com linha de total no fim. */
export function linhasDeEntidades(entidades: Entidade[]): LinhaRel[] {
  const linha = (e: Entidade): LinhaRel => {
    const testado = e.pesoPositivas + e.pesoNegativas + e.pesoDeclaradas;
    return {
      Nome: e.nome.split(' (')[0],
      'CPF/CNPJ': e.cnpj,
      Cargas: e.totalCargas,
      'Peso entregue (kg)': e.pesoTotalEntregue,
      'Peso auditado (kg)': e.pesoAuditadoTotal,
      'Diferença (kg)': e.pesoAuditadoTotal > 0 ? e.pesoTotalEntregue - e.pesoAuditadoTotal : '',
      Positivas: e.testadasPositivas,
      'Peso positivas (kg)': e.pesoPositivas,
      Negativas: e.testadasNegativas,
      'Peso negativas (kg)': e.pesoNegativas,
      Declaradas: e.declaradas,
      'Peso declaradas (kg)': e.pesoDeclaradas,
      Participantes: e.participantes,
      'Sem teste / outros': e.outros,
      '% positivas (peso testado)': testado > 0 ? Math.round((e.pesoPositivas / testado) * 1000) / 10 : '',
      'Horário de pico': e.horarioPico,
      'Testagem contraditória': e.testadasNegativas > 0 && (e.testadasPositivas > 0 || e.declaradas > 0) ? 'Sim' : 'Não',
    };
  };
  const linhas = entidades.map(linha);
  if (linhas.length > 1) {
    const total: LinhaRel = { Nome: 'TOTAL' };
    for (const col of Object.keys(linhas[0])) {
      if (col === 'Nome') continue;
      const somavel = !col.startsWith('%') && col !== 'CPF/CNPJ' && linhas.some(l => typeof l[col] === 'number');
      total[col] = somavel ? linhas.reduce((s, l) => s + (typeof l[col] === 'number' ? (l[col] as number) : 0), 0) : '';
    }
    linhas.push(total);
  }
  return linhas;
}

export function exportarResumo(entidades: Entidade[], tipo: 'filial' | 'produtor', nomeArquivo: string) {
  return salvar([[tipo === 'filial' ? 'Resumo por filial' : 'Resumo por produtor', linhasDeEntidades(entidades)]], nomeArquivo);
}

/** Extrato de uma filial ou produtor: resumo na primeira aba, cargas na segunda. */
export function exportarExtrato(e: Entidade, nomeArquivo: string) {
  const cargas = [...e.detalhesCargas].sort((a, b) => a.timestamp - b.timestamp);
  return salvar([['Resumo', linhasDeEntidades([e])], ['Cargas', cargas.map(linhaDeCarga)]], nomeArquivo);
}

/** Divergências de testagem: um resumo por produtor e todas as cargas envolvidas. */
export function exportarAlertas(alertas: Alerta[], nomeArquivo: string) {
  const resumo = alertas.map(a => {
    const q = (classe: Carga['classe']) => a.cargasEnvolvidas.filter(c => c.classe === classe).length;
    return {
      Produtor: a.produtor,
      'CPF/CNPJ (final)': a.documentoFinal,
      Negativas: q('negativa'),
      Positivas: q('positiva'),
      Declaradas: q('declarada'),
      Filiais: [...new Set(a.cargasEnvolvidas.map(c => c.unidade.split(' (')[0]))].join('; '),
      'Descrição': a.descricao,
    };
  });
  const cargas = alertas.flatMap(a => a.cargasEnvolvidas.map(c => ({ 'Produtor (alerta)': a.produtor, ...linhaDeCarga(c) })));
  return salvar([['Produtores', resumo], ['Cargas envolvidas', cargas]], nomeArquivo);
}

/** Relatório completo do agente: nota, conferências, achados e cargas de cada achado. */
export function exportarRelatorioAgente(r: RelatorioAgente, arquivoOrigem: string, nomeArquivo: string) {
  const resumo: LinhaRel[] = [
    { Item: 'Planilha analisada', Valor: arquivoOrigem },
    { Item: 'Nota (0 a 100)', Valor: r.nota },
    { Item: 'Situação', Valor: r.situacao },
    { Item: 'Cargas analisadas', Valor: r.cargasAnalisadas },
    { Item: 'Cargas com algum achado', Valor: r.cargasComProblema },
    { Item: 'Conferências feitas', Valor: r.verificacoes.length },
    { Item: 'Conferências sem problema', Valor: r.verificacoes.filter(v => v.ok).length },
    { Item: 'Achados', Valor: r.achados.length },
  ];
  const conferencias = r.verificacoes.map(v => ({ 'Conferência': v.titulo, Resultado: v.ok ? 'OK' : 'Falha', Quantidade: v.qtd }));
  const achados = r.achados.map(a => ({
    Gravidade: ROTULO_SEVERIDADE[a.severidade], Achado: a.titulo, Cargas: a.cargas.length, 'O que é': a.descricao, 'O que fazer': a.recomendacao,
  }));
  const cargas = r.achados.flatMap(a => a.cargas.map(c => ({ Achado: a.titulo, Gravidade: ROTULO_SEVERIDADE[a.severidade], ...linhaDeCarga(c) })));
  return salvar([['Resumo', resumo], ['Conferências', conferencias], ['Achados', achados], ['Cargas por achado', cargas]], nomeArquivo);
}

export function exportarCargasRel(cargas: Carga[], nomeArquivo: string, nomeAba = 'Cargas') {
  return salvar([[nomeAba, cargas.map(linhaDeCarga)]], nomeArquivo);
}
