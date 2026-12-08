import type {
  Alerta, Analise, Carga, ClasseTeste, Entidade, Linha, ResultadoComparativo, TipoEntidade,
} from './tipos';

/* ------------------------------------------------------------------ */
/* Nomes de coluna aceitos (em ordem de prioridade)                    */
/* ------------------------------------------------------------------ */
export const COL = {
  produtor: ['PRODUTOR', 'NOME PRODUTOR', 'CLIENTE', 'NOME DO PRODUTOR'],
  filial: ['RAZÃO SOCIAL FILIAL PDR', 'UNIDADE PDR', 'UNIDADE', 'FILIAL', 'LOCAL', 'CIDADE FILIAL', 'CIDADE'],
  cnpjFilial: ['CNPJ FILIAL PDR', 'CNPJ DA FILIAL', 'CNPJ FILIAL', 'CNPJ'],
  peso: ['PESO LÍQUIDO C/ DESCONTO (KG)', 'PESO LÍQUIDO (KG)', 'PESO LÍQUIDO', 'PESO LIQUIDO', 'PSP', 'PESO', 'VOLUME', 'TOTAL'],
  pesoAuditado: ['PESO AUDITADO', 'VOLUME AUDITADO', 'AUDITADO (KG)', 'AUDITADO', 'TOTAL AUDITADO', 'VOL. AUDITADO'],
  teste: ['RESULTADO DO TESTE ACOMPANHADO', 'RESULTADO DO TESTE', 'TESTE', 'RESULTADO'],
  naoAcompanhada: ['NÃO ACOMPANHADA', 'ACOMPANHADA'],
  data: ['DATA', 'DATA EMISSÃO', 'EMISSÃO', 'DT_EMISSAO'],
  hora: ['HORÁRIO', 'HORA'],
  documento: ['NÚMERO DOCUMENTO', 'ROMANEIO', 'Nº DOCUMENTO', 'Nº DOC', 'DOCUMENTO', 'CÓD. DOCUMENTO', 'COD. DOCUMENTO', 'Cód', 'CÓDIGO', 'COD', 'Nº'],
  auditor: ['CÓDIGO VISITA', 'EMPRESA HARVEST', 'AUDITOR', 'RESPONSAVEL'],
  placa: ['PLACA DO CAMINHÃO', 'PLACA', 'VEICULO'],
  cpfProdutor: ['CPF', 'CNPJ', 'CPF PRODUTOR', 'CNPJ PRODUTOR', 'CPF/CNPJ', 'CNPJ/CPF PRODUTOR', 'CPF/CNPJ PRODUTOR'],
  id: ['ID'],
};

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Normaliza texto para comparação: sem acentos, maiúsculo e sem espaços nas pontas. */
export const normalizarTexto = (s: string) => (s ? semAcento(s).toUpperCase().trim() : '');

/**
 * Lê o valor da primeira coluna existente na linha, na ordem de prioridade dada.
 * A comparação ignora maiúsculas e acentos.
 */
export function getVal(obj: Linha, keys: string[]): unknown {
  const mapa: Record<string, string> = {};
  for (const prop in obj) {
    if (prop) mapa[semAcento(prop.toLowerCase())] = prop;
  }
  for (const key of keys) {
    const real = mapa[semAcento(key.toLowerCase())];
    if (real !== undefined) return obj[real];
  }
  return null;
}

/** Converte "12.345,67", " 1 200 " ou número para number. */
export function paraNumero(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const limpo = v.replace(/\s/g, '').replace(/\./g, '').replace(',', '.');
    return parseFloat(limpo) || 0;
  }
  return 0;
}

const texto = (v: unknown, padrao = '') => (v === null || v === undefined || v === '' ? padrao : String(v));

/** Data do Excel (número serial) ou texto → "dd/mm/aaaa". */
function lerData(v: unknown): string {
  if (typeof v === 'number' && v > 30000) {
    const base = new Date(1899, 11, 30);
    return new Date(base.getTime() + Math.floor(v) * 86400000).toLocaleDateString('pt-BR');
  }
  return texto(v);
}

