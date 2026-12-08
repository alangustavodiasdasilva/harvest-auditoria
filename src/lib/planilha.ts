import { situacaoDocumento } from './documento';
import type {
  Alerta, Analise, Carga, ClasseTeste, Entidade, Leitura, Linha, ResultadoComparativo, TipoEntidade,
} from './tipos';

/* ------------------------------------------------------------------ */
/* Nomes de coluna aceitos (em ordem de prioridade)                    */
/* ------------------------------------------------------------------ */
export const COL = {
  produtor: ['PRODUTOR', 'NOME PRODUTOR', 'CLIENTE', 'NOME DO PRODUTOR'],
  filial: ['RAZÃO SOCIAL FILIAL PDR', 'UNIDADE PDR', 'UNIDADE', 'FILIAL', 'LOCAL', 'CIDADE FILIAL', 'CIDADE'],
  cnpjFilial: ['CNPJ FILIAL PDR', 'CNPJ DA FILIAL', 'CNPJ FILIAL'],
  /** Coluna "CNPJ" sem dizer de quem é: o dono é decidido olhando a planilha inteira. */
  cnpjGenerico: ['CNPJ'],
  peso: ['PESO LÍQUIDO C/ DESCONTO (KG)', 'PESO LÍQUIDO (KG)', 'PESO LÍQUIDO', 'PESO LIQUIDO', 'PSP', 'PESO', 'VOLUME', 'TOTAL'],
  pesoAuditado: ['PESO AUDITADO', 'VOLUME AUDITADO', 'AUDITADO (KG)', 'AUDITADO', 'TOTAL AUDITADO', 'VOL. AUDITADO'],
  teste: ['RESULTADO DO TESTE ACOMPANHADO', 'RESULTADO DO TESTE', 'TESTE', 'RESULTADO'],
  naoAcompanhada: ['NÃO ACOMPANHADA'],
  acompanhada: ['ACOMPANHADA'],
  data: ['DATA', 'DATA EMISSÃO', 'EMISSÃO', 'DT_EMISSAO'],
  hora: ['HORÁRIO', 'HORA'],
  documento: ['NÚMERO DOCUMENTO', 'ROMANEIO', 'Nº DOCUMENTO', 'Nº DOC', 'DOCUMENTO', 'CÓD. DOCUMENTO', 'COD. DOCUMENTO', 'Cód', 'CÓDIGO', 'COD', 'Nº'],
  auditor: ['CÓDIGO VISITA', 'EMPRESA HARVEST', 'AUDITOR', 'RESPONSAVEL'],
  placa: ['PLACA DO CAMINHÃO', 'PLACA', 'VEICULO'],
  cpfProdutor: ['CNPJ/CPF PRODUTOR', 'CPF/CNPJ PRODUTOR', 'CPF PRODUTOR', 'CNPJ PRODUTOR', 'CPF/CNPJ', 'CPF'],
  id: ['ID'],
};

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Normaliza texto para comparação: sem acentos, maiúsculo e sem espaços nas pontas. */
export const normalizarTexto = (s: string) => (s ? semAcento(s).toUpperCase().trim() : '');

/**
 * Lê o valor da primeira coluna preenchida da linha, na ordem de prioridade dada.
 * A comparação ignora maiúsculas e acentos. Coluna que existe mas está vazia
 * não esconde a seguinte (ex.: "peso c/ desconto" vazio e "peso líquido" preenchido).
 */
export function getVal(obj: Linha, keys: string[]): unknown {
  const mapa: Record<string, string> = {};
  for (const prop in obj) {
    if (prop) mapa[semAcento(prop.toLowerCase())] = prop;
  }
  for (const key of keys) {
    const real = mapa[semAcento(key.toLowerCase())];
    if (real === undefined) continue;
    const v = obj[real];
    if (v !== null && v !== undefined && String(v).trim() !== '') return v;
  }
  return null;
}

/** Converte "12.345,67", " 1 200 ", "30480.5" ou número para number. */
export function paraNumero(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const t = v.replace(/\s/g, '').replace(/[^\d.,-]/g, '');
    // ponto só é milhar no formato 1.234.567(,89); o contrário (1,234,567.89) também é aceito
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return parseFloat(t.replace(/\./g, '').replace(',', '.')) || 0;
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return parseFloat(t.replace(/,/g, '')) || 0;
    return parseFloat(t.replace(',', '.')) || 0;
  }
  return 0;
}

