import { ROTULO_SEVERIDADE, type RelatorioAgente } from './agente';
import { concentracao, emVariasFiliais, maisNegativas, porDiaEHora, porFilial, porPlaca, porSemana, porVisita } from './levantamentos';
import type { Alerta, Carga, Entidade, ResultadoComparativo } from './tipos';

/** Relatórios em Excel. Tudo é montado no navegador; o arquivo vai direto para os downloads. */

/** Célula com formato do Excel (data, hora ou número formatado). */
interface CelulaFormatada { serial: number; z: string; texto: string }
type Celula = string | number | CelulaFormatada;
type LinhaRel = Record<string, Celula>;
type Aba = [nome: string, linhas: LinhaRel[]];

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Tira só o CNPJ entre parênteses do fim do rótulo da filial; "AGRO (ESPÓLIO)" fica inteiro. */
export const semCnpj = (s: string) => s.replace(/ \([\d./-]+\)$/, '');

/** Data real do Excel (ordena e filtra); sem data legível, fica o texto original. */
function celData(c: Carga): Celula {
  if (!c.timestamp) return c.data;
  const d = new Date(c.timestamp);
  const serial = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000 + 25569;
  const texto = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  return { serial, z: 'dd/mm/yyyy', texto };
}
function celHora(h: string): Celula {
  const m = /^(\d{1,2}):(\d{2})/.exec(h);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return h;
  return { serial: (Number(m[1]) * 60 + Number(m[2])) / 1440, z: 'hh:mm', texto: `${m[1].padStart(2, '0')}:${m[2]}` };
}
/** Romaneio só de dígitos, sem zero à esquerda, vira número; o resto fica como está. */
const celRomaneio = (doc: string): Celula => (/^[1-9]\d{0,14}$/.test(doc) ? Number(doc) : doc);

/** Monta uma aba: tipos de célula certos, milhar nos números, larguras e filtro no cabeçalho. */
function montarAba(xlsx: typeof import('xlsx'), linhas: LinhaRel[]) {
  if (!linhas.length) return xlsx.utils.aoa_to_sheet([['Sem registros']]);
  const colunas = Object.keys(linhas[0]);
  const ws = xlsx.utils.aoa_to_sheet([colunas]);
  const largura = colunas.map(c => c.length);
  const inteira = colunas.map(c => linhas.every(l => typeof l[c] !== 'number' || Number.isInteger(l[c])));

  linhas.forEach((l, i) => colunas.forEach((col, j) => {
    const v = l[col];
    if (v === '' || v === undefined) return;
    const ref = xlsx.utils.encode_cell({ r: i + 1, c: j });
    let texto: string;
    if (typeof v === 'object') { ws[ref] = { t: 'n', v: v.serial, z: v.z }; texto = v.texto; }
    else if (typeof v === 'number') {
      // romaneio e afins ficam sem separador de milhar
      const z = /\(kg\)|^Cargas$|Quantidade|Positivas|Negativas|Declaradas|Participantes|Sem teste|^Valor$/.test(col) ? (inteira[j] ? '#,##0' : '#,##0.00') : col.includes('%') ? '0.0' : undefined;
      ws[ref] = z ? { t: 'n', v, z } : { t: 'n', v };
      texto = z ? v.toLocaleString('pt-BR') : String(v);
    } else { ws[ref] = { t: 's', v }; texto = v; }
    if (i < 1000 && texto.length > largura[j]) largura[j] = texto.length;
  }));

  ws['!ref'] = xlsx.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: linhas.length, c: colunas.length - 1 } });
  ws['!cols'] = largura.map(w => ({ wch: Math.min(60, w + 3) }));
  // a linha TOTAL fica fora do filtro, para não se misturar ao ordenar
  const fim = linhas[linhas.length - 1][colunas[0]] === 'TOTAL' ? linhas.length - 1 : linhas.length;
  ws['!autofilter'] = { ref: xlsx.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: fim, c: colunas.length - 1 } }) };
  return ws;
}