/** Hora do Excel (fração do dia) ou texto → "HH:MM". */
function lerHora(v: unknown): string {
  if (typeof v === 'number' && Number.isFinite(v)) {
    const minutos = Math.round((v % 1) * 1440) % 1440;
    return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
  }
  return texto(v).trim();
}

function paraTimestamp(data: string, hora: string): number {
  const [dia, mes, ano] = data.split('/').map(Number);
  let h = 0, m = 0;
  if (hora.includes(':')) [h, m] = hora.split(':').map(Number);
  const d = new Date(ano, mes - 1, dia, h || 0, m || 0);
  return isNaN(d.getTime()) ? 0 : d.getTime();
}

export function classificarTeste(resultado: string): ClasseTeste {
  const r = resultado.toLowerCase();
  if (r.includes('declarada')) return 'declarada';
  if (r.includes('positiva')) return 'positiva';
  if (r.includes('negativa')) return 'negativa';
  if (r.includes('participante')) return 'participante';
  return 'outro';
}

/* ------------------------------------------------------------------ */
/* Leitura do arquivo                                                  */
/* ------------------------------------------------------------------ */

/**
 * Lê a primeira aba da planilha e devolve as linhas como objetos.
 * A linha de cabeçalho é detectada automaticamente nas 10 primeiras linhas.
 */