const texto = (v: unknown, padrao = '') => (v === null || v === undefined || v === '' ? padrao : String(v));

/** Data do Excel (número serial) ou texto → "dd/mm/aaaa". */
function lerData(v: unknown): string {
  if (typeof v === 'number' && v > 30000) {
    // conta em UTC: com a base no fuso local, MT, MS e BA caíam um dia antes
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  }
  return texto(v).trim();
}

/** Hora do Excel (fração do dia) ou texto → "HH:MM". */
function lerHora(v: unknown): string {
  if (typeof v === 'number' && Number.isFinite(v)) {
    // número inteiro de 1 a 23 é a hora cheia, não fração de dia
    if (Number.isInteger(v) && v >= 1 && v < 24) return `${String(v).padStart(2, '0')}:00`;
    // inteiro como 830 ou 1430 é hora e minuto colados
    if (Number.isInteger(v) && v >= 100 && v <= 2359 && v % 100 < 60) return `${String(Math.floor(v / 100)).padStart(2, '0')}:${String(v % 100).padStart(2, '0')}`;
    const minutos = Math.round((v % 1) * 1440) % 1440;
    return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
  }
  // "14h30" e "14h" também valem
  const t = texto(v).trim();
  const m = /^(\d{1,2})\s*h\s*(\d{2})?\s*(?:min)?$/i.exec(t);
  return m ? `${m[1].padStart(2, '0')}:${m[2] ?? '00'}` : t;
}

function paraTimestamp(dataBruta: string, hora: string): number {
  // aceita dd/mm/aaaa, dd-mm-aaaa, dd/mm/aa e aaaa-mm-dd, com ou sem hora depois
  const partes = dataBruta.trim().split(/[\sT]/)[0].split(/[/.-]/).map(Number);
  if (partes.length !== 3 || partes.some(n => !Number.isFinite(n))) return 0;
  const mes = partes[1];
  let dia = partes[0], ano = partes[2];
  if (dia > 31) [dia, ano] = [ano, dia];
  if (ano < 100) ano += 2000;
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return 0;
  let h = 0, m = 0;
  if (hora.includes(':')) [h, m] = hora.split(':').map(Number);
  h = h || 0; m = m || 0;
  if (ano < 2000 || h > 23 || m > 59) return 0;
  const d = new Date(ano, mes - 1, dia, h, m);
  // 31/02 não pode virar 03/03
  if (isNaN(d.getTime()) || d.getDate() !== dia || d.getMonth() !== mes - 1) return 0;
  return d.getTime();
}