export const linhaDeCarga = (c: Carga): LinhaRel => ({
  Data: celData(c),
  'Horário': celHora(c.horario),
  Filial: semCnpj(c.unidade),
  'CNPJ filial': c.filialCnpj,
  Produtor: c.produtor,
  'CPF/CNPJ produtor': c.cnpj,
  'Resultado do teste': c.resultadoTeste,
  Tipo: { positiva: 'Positiva', negativa: 'Negativa', declarada: 'Declarada', participante: 'Participante', outro: 'Sem teste / outro' }[c.classe],
  Acompanhada: c.naoAcompanhada ? 'Não' : 'Sim',
  Auditor: c.auditor,
  Romaneio: celRomaneio(c.documento),
  Placa: c.placa,
  'Peso (kg)': r2(c.peso),
  'Peso auditado (kg)': c.pesoAuditado ? r2(c.pesoAuditado) : '',
});

/** Aba "Sobre": de onde veio e quando foi gerado, para o arquivo se explicar sozinho. */
function sobre(relatorio: string, origem: string, cargas?: Carga[]): Aba {
  const agora = new Date();
  const linhas: LinhaRel[] = [
    { Item: 'Relatório', Valor: relatorio },
    { Item: 'Planilha de origem', Valor: origem || 'não informada' },
    { Item: 'Gerado em', Valor: `${agora.toLocaleDateString('pt-BR')} ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` },
  ];
  if (cargas) {
    const ts = cargas.map(c => c.timestamp).filter(Boolean);
    const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR');
    linhas.push({ Item: 'Cargas no relatório', Valor: cargas.length });
    if (ts.length) linhas.push({ Item: 'Período', Valor: `${dia(Math.min(...ts))} a ${dia(Math.max(...ts))}` });
  }
  return ['Sobre', linhas];
}

async function salvar(abas: Aba[], nomeArquivo: string) {
  const xlsx = await import('xlsx');
  const wb = xlsx.utils.book_new();
  for (const [nome, linhas] of abas) xlsx.utils.book_append_sheet(wb, montarAba(xlsx, linhas), nome.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31));
  xlsx.writeFile(wb, nomeArquivo);
}

/** Resumo por filial ou por produtor, com linha de total no fim. */
export function linhasDeEntidades(entidades: Entidade[]): LinhaRel[] {
  const pctPositivas = (pos: number, neg: number) => (pos + neg > 0 ? Math.round((pos / (pos + neg)) * 1000) / 10 : '');
  const linha = (e: Entidade): LinhaRel => ({
    Nome: e.tipo === 'filial' ? semCnpj(e.nome) : e.nome,
    'CPF/CNPJ': e.cnpj,
    [e.tipo === 'filial' ? 'Nº de produtores' : 'Nº de filiais']: e.subitems.length,
    Cargas: e.totalCargas,
    'Peso entregue (kg)': r2(e.pesoTotalEntregue),
    'Peso auditado (kg)': r2(e.pesoAuditadoTotal),
    'Diferença (kg)': e.pesoAuditadoTotal > 0 ? r2(e.pesoTotalEntregue - e.pesoAuditadoTotal) : '',
    Positivas: e.testadasPositivas,
    'Peso positivas (kg)': r2(e.pesoPositivas),
    Negativas: e.testadasNegativas,
    'Peso negativas (kg)': r2(e.pesoNegativas),
    Declaradas: e.declaradas,
    'Peso declaradas (kg)': r2(e.pesoDeclaradas),
    Participantes: e.participantes,
    'Sem teste / outros': e.outros,
    '% positivas (peso das testadas)': pctPositivas(e.pesoPositivas, e.pesoNegativas),
    'Horário de pico': e.horarioPico,
    'Testagem contraditória': e.testadasNegativas > 0 && (e.testadasPositivas > 0 || e.declaradas > 0) ? 'Sim' : 'Não',
    ...(e.tipo === 'produtor' ? { Filiais: e.subitems.map(semCnpj).join('; ') } : {}),
  });
  const linhas = entidades.map(linha);
  if (linhas.length > 1) {
    const total: LinhaRel = { Nome: 'TOTAL' };
    const naoSoma = /^%|CPF|^Nº|Horário|contraditória|^Filiais$/;
    for (const col of Object.keys(linhas[0])) {
      if (col === 'Nome') continue;
      total[col] = naoSoma.test(col) ? '' : r2(linhas.reduce((s, l) => s + (typeof l[col] === 'number' ? (l[col] as number) : 0), 0));
    }
    // diferença e percentual são recalculados sobre os totais, não somados
    const ent = total['Peso entregue (kg)'] as number, aud = total['Peso auditado (kg)'] as number;
    total['Diferença (kg)'] = aud > 0 ? r2(ent - aud) : '';
    total['% positivas (peso das testadas)'] = pctPositivas(total['Peso positivas (kg)'] as number, total['Peso negativas (kg)'] as number);
    linhas.push(total);
  }
  return linhas;
}