export async function lerLinhas(file: File): Promise<Linha[]> {
  const xlsx = await import('xlsx');
  const wb = xlsx.read(await file.arrayBuffer(), { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const bruto = xlsx.utils.sheet_to_json<unknown[]>(ws, { header: 1 });

  if (bruto.length < 2) throw new Error('A planilha parece estar vazia ou mal formatada.');

  let iCab = 1;
  for (let i = 0; i < Math.min(bruto.length, 10); i++) {
    const s = JSON.stringify(bruto[i] ?? []).toLowerCase();
    if (s.includes('produtor') || s.includes('romaneio') || s.includes('unidade') || s.includes('documento')) {
      iCab = i;
      break;
    }
  }

  const cab = (bruto[iCab] ?? []).map(h => (h === null || h === undefined ? '' : String(h).trim()));
  return bruto
    .slice(iCab + 1)
    .filter(r => Array.isArray(r) && r.length > 0)
    .map(r => {
      const obj: Linha = {};
      cab.forEach((h, i) => { if (h) obj[h] = r[i]; });
      return obj;
    });
}

/* ------------------------------------------------------------------ */
/* Análise principal                                                   */
/* ------------------------------------------------------------------ */

const novaEntidade = (tipo: TipoEntidade, nome: string, cnpj: string): Entidade => ({
  tipo, nome, cnpj, subitems: [], totalCargas: 0, pesoTotalEntregue: 0, declaradas: 0,
  testadasPositivas: 0, testadasNegativas: 0, pesoDeclaradas: 0, pesoPositivas: 0, pesoNegativas: 0,
  participantes: 0, outros: 0, pesoAuditadoTotal: 0, detalhesCargas: [], horasCount: {}, horarioPico: 'N/D',
});

function calcularPico(lista: Entidade[]) {
  for (const e of lista) {
    let max = -1, pico = -1;
    for (const h in e.horasCount) {
      if (e.horasCount[h] > max) { max = e.horasCount[h]; pico = Number(h); }
    }
    if (pico >= 0) {
      e.horarioPico = `${String(pico).padStart(2, '0')}:00 – ${String((pico + 1) % 24).padStart(2, '0')}:00`;
    }
  }
}

/**
 * Confere se as linhas parecem a planilha de acompanhamento de cargas.
 * Devolve a mensagem de erro, ou null quando está tudo certo.
 */
export function validarPlanilhaCargas(linhas: Linha[]): string | null {
  if (!linhas.length) return 'A planilha não tem linhas de dados.';
  const amostra = linhas.slice(0, 50);
  const tem = (cols: string[]) => amostra.some(l => { const v = getVal(l, cols); return v !== null && v !== undefined && v !== ''; });
  const faltam = [
    !tem(COL.produtor) && 'Produtor',
    !tem(COL.peso) && 'Peso líquido',
    !tem(COL.documento) && 'Número do documento (romaneio)',
    !tem(COL.teste) && 'Resultado do teste',
  ].filter(Boolean);
  // aceita a falta de uma coluna (planilhas variam), mas não de duas ou mais
  return faltam.length >= 2 ? `Esta não parece ser a planilha de acompanhamento de cargas. Não encontrei as colunas: ${faltam.join(', ')}.` : null;
}

/** Converte as linhas da planilha em cargas (uma por linha). */
export function linhasParaCargas(linhas: Linha[]): Carga[] {
  return linhas.map((linha, i) => {
    const produtor = texto(getVal(linha, COL.produtor)).trim() || 'NÃO INFORMADO';
    const filialNome = texto(getVal(linha, COL.filial), 'UNIDADE DESCONHECIDA');
    const filialCnpj = texto(getVal(linha, COL.cnpjFilial));
    const resultadoTeste = texto(getVal(linha, COL.teste)).trim();
    const data = lerData(getVal(linha, COL.data));
    const horario = lerHora(getVal(linha, COL.hora));
    const documento = texto(getVal(linha, COL.documento), '-');
    const docNum = parseInt(documento, 10);
    return {
      id: texto(getVal(linha, COL.id), `S/ID-${i + 1}`),
      data: data || 'N/D',
      horario: horario || 'N/D',
      timestamp: paraTimestamp(data, horario),
      unidade: filialCnpj ? `${filialNome} (${filialCnpj})` : filialNome,
      filialNome,
      filialCnpj,
      resultadoTeste: resultadoTeste || 'Sem Teste',
      classe: classificarTeste(resultadoTeste),
      documento,
      numeroDocumento: isNaN(docNum) ? null : docNum,
      auditor: texto(getVal(linha, COL.auditor), 'Indisponível'),
      placa: texto(getVal(linha, COL.placa), '-'),
      produtor,
      cnpj: texto(getVal(linha, COL.cpfProdutor)).trim(),
      naoAcompanhada: texto(getVal(linha, COL.naoAcompanhada)).trim().toLowerCase() === 'sim',
      peso: paraNumero(getVal(linha, COL.peso)),
      pesoAuditado: paraNumero(getVal(linha, COL.pesoAuditado)),
    };
  });
}

/** Agrega cargas por produtor e por filial e detecta os alertas. */
export function agregar(cargas: Carga[], arquivo: string): Analise {
  const pMap = new Map<string, Entidade>();
  const fMap = new Map<string, Entidade>();

  for (const carga of cargas) {
    const chaveFilial = `${carga.filialNome}|${carga.filialCnpj || 'S/N'}`;
    if (!pMap.has(carga.produtor)) pMap.set(carga.produtor, novaEntidade('produtor', carga.produtor, ''));
    if (!fMap.has(chaveFilial)) fMap.set(chaveFilial, novaEntidade('filial', carga.unidade, carga.filialCnpj));
    const p = pMap.get(carga.produtor)!;
    const f = fMap.get(chaveFilial)!;
    const horaNum = carga.horario.includes(':') ? parseInt(carga.horario.split(':')[0], 10) : -1;
    const peso = carga.peso;

    for (const e of [p, f]) {
      e.totalCargas++;
      e.pesoTotalEntregue += peso;
      e.pesoAuditadoTotal += carga.pesoAuditado;
      e.detalhesCargas.push(carga);
      if (horaNum >= 0) e.horasCount[horaNum] = (e.horasCount[horaNum] || 0) + 1;
      switch (carga.classe) {
        case 'declarada': e.declaradas++; e.pesoDeclaradas += peso; break;
        case 'positiva': e.testadasPositivas++; e.pesoPositivas += peso; break;
        case 'negativa': e.testadasNegativas++; e.pesoNegativas += peso; break;
        case 'participante': e.participantes++; break;
        default: e.outros++;
      }
    }
    if (!p.subitems.includes(carga.unidade)) p.subitems.push(carga.unidade);
    if (!f.subitems.includes(carga.produtor)) f.subitems.push(carga.produtor);
    if (!p.cnpj && carga.cnpj) p.cnpj = carga.cnpj;
  }

  const porVolume = (a: Entidade, b: Entidade) => b.pesoTotalEntregue - a.pesoTotalEntregue;
  const produtores = [...pMap.values()].sort(porVolume);
  const filiais = [...fMap.values()].sort(porVolume);
  calcularPico(produtores);
  calcularPico(filiais);

  return { arquivo, produtores, filiais, cargas, alertas: detectarAlertas(produtores) };
}

export function analisarLinhas(linhas: Linha[], arquivo: string): Analise {
  return agregar(linhasParaCargas(linhas), arquivo);
}

/**
 * Produtor com carga Negativa misturada com Positiva/Declarada = testagem contraditória.
 */
export function detectarAlertas(produtores: Entidade[]): Alerta[] {
  const alertas: Alerta[] = [];
  for (const p of produtores) {
    if (p.nome === 'NÃO INFORMADO') continue;
    if (p.testadasNegativas === 0 || (p.testadasPositivas === 0 && p.declaradas === 0)) continue;

    const envolvidas = p.detalhesCargas
      .filter(c => c.classe === 'negativa' || c.classe === 'positiva' || c.classe === 'declarada')
      .sort((a, b) => a.timestamp - b.timestamp);

    const plural = (n: number, s: string, pl: string) => `${n} ${n === 1 ? s : pl}`;
    const outras = [
      p.testadasPositivas && plural(p.testadasPositivas, 'positiva', 'positivas'),
      p.declaradas && plural(p.declaradas, 'declarada', 'declaradas'),
    ].filter(Boolean).join(' e ');

    const doc = envolvidas[0]?.cnpj ? `***${envolvidas[0].cnpj.slice(-4)}` : '';
    alertas.push({
      tipo: 'TESTAGEM_CONTRADITORIA',
      nivel: 'CRITICO',
      produtor: p.nome,
      documentoFinal: doc,
      titulo: 'Testagem contraditória',
      descricao: `${plural(p.testadasNegativas, 'carga negativa', 'cargas negativas')} junto com ${outras} do mesmo produtor. Abaixo, as cargas envolvidas em ordem cronológica.`,
      timestamp: envolvidas[envolvidas.length - 1]?.timestamp ?? 0,
      cargasEnvolvidas: envolvidas,
    });
  }
  return alertas.sort((a, b) => b.timestamp - a.timestamp);
}

/* ------------------------------------------------------------------ */
/* Comparativo (auditado × acumulado)                                  */
/* ------------------------------------------------------------------ */

export function compararAcumulado(linhasAcumulado: Linha[], cargasAuditadas: Carga[]): ResultadoComparativo[] {
  // índice por número de romaneio: evita varrer todas as cargas para cada linha do acumulado
  const indice = new Map<number, Carga[]>();
  for (const c of cargasAuditadas) {
    if (c.numeroDocumento === null) continue;
    const l = indice.get(c.numeroDocumento);
    if (l) l.push(c); else indice.set(c.numeroDocumento, [c]);
  }

  const resultados: ResultadoComparativo[] = [];
  for (const acum of linhasAcumulado) {
    const docBruto = texto(getVal(acum, COL.documento), '-');
    const romaneio = parseInt(docBruto, 10);
    if (!romaneio) continue;

    const placaBruta = texto(getVal(acum, COL.placa)).trim();
    const placaBusca = placaBruta.toLowerCase();
    const acumulado = {
      produtor: texto(getVal(acum, COL.produtor)).trim() || 'NÃO INFORMADO',
      placa: placaBruta || '-',
      peso: paraNumero(getVal(acum, COL.peso)),
      teste: texto(getVal(acum, COL.teste)).trim(),
      documento: docBruto,
    };

    // romaneio + placa, para não casar duplicatas erradas
    const original = (indice.get(romaneio) ?? []).find(c => {
      const pl = c.placa.toLowerCase();
      return placaBusca === '' || pl.includes(placaBusca) || placaBusca.includes(pl);
    });

    if (!original) {
      resultados.push({
        romaneio, status: 'NÃO ENCONTRADO NA AUDITORIA', original: null, acumulado,
        divergencias: { produtor: false, placa: false, peso: false, teste: false },
      });
      continue;
    }

    // carga sem teste na auditoria aparece como 'Sem Teste'; equivale à célula vazia do acumulado
    const tOrig = original.classe === 'outro' && original.resultadoTeste === 'Sem Teste' ? '' : original.resultadoTeste.trim().toLowerCase();
    const tAcum = acumulado.teste.toLowerCase();
    // Declarada e Positiva são compatíveis; divergência real só quando envolve Negativa (ou outro resultado)
    const compativel = (tOrig.includes('declarada') && tAcum.includes('positiva')) ||
      (tOrig.includes('positiva') && tAcum.includes('declarada'));

    const divergencias = {
      produtor: normalizarTexto(original.produtor) !== normalizarTexto(acumulado.produtor),
      placa: normalizarTexto(original.placa) !== normalizarTexto(acumulado.placa),
      peso: Math.abs(original.peso - acumulado.peso) > 1, // tolerância de 1 kg
      teste: tOrig !== tAcum && !compativel,
    };

    let status: ResultadoComparativo['status'] = 'OK';
    if (divergencias.teste) status = 'DIVERGENTE';
    else if (divergencias.produtor || divergencias.placa || divergencias.peso) status = 'POSSÍVEL RATEIO';

    resultados.push({
      romaneio, status, divergencias, acumulado,
      original: {
        produtor: original.produtor, placa: original.placa, peso: original.peso,
        teste: original.resultadoTeste, documento: original.documento, cnpj: original.cnpj,
      },
    });
  }
  return resultados;
}

export async function exportarComparativo(resultados: ResultadoComparativo[], nomeArquivo: string) {
  const xlsx = await import('xlsx');
  const linhas = resultados.map(r => ({
    Romaneio: r.romaneio,
    Status: r.status,
    'Produtor (auditado)': r.original?.produtor ?? '',
    'Produtor (acumulado)': r.acumulado.produtor,
    'Placa (auditado)': r.original?.placa ?? '',
    'Placa (acumulado)': r.acumulado.placa,
    'Peso kg (auditado)': r.original?.peso ?? '',
    'Peso kg (acumulado)': r.acumulado.peso,
    'Teste (auditado)': r.original?.teste ?? '',
    'Teste (acumulado)': r.acumulado.teste,
    Divergências: [
      r.divergencias.produtor && 'Produtor',
      r.divergencias.placa && 'Placa',
      r.divergencias.peso && 'Peso',
      r.divergencias.teste && 'Teste',
      !r.original && 'Romaneio externo',
    ].filter(Boolean).join(', '),
  }));
  const ws = xlsx.utils.json_to_sheet(linhas);
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, ws, 'Comparativo');
  xlsx.writeFile(wb, nomeArquivo);
}

/** Exporta uma lista de cargas (extrato, divergências) para .xlsx. */
export async function exportarCargas(cargas: Carga[], nomeArquivo: string, aba = 'Cargas') {
  const xlsx = await import('xlsx');
  const linhas = cargas.map(c => ({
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
  }));
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(linhas), aba.slice(0, 31));
  xlsx.writeFile(wb, nomeArquivo);
}

/** Nome de arquivo seguro: sem acentos nem caracteres especiais. */
export const nomeSeguro = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 60);