export function classificarTeste(resultado: string): ClasseTeste {
  const r = normalizarTexto(resultado);
  // "Não testada", "Não declarada", "Sem teste": não é nenhum dos resultados
  if (/^(NAO|SEM)\b/.test(r)) return 'outro';
  if (/DECLARAD/.test(r)) return 'declarada';
  if (/POSITIV/.test(r) || r === 'POS') return 'positiva';
  if (/NEGATIV/.test(r) || r === 'NEG') return 'negativa';
  if (/PARTICIPANTE/.test(r)) return 'participante';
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

  // o cabeçalho é a linha com mais células que batem com nomes de coluna conhecidos
  // (um título como "Relatório de cargas - Unidade X" acima dele não confunde)
  const nomes = new Set(Object.values(COL).flat().map(k => semAcento(k.toLowerCase())));
  let iCab = -1, melhor = 0;
  for (let i = 0; i < Math.min(bruto.length, 10); i++) {
    const n = (bruto[i] ?? []).filter(c => nomes.has(semAcento(String(c ?? '').replace(/\s+/g, ' ').trim().toLowerCase()))).length;
    if (n > melhor) { melhor = n; iCab = i; }
  }
  if (iCab < 0) {
    iCab = 1;
    for (let i = 0; i < Math.min(bruto.length, 10); i++) {
      const s = JSON.stringify(bruto[i] ?? []).toLowerCase();
      if (s.includes('produtor') || s.includes('romaneio') || s.includes('unidade') || s.includes('documento')) { iCab = i; break; }
    }
  }

  const cab = (bruto[iCab] ?? []).map(h => (h === null || h === undefined ? '' : String(h).replace(/\s+/g, ' ').trim()));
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
  tipo, nome, cnpj, subitems: [], ligados: [], totalCargas: 0, pesoTotalEntregue: 0, declaradas: 0,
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

const soDigitos = (s: string) => s.replace(/\D/g, '').replace(/^0+/, '');
const chaveNome = (s: string) => normalizarTexto(s).replace(/\s+/g, ' ');
/** Placa só com letras e números: "ABC-1234" e "abc 1234" são a mesma. */
const chavePlaca = (s: string) => normalizarTexto(s).replace(/[^A-Z0-9]/g, '');
/** Romaneio para comparação: "000123", "12.345" e "2025/881" viram "123", "12345" e "2025881". */
export const chaveRomaneio = (s: string) => normalizarTexto(s).replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');

/**
 * Uma coluna chamada só "CNPJ" pode ser da filial ou do produtor.
 * Se há coluna própria de um deles, o "CNPJ" solto é do outro; sem nenhuma,
 * é da filial quando cada filial tem sempre o mesmo valor.
 */
function donoDoCnpjGenerico(linhas: Linha[]): 'filial' | 'produtor' | null {
  if (!linhas.some(l => getVal(l, COL.cnpjGenerico) !== null)) return null;
  if (linhas.some(l => getVal(l, COL.cnpjFilial) !== null)) return 'produtor';
  if (linhas.some(l => getVal(l, COL.cpfProdutor) !== null)) return 'filial';
  const porFilial = new Map<string, Set<string>>();
  for (const l of linhas) {
    const v = soDigitos(texto(getVal(l, COL.cnpjGenerico)));
    if (!v) continue;
    const f = chaveNome(texto(getVal(l, COL.filial)));
    if (!porFilial.has(f)) porFilial.set(f, new Set());
    porFilial.get(f)!.add(v);
  }
  return [...porFilial.values()].every(s => s.size === 1) ? 'filial' : 'produtor';
}

/** Converte as linhas da planilha em cargas (uma por linha). */
export function linhasParaCargas(todas: Linha[]): Carga[] {
  // linha de total ou rodapé (sem romaneio, teste, placa nem data) não é carga
  const linhas = todas.filter(l => [COL.documento, COL.teste, COL.placa, COL.data].some(c => getVal(l, c) !== null));
  const generico = donoDoCnpjGenerico(linhas);
  const sn = (v: unknown) => normalizarTexto(texto(v));
  return linhas.map((linha, i) => {
    const produtor = texto(getVal(linha, COL.produtor)).trim() || 'NÃO INFORMADO';
    const filialNome = texto(getVal(linha, COL.filial), 'UNIDADE DESCONHECIDA').replace(/\s+/g, ' ').trim();
    const cnpjSolto = texto(getVal(linha, COL.cnpjGenerico)).trim();
    const filialCnpj = texto(getVal(linha, COL.cnpjFilial)).trim() || (generico === 'filial' ? cnpjSolto : '');
    const vNao = getVal(linha, COL.naoAcompanhada);
    // a coluna "ACOMPANHADA" tem o sentido contrário de "NÃO ACOMPANHADA"
    const naoAcompanhada = vNao !== null
      ? ['SIM', 'S', 'X', 'TRUE', 'VERDADEIRO', '1'].includes(sn(vNao))
      : ['NAO', 'N', 'FALSE', 'FALSO', '0'].includes(sn(getVal(linha, COL.acompanhada)));
    const resultadoTeste = texto(getVal(linha, COL.teste)).trim();
    const dataBruta = getVal(linha, COL.data);
    const data = lerData(dataBruta);
    // sem coluna de hora, aproveita a hora que vier junto da data (número do Excel com fração)
    const horario = lerHora(getVal(linha, COL.hora)) ||
      (typeof dataBruta === 'number' && dataBruta > 30000 && dataBruta % 1 > 0 ? lerHora(dataBruta % 1) : '') ||
      (/\s(\d{1,2}:\d{2})/.exec(texto(dataBruta))?.[1].padStart(5, '0') ?? '');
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
      resultadoTeste: ['', '-', 'SEM TESTE'].includes(normalizarTexto(resultadoTeste)) ? 'Sem Teste' : resultadoTeste,
      classe: classificarTeste(resultadoTeste),
      documento,
      numeroDocumento: isNaN(docNum) ? null : docNum,
      auditor: texto(getVal(linha, COL.auditor), 'Indisponível'),
      placa: texto(getVal(linha, COL.placa), '-'),
      produtor,
      cnpj: texto(getVal(linha, COL.cpfProdutor)).trim() || (generico === 'produtor' ? cnpjSolto : ''),
      naoAcompanhada,
      peso: paraNumero(getVal(linha, COL.peso)),
      pesoAuditado: paraNumero(getVal(linha, COL.pesoAuditado)),
    };
  });
}