export function exportarResumo(entidades: Entidade[], tipo: 'filial' | 'produtor', origem: string, nomeArquivo: string) {
  const titulo = tipo === 'filial' ? 'Resumo por filial' : 'Resumo por produtor';
  return salvar([[titulo, linhasDeEntidades(entidades)], sobre(titulo, origem)], nomeArquivo);
}

/** Extrato de uma filial ou produtor: resumo na primeira aba, cargas na segunda. */
export function exportarExtrato(e: Entidade, origem: string, nomeArquivo: string) {
  const cargas = [...e.detalhesCargas].sort((a, b) => a.timestamp - b.timestamp);
  return salvar([['Resumo', linhasDeEntidades([e])], ['Cargas', cargas.map(linhaDeCarga)], sobre(`Extrato de ${e.tipo === 'filial' ? semCnpj(e.nome) : e.nome}`, origem, cargas)], nomeArquivo);
}

/** Divergências de testagem: um resumo por produtor e todas as cargas envolvidas. */
export function exportarAlertas(alertas: Alerta[], origem: string, nomeArquivo: string) {
  const resumo = alertas.map(a => {
    const q = (classe: Carga['classe']) => a.cargasEnvolvidas.filter(c => c.classe === classe).length;
    const ts = a.cargasEnvolvidas.map(c => c.timestamp).filter(Boolean);
    const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR');
    return {
      Produtor: a.produtor,
      'CPF/CNPJ': a.cargasEnvolvidas.find(c => c.cnpj)?.cnpj ?? '',
      'Indício': a.forca === 'forte' ? 'Forte' : a.forca === 'media' ? 'Médio' : 'Fraco',
      Motivo: a.motivo,
      Negativas: q('negativa'),
      Positivas: q('positiva'),
      Declaradas: q('declarada'),
      'Peso negativas (kg)': r2(a.cargasEnvolvidas.filter(c => c.classe === 'negativa').reduce((s, c) => s + c.peso, 0)),
      'Primeira carga': ts.length ? dia(Math.min(...ts)) : '',
      'Última carga': ts.length ? dia(Math.max(...ts)) : '',
      Filiais: [...new Set(a.cargasEnvolvidas.map(c => semCnpj(c.unidade)))].join('; '),
    };
  });
  const cargas = alertas.flatMap(a => a.cargasEnvolvidas.map(c => ({ 'Produtor (alerta)': a.produtor, ...linhaDeCarga(c) })));
  return salvar([['Produtores', resumo], ['Cargas envolvidas', cargas], sobre('Divergências de testagem', origem)], nomeArquivo);
}