function somarCarga(e: Entidade, carga: Carga) {
  const horaNum = carga.horario.includes(':') ? parseInt(carga.horario.split(':')[0], 10) : -1;
  const peso = carga.peso;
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

/** Junta uma lista qualquer de cargas num extrato só (ex.: "todas as negativas"). */
export function resumirCargas(nome: string, cargas: Carga[]): Entidade {
  const e = novaEntidade('filial', nome, '');
  for (const c of cargas) somarCarga(e, c);
  calcularPico([e]);
  return e;
}

/** Diz o que foi entendido da planilha: cada dado esperado e em que coluna foi achado. */
export function diagnosticarLeitura(linhas: Linha[], cargas: number): Leitura {
  const dados: [string, string[], boolean][] = [
    ['Filial', COL.filial, true], ['CNPJ da filial', [...COL.cnpjFilial, ...COL.cnpjGenerico], false],
    ['Produtor', COL.produtor, true], ['CPF/CNPJ do produtor', [...COL.cpfProdutor, ...COL.cnpjGenerico], false],
    ['Data', COL.data, true], ['Horário', COL.hora, false],
    ['Romaneio', COL.documento, true], ['Placa', COL.placa, false],
    ['Peso líquido', COL.peso, true], ['Peso auditado', COL.pesoAuditado, false],
    ['Resultado do teste', COL.teste, true], ['Acompanhamento', [...COL.naoAcompanhada, ...COL.acompanhada], false],
    ['Auditor / código da visita', COL.auditor, false],
  ];
  // nomes de coluna como estão na planilha, olhando todas as linhas (uma coluna pode começar vazia)
  const nomes = new Map<string, string>();
  for (const l of linhas) for (const k in l) if (l[k] !== null && l[k] !== undefined && l[k] !== '') nomes.set(semAcento(k.toLowerCase()), k);
  return {
    linhas: linhas.length,
    cargas,
    colunas: dados.map(([dado, aceitos, essencial]) => {
      const achada = aceitos.map(a => nomes.get(semAcento(a.toLowerCase()))).find(Boolean) ?? null;
      return { dado, coluna: achada, essencial };
    }),
  };
}

/** Agrega cargas por produtor e por filial e detecta os alertas. */
export function agregar(cargas: Carga[], arquivo: string): Analise {
  const pMap = new Map<string, Entidade>();
  const fMap = new Map<string, Entidade>();

  // Produtor é o par nome + CPF/CNPJ, com o nome comparado sem acento, caixa nem espaço sobrando.
  // Assim "JOÃO DA SILVA" e "Joao da  Silva" são um só, e dois homônimos com
  // documentos diferentes não se misturam (o que dava alerta falso).
  const docsDoNome = new Map<string, Set<string>>();
  for (const c of cargas) {
    const d = soDigitos(c.cnpj);
    if (!d) continue;
    const n = chaveNome(c.produtor);
    if (!docsDoNome.has(n)) docsDoNome.set(n, new Set());
    docsDoNome.get(n)!.add(d);
  }
  const chaveProdutor = (c: Carga) => {
    const n = chaveNome(c.produtor), docs = docsDoNome.get(n);
    // CPF/CNPJ que passa nos dígitos verificadores identifica o produtor sozinho:
    // mudar a grafia do nome não separa as cargas (e não esconde a testagem contraditória)
    if (situacaoDocumento(c.cnpj) === 'ok') return `doc:${soDigitos(c.cnpj)}`;
    // linha sem documento de um nome que só tem um documento nas outras: é o mesmo produtor
    const d = soDigitos(c.cnpj) || (docs?.size === 1 ? [...docs][0] : '');
    return d && docs?.size === 1 && situacaoDocumento([...docs][0]) === 'ok' ? `doc:${d}` : `${n}|${d}`;
  };

  for (const carga of cargas) {
    const chaveProd = chaveProdutor(carga);
    const chaveFilial = soDigitos(carga.filialCnpj) ? `doc:${soDigitos(carga.filialCnpj)}` : `nome:${chaveNome(carga.filialNome)}`;
    if (!pMap.has(chaveProd)) pMap.set(chaveProd, novaEntidade('produtor', carga.produtor, ''));
    if (!fMap.has(chaveFilial)) fMap.set(chaveFilial, novaEntidade('filial', carga.unidade, carga.filialCnpj));
    const p = pMap.get(chaveProd)!;
    const f = fMap.get(chaveFilial)!;
    // a mesma filial escrita de formas diferentes passa a usar um rótulo só
    if (carga.unidade !== f.nome) carga.unidade = f.nome;

    for (const e of [p, f]) somarCarga(e, carga);
    if (!p.subitems.includes(f.nome)) p.subitems.push(f.nome);
    if (!f.subitems.includes(p.nome)) f.subitems.push(p.nome);
    if (!p.ligados.includes(f)) p.ligados.push(f);
    if (!f.ligados.includes(p)) f.ligados.push(p);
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
 * Quão forte é o indício de testagem contraditória, com o motivo em uma frase.
 * Forte: resultados opostos no mesmo dia, na mesma placa, ou negativas em maioria.
 * Fraco: uma única negativa perdida entre muitas outras cargas, espalhadas no tempo.
 */
export function forcaDoIndicio(cargas: Carga[]): { forca: Alerta['forca']; motivo: string } {
  const neg = cargas.filter(c => c.classe === 'negativa');
  const outras = cargas.filter(c => c.classe !== 'negativa');
  const pl = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
  const resumo = `${pl(neg.length, 'negativa', 'negativas')} e ${pl(outras.length, 'outra', 'outras')}`;
  const placa = (c: Carga) => chavePlaca(c.placa);
  const filiais = new Set(cargas.map(c => c.unidade)).size;
  const onde = filiais === 1 ? 'na mesma filial' : `em ${filiais} filiais`;

  const mesmoDia = neg.find(n => n.timestamp && outras.some(o => o.data === n.data));
  if (mesmoDia) return { forca: 'forte', motivo: `Negativa e outro resultado no mesmo dia (${mesmoDia.data}), ${onde}.` };
  const mesmaPlaca = neg.find(n => placa(n) && outras.some(o => placa(o) === placa(n)));
  if (mesmaPlaca && neg.length > 1) return { forca: 'forte', motivo: `${resumo}, com o mesmo caminhão (${mesmaPlaca.placa}) nos dois resultados.` };
  if (neg.length >= outras.length && neg.length > 1) return { forca: 'forte', motivo: `${resumo}: as negativas são maioria, ${onde}.` };

  const ts = cargas.map(c => c.timestamp).filter(Boolean);
  const dias = ts.length > 1 ? Math.round((Math.max(...ts) - Math.min(...ts)) / 86400000) : 0;
  const prazo = ts.length > 1 ? `em ${dias === 0 ? 'um dia' : `${dias} dias`}` : 'sem datas para comparar';
  if (neg.length === 1 && outras.length >= 8) return { forca: 'fraca', motivo: `1 negativa entre ${outras.length} outras cargas, ${prazo}, ${onde}.` };
  return { forca: 'media', motivo: `${resumo} ${prazo}, ${onde}${mesmaPlaca ? `, mesma placa (${mesmaPlaca.placa})` : ''}.` };
}

/**
 * Produtor com carga Negativa misturada com Positiva/Declarada = testagem contraditória.
 */
export function detectarAlertas(produtores: Entidade[]): Alerta[] {
  const alertas: Alerta[] = [];
  for (const p of produtores) {
    // sem nome e sem documento não dá para dizer que é o mesmo produtor
    if (p.nome === 'NÃO INFORMADO' && !p.cnpj) continue;
    if (p.testadasNegativas === 0 || (p.testadasPositivas === 0 && p.declaradas === 0)) continue;

    const envolvidas = p.detalhesCargas
      .filter(c => c.classe === 'negativa' || c.classe === 'positiva' || c.classe === 'declarada')
      .sort((a, b) => a.timestamp - b.timestamp);

    const plural = (n: number, s: string, pl: string) => `${n} ${n === 1 ? s : pl}`;
    const outras = [
      p.testadasPositivas && plural(p.testadasPositivas, 'positiva', 'positivas'),
      p.declaradas && plural(p.declaradas, 'declarada', 'declaradas'),
    ].filter(Boolean).join(' e ');

    // só mostra o final quando há mesmo um número (a célula pode vir com "Não informado")
    const bruto = envolvidas.find(c => c.cnpj.replace(/\D/g, '').length >= 4)?.cnpj ?? '';
    const doc = bruto ? `***${bruto.replace(/\D/g, '').slice(-4)}` : '';
    const { forca, motivo } = forcaDoIndicio(envolvidas);
    alertas.push({
      tipo: 'TESTAGEM_CONTRADITORIA',
      nivel: forca === 'forte' ? 'CRITICO' : forca === 'media' ? 'ALTO' : 'MEDIO',
      forca, motivo,
      produtor: p.nome,
      documentoFinal: doc,
      titulo: 'Testagem contraditória',
      descricao: `${plural(p.testadasNegativas, 'carga negativa', 'cargas negativas')} junto com ${outras} do mesmo produtor. Abaixo, as cargas envolvidas em ordem cronológica.`,
      timestamp: envolvidas[envolvidas.length - 1]?.timestamp ?? 0,
      cargasEnvolvidas: envolvidas,
    });
  }
  const ordem = { forte: 0, media: 1, fraca: 2 };
  return alertas.sort((a, b) => ordem[a.forca] - ordem[b.forca] || b.timestamp - a.timestamp);
}

/* ------------------------------------------------------------------ */
/* Comparativo (auditado × acumulado)                                  */
/* ------------------------------------------------------------------ */

export function compararAcumulado(linhasAcumulado: Linha[], cargasAuditadas: Carga[]): ResultadoComparativo[] {
  // índice pelo romaneio em texto: evita varrer tudo e não corta "2025/881" em 2025
  const indice = new Map<string, Carga[]>();
  for (const c of cargasAuditadas) {
    const k = chaveRomaneio(c.documento);
    if (!k) continue;
    const l = indice.get(k);
    if (l) l.push(c); else indice.set(k, [c]);
  }

  const semDiv = { produtor: false, placa: false, peso: false, teste: false };
  const usadas = new Set<Carga>();
  const vistas = new Set<string>();
  const resultados: ResultadoComparativo[] = [];
  /** Linhas do acumulado que casaram com cada carga (mais de uma = rateio no acumulado). */
  const casadas = new Map<Carga, ResultadoComparativo[]>();

  for (const acum of linhasAcumulado) {
    const docBruto = texto(getVal(acum, COL.documento)).trim();
    const chave = chaveRomaneio(docBruto);
    if (!chave) continue;

    const placaBruta = texto(getVal(acum, COL.placa)).trim();
    const placaBusca = chavePlaca(placaBruta);
    const filialAcum = chaveNome(texto(getVal(acum, COL.filial)));
    const acumulado = {
      produtor: texto(getVal(acum, COL.produtor)).trim() || 'NÃO INFORMADO',
      placa: placaBruta || '-',
      peso: paraNumero(getVal(acum, COL.peso)),
      teste: texto(getVal(acum, COL.teste)).trim(),
      documento: docBruto,
    };

    // candidatas: placa idêntica; senão placa parcial; senão um dos lados sem placa;
    // e, se o romaneio só tem uma carga, ela mesma (placa digitada errada vira divergência de placa)
    const doRomaneio = indice.get(chave) ?? [];
    let candidatas = doRomaneio.filter(c => placaBusca !== '' && chavePlaca(c.placa) === placaBusca);
    if (!candidatas.length) candidatas = doRomaneio.filter(c => { const pl = chavePlaca(c.placa); return pl !== '' && placaBusca !== '' && (pl.includes(placaBusca) || placaBusca.includes(pl)); });
    if (!candidatas.length) candidatas = doRomaneio.filter(c => placaBusca === '' || chavePlaca(c.placa) === '');
    if (!candidatas.length && doRomaneio.length === 1) candidatas = doRomaneio;

    // entre as candidatas, a que mais parece esta linha: mesma filial, mesmo produtor, mesmo peso, ainda livre
    const pontos = (c: Carga) =>
      (filialAcum && chaveNome(c.filialNome) === filialAcum ? 4 : 0) +
      (chaveNome(c.produtor) === chaveNome(acumulado.produtor) ? 2 : 0) +
      (Math.abs(c.peso - acumulado.peso) <= 1 ? 1 : 0) +
      (usadas.has(c) ? 0 : 0.5);
    const original = [...candidatas].sort((a, b) => pontos(b) - pontos(a))[0];

    const assinatura = `${chave}|${placaBusca}|${chaveNome(acumulado.produtor)}|${acumulado.peso}`;
    const repetida = vistas.has(assinatura);
    vistas.add(assinatura);

    if (!original) {
      resultados.push({ romaneio: docBruto, status: 'NÃO ENCONTRADO NA AUDITORIA', original: null, acumulado, divergencias: { ...semDiv } });
      continue;
    }

    const ladoOriginal = {
      produtor: original.produtor, placa: original.placa, peso: original.peso,
      teste: original.resultadoTeste, documento: original.documento, cnpj: original.cnpj,
    };

    // linha idêntica a outra já vista, sem carga auditada livre para ela
    if (repetida && usadas.has(original)) {
      resultados.push({
        romaneio: docBruto, status: 'DUPLICADO NO ACUMULADO', original: ladoOriginal, carga: original, acumulado, divergencias: { ...semDiv },
        observacao: 'Esta linha aparece mais de uma vez no acumulado, mas a auditoria tem uma carga só.',
      });
      continue;
    }
    usadas.add(original);

    // compara pelo tipo do resultado, não pelo texto ("Testada Positiva" = "Positiva")
    const semTeste = (t: string) => ['', 'SEM TESTE', '-'].includes(normalizarTexto(t));
    const cOrig = original.classe, cAcum = classificarTeste(acumulado.teste);
    // Declarada e Positiva são compatíveis; divergência real só quando envolve Negativa (ou outro resultado)
    const compativel = (cOrig === 'declarada' && cAcum === 'positiva') || (cOrig === 'positiva' && cAcum === 'declarada');
    const testeIgual = cOrig !== 'outro' || cAcum !== 'outro'
      ? cOrig === cAcum
      : (semTeste(original.resultadoTeste) && semTeste(acumulado.teste)) ||
        normalizarTexto(original.resultadoTeste) === normalizarTexto(acumulado.teste);

    const divergencias = {
      produtor: chaveNome(original.produtor) !== chaveNome(acumulado.produtor),
      placa: placaBusca !== '' && chavePlaca(original.placa) !== placaBusca,
      peso: Math.abs(original.peso - acumulado.peso) > 1, // tolerância de 1 kg
      teste: !testeIgual && !compativel,
    };

    let status: ResultadoComparativo['status'] = 'OK';
    if (divergencias.teste) status = 'DIVERGENTE';
    else if (divergencias.produtor || divergencias.placa || divergencias.peso) status = 'POSSÍVEL RATEIO';

    const res: ResultadoComparativo = { romaneio: docBruto, status, divergencias, acumulado, original: ladoOriginal, carga: original };
    resultados.push(res);
    const lista = casadas.get(original);
    if (lista) lista.push(res); else casadas.set(original, [res]);
  }

  // rateio no acumulado: várias linhas para a mesma carga auditada. Confere se a soma fecha.
  const kg = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(n);
  for (const [carga, linhas] of casadas) {
    if (linhas.length < 2) continue;
    const soma = linhas.reduce((s, r) => s + r.acumulado.peso, 0);
    const fecha = Math.abs(soma - carga.peso) <= linhas.length;
    for (const r of linhas) {
      if (fecha) {
        r.observacao = `Rateio confere: as ${linhas.length} linhas do acumulado somam ${kg(soma)} kg, igual ao peso auditado.`;
        if (!r.divergencias.teste) r.status = 'POSSÍVEL RATEIO';
      } else {
        r.observacao = `As ${linhas.length} linhas do acumulado somam ${kg(soma)} kg; o peso auditado é ${kg(carga.peso)} kg (diferença de ${kg(soma - carga.peso)} kg).`;
        r.status = 'DIVERGENTE';
      }
    }
  }

  // carga que o auditor viu e que não está no acumulado
  const vazio = { produtor: '', placa: '', peso: 0, teste: '', documento: '' };
  for (const c of cargasAuditadas) {
    if (usadas.has(c) || !chaveRomaneio(c.documento)) continue;
    resultados.push({
      romaneio: c.documento, status: 'AUDITADA FORA DO ACUMULADO', divergencias: { ...semDiv }, acumulado: vazio, carga: c,
      original: { produtor: c.produtor, placa: c.placa, peso: c.peso, teste: c.resultadoTeste, documento: c.documento, cnpj: c.cnpj },
      observacao: 'Carga vista na auditoria que não aparece na planilha de acumulado.',
    });
  }
  return resultados;
}

/** Nome de arquivo seguro: sem acentos nem caracteres especiais. */
export const nomeSeguro = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 60);