/** Relatório completo do agente: nota, conferências, achados e cargas de cada achado. */
export function exportarRelatorioAgente(r: RelatorioAgente, origem: string, nomeArquivo: string) {
  const resumo: LinhaRel[] = [
    { Item: 'Planilha analisada', Valor: origem },
    { Item: 'Indícios para investigar', Valor: r.achados.filter(a => a.grupo === 'indicio').length },
    { Item: 'Pontos de preenchimento da planilha', Valor: r.achados.filter(a => a.grupo === 'planilha').length },
    { Item: 'Cargas analisadas', Valor: r.cargasAnalisadas },
    { Item: 'Cargas com algum achado', Valor: r.cargasComProblema },
    { Item: 'Conferências feitas', Valor: r.verificacoes.length },
    { Item: 'Conferências sem problema', Valor: r.verificacoes.filter(v => v.ok).length },
    { Item: 'Achados', Valor: r.achados.length },
    { Item: 'Gerado em', Valor: new Date().toLocaleString('pt-BR') },
  ];
  const conferencias = r.verificacoes.map(v => ({
    'Conferência': v.titulo, Resultado: v.ok ? 'OK' : 'Falha', Quantidade: v.qtd,
    '% das cargas': r.cargasAnalisadas && v.id !== 'testagem-contraditoria' ? Math.round((v.qtd / r.cargasAnalisadas) * 1000) / 10 : '',
  }));
  const achados = r.achados.map(a => ({
    Tipo: a.grupo === 'indicio' ? 'Indício' : 'Preenchimento', Gravidade: ROTULO_SEVERIDADE[a.severidade], Achado: a.titulo, Cargas: a.cargas.length, 'O que é': a.descricao, 'O que fazer': a.recomendacao,
  }));
  const cargas = r.achados.flatMap(a => a.cargas.map(c => ({ Achado: a.titulo, Gravidade: ROTULO_SEVERIDADE[a.severidade], ...linhaDeCarga(c) })));
  return salvar([['Resumo', resumo], ['Conferências', conferencias], ['Achados', achados], ['Cargas por achado', cargas]], nomeArquivo);
}

export function exportarCargasRel(cargas: Carga[], origem: string, nomeArquivo: string, nomeAba = 'Cargas') {
  return salvar([[nomeAba, cargas.map(linhaDeCarga)], sobre(nomeAba, origem, cargas)], nomeArquivo);
}

const STATUS_ROTULO: Record<ResultadoComparativo['status'], string> = {
  OK: 'Conforme', DIVERGENTE: 'Divergente', 'POSSÍVEL RATEIO': 'Possível rateio', 'NÃO ENCONTRADO NA AUDITORIA': 'Não encontrado na auditoria',
  'AUDITADA FORA DO ACUMULADO': 'Auditada fora do acumulado', 'DUPLICADO NO ACUMULADO': 'Duplicado no acumulado',
};

/** Resultado do comparativo auditado × acumulado, com resumo por status. */
export function linhasDoComparativo(resultados: ResultadoComparativo[]): LinhaRel[] {
  return resultados.map(r => ({
    'Romaneio (acumulado)': r.status === 'AUDITADA FORA DO ACUMULADO' ? '' : celRomaneio(r.acumulado.documento),
    'Romaneio (auditado)': r.original ? celRomaneio(r.original.documento) : '',
    Status: STATUS_ROTULO[r.status],
    'Produtor (auditado)': r.original?.produtor ?? '',
    'Produtor (acumulado)': r.acumulado.produtor,
    'Placa (auditado)': r.original?.placa ?? '',
    'Placa (acumulado)': r.acumulado.placa,
    'Peso auditado (kg)': r.original ? r2(r.original.peso) : '',
    'Peso acumulado (kg)': r.status === 'AUDITADA FORA DO ACUMULADO' ? '' : r2(r.acumulado.peso),
    'Diferença (kg)': r.original && r.status !== 'AUDITADA FORA DO ACUMULADO' ? r2(r.original.peso - r.acumulado.peso) : '',
    'Teste (auditado)': r.original?.teste ?? '',
    'Teste (acumulado)': r.acumulado.teste,
    'Divergências': [
      r.divergencias.produtor && 'Produtor',
      r.divergencias.placa && 'Placa',
      r.divergencias.peso && 'Peso',
      r.divergencias.teste && 'Teste',
      !r.original && 'Romaneio fora da auditoria',
    ].filter(Boolean).join(', '),
    'Observação': r.observacao ?? '',
  }));
}

export function exportarComparativo(resultados: ResultadoComparativo[], origem: string, nomeArquivo: string) {
  const porStatus = (Object.keys(STATUS_ROTULO) as ResultadoComparativo['status'][]).map(s => {
    const q = resultados.filter(r => r.status === s).length;
    return { Status: STATUS_ROTULO[s], Quantidade: q, '% do total': resultados.length ? Math.round((q / resultados.length) * 1000) / 10 : '' };
  });
  return salvar([['Comparativo', linhasDoComparativo(resultados)], ['Resumo por status', porStatus], sobre('Comparativo auditado x acumulado', origem)], nomeArquivo);
}

/** Todos os levantamentos num arquivo só, uma aba para cada. */
export function exportarLevantamentos(cargas: Carga[], filiais: Entidade[], produtores: Entidade[], origem: string, nomeArquivo: string) {
  const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const mapa = porDiaEHora(cargas);
  const conc = concentracao(produtores);
  return salvar([
    ['Filiais', porFilial(filiais).map(f => ({
      Filial: f.nome, Cargas: f.cargas, 'Peso entregue (kg)': r2(f.peso), 'Peso médio por carga (kg)': r2(f.pesoMedio), Produtores: f.produtores,
      Testadas: f.testadas, '% testadas': f.pctTestadas, Negativas: f.negativas, '% negativas (das testadas)': f.pctNegativas,
      'Não acompanhadas': f.naoAcompanhadas, '% não acompanhadas': f.pctNaoAcompanhadas,
    }))],
    ['Concentração por produtor', conc.linhas.map((l, i) => ({
      'Posição': i + 1, Produtor: l.nome, 'CPF/CNPJ': l.entidade.cnpj, Cargas: l.cargas, 'Peso entregue (kg)': r2(l.peso), '% do volume': l.pct, '% acumulado': l.pctAcumulado,
    }))],
    ['Produtores com negativas', maisNegativas(produtores).map(l => ({
      Produtor: l.nome, 'CPF/CNPJ': l.entidade.cnpj, Negativas: l.negativas, 'Peso negativas (kg)': r2(l.pesoNegativas), Positivas: l.positivas, Declaradas: l.declaradas,
      'Nº de filiais': l.filiais, Filiais: l.entidade.subitems.map(semCnpj).join('; '),
    }))],
    ['Caminhões', porPlaca(cargas).map(p => ({
      Placa: p.placa, Cargas: p.cargas.length, 'Peso (kg)': r2(p.peso), 'Nº de produtores': p.produtores, 'Nº de filiais': p.filiais,
      Negativas: p.negativas, Positivas: p.positivas, 'Resultados opostos': p.resultadosOpostos ? 'Sim' : 'Não',
    }))],
    ['Visitas', porVisita(cargas).map(v => ({
      Visita: v.visita, Cargas: v.cargas.length, Dias: v.dias, 'Nº de filiais': v.filiais, Testadas: v.testadas, Negativas: v.negativas,
      'Não acompanhadas': v.naoAcompanhadas, '% não acompanhadas': v.pctNaoAcompanhadas,
    }))],
    ['Semanas', porSemana(cargas).map(s => ({
      Semana: s.rotulo, Cargas: s.cargas.length, 'Peso (kg)': r2(s.peso), Testadas: s.testadas, '% testadas': s.pctTestadas, Negativas: s.negativas, '% negativas (das testadas)': s.pctNegativas,
    }))],
    ['Dia e hora', mapa.celulas.map((linha, d) => ({ Dia: DIAS[d], ...Object.fromEntries(mapa.horas.map((h, i) => [`${String(h).padStart(2, '0')}h`, linha[i].cargas.length])) }))],
    ['Produtores em várias filiais', emVariasFiliais(produtores).map(p => ({
      Produtor: p.nome, 'CPF/CNPJ': p.cnpj, 'Nº de filiais': p.ligados.length, Cargas: p.totalCargas, Filiais: p.subitems.map(semCnpj).join('; '),
    }))],
    sobre('Levantamentos', origem, cargas),
  ], nomeArquivo);
}
