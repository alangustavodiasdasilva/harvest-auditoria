/**
 * Importação da planilha semanal de rotas/escala.
 *
 * Layout esperado (cada aba da planilha):
 * - Uma linha com os dias da semana (DOMINGO … SÁBADO), cada dia ocupando 4 colunas.
 * - Logo abaixo, cabeçalho "AUDITORES | Unidade | Módulo | Entrada | Saída" (opcional).
 * - Cada auditor ocupa uma linha com o nome na coluna A (às vezes com numeração "1   JOÃO"),
 *   seguida de linhas de continuação com a coluna A vazia (segundo turno do dia).
 * - "X" em qualquer célula do dia = folga.
 * - Módulo 4 ou 8; Entrada/Saída em fração de dia do Excel, texto ("20;00") ou vazio.
 *
 * Funções puras: recebem as linhas já lidas (ex.: `xlsx.utils.sheet_to_json(ws, { header: 1, defval: '' })`).
 */
import { normalizarNome, paraMinutos } from './config';
import type { Dia, Papel } from './tipos';

export interface TurnoImportado {
  dia: Dia;
  auditorNome: string;
  unidadeRotulo: string;
  horas: 4 | 8;
  /** Minutos desde 00:00, ou null quando a célula está vazia/ilegível. */
  entrada: number | null;
  saida: number | null;
  /** Linha da planilha (1 = primeira linha), para mensagens. */
  linha: number;
}

export interface EscalaImportada {
  auditores: { nome: string; papel: Papel | null }[];
  /** Rótulos de unidade como aparecem na planilha (aparados, sem repetição). */
  unidadesCitadas: string[];
  turnos: TurnoImportado[];
  folgas: { dia: Dia; auditorNome: string }[];
  avisos: string[];
}

/** Marcadores de papel aceitos entre parênteses ou colchetes. */
const PAPEIS: Record<string, Papel> = {
  MOTORISTA: 'motorista',
  MOT: 'motorista',
  CARONA: 'carona',
  CAR: 'carona',
};

/** Espaços simples e sem espaços nas pontas. */
export function limparTexto(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Separa nome e papel: " 12  JOÃO DA SILVA (Motorista) " → { nome: "JOÃO DA SILVA", papel: "motorista" }.
 * Remove a numeração inicial, mantém a grafia (maiúsculas) como escrita, com espaços simples.
 */
export function lerNomeComPapel(bruto: string): { nome: string; papel: Papel | null } {
  let papel: Papel | null = null;
  const semPapel = String(bruto ?? '').replace(/[([]\s*([^)\]]*?)\s*[)\]]/g, (trecho, dentro: string) => {
    const chave = normalizarNome(dentro);
    const p = PAPEIS[chave];
    if (p) {
      papel = p;
      return ' ';
    }
    return trecho;
  });
  const nome = limparTexto(semPapel)
    // numeração inicial: "1 ", "12 - ", "3. ", "4) "
    .replace(/^\d+\s*[-.)º°]?\s*/, '')
    .trim();
  return { nome, papel };
}

const NOMES_DIAS: [string, Dia][] = [
  ['DOMINGO', 0],
  ['SEGUNDA', 1],
  ['TERCA', 2],
  ['QUARTA', 3],
  ['QUINTA', 4],
  ['SEXTA', 5],
  ['SABADO', 6],
];

function diaDoTexto(v: unknown): Dia | null {
  if (typeof v !== 'string') return null;
  const n = normalizarNome(v);
  if (!n) return null;
  for (const [nome, dia] of NOMES_DIAS) {
    if (n === nome || n.startsWith(`${nome} FEIRA`) || n === nome.slice(0, 3)) return dia;
  }
  return null;
}

function texto(v: unknown): string {
  if (v === null || v === undefined) return '';
  return limparTexto(String(v));
}

function ehFolga(v: unknown): boolean {
  return texto(v).toUpperCase() === 'X';
}

/** Minutos a partir da célula; aceita data+hora do Excel (usa só a fração do dia). */
function minutosCelula(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 24) return paraMinutos(v - Math.floor(v));
  return paraMinutos(v);
}

function horasModulo(v: unknown): 4 | 8 | null {
  if (typeof v === 'number') return v === 4 || v === 8 ? v : null;
  const m = texto(v).match(/^(\d+)\s*h?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return n === 4 || n === 8 ? n : null;
}

interface Cabecalho {
  linha: number;
  colunas: { dia: Dia; col: number }[];
}

function acharCabecalho(linhas: unknown[][]): Cabecalho | null {
  for (let i = 0; i < linhas.length; i++) {
    const row = linhas[i] ?? [];
    const colunas: { dia: Dia; col: number }[] = [];
    const vistos = new Set<Dia>();
    row.forEach((c, col) => {
      const d = diaDoTexto(c);
      if (d !== null && !vistos.has(d)) {
        vistos.add(d);
        colunas.push({ dia: d, col });
      }
    });
    if (colunas.length >= 3) return { linha: i, colunas };
  }
  return null;
}

/**
 * Lê a planilha semanal (matriz de células). Localiza sozinha a linha dos dias;
 * colunas vazias extras no fim são ignoradas.
 */
export function lerEscalaPlanilha(linhas: unknown[][]): EscalaImportada {
  const res: EscalaImportada = { auditores: [], unidadesCitadas: [], turnos: [], folgas: [], avisos: [] };
  const cab = acharCabecalho(linhas);
  if (!cab) {
    res.avisos.push('Não encontrei a linha com os dias da semana (DOMINGO, SEGUNDA, …).');
    return res;
  }
  const primeiraColDia = Math.min(...cab.colunas.map((c) => c.col));
  // Coluna dos nomes: a primeira antes dos dias (normalmente A).
  const colNome = primeiraColDia > 0 ? 0 : -1;
  if (colNome < 0) res.avisos.push('A planilha não tem coluna de nomes antes dos dias.');

  const unidadesVistas = new Set<string>();
  const folgasVistas = new Set<string>();
  const auditoresVistos = new Map<string, number>();
  const diasComTurno = new Set<string>();
  let atual: string | null = null;

  for (let i = cab.linha + 1; i < linhas.length; i++) {
    const row = linhas[i] ?? [];
    const numLinha = i + 1;
    const celNome = colNome >= 0 ? texto(row[colNome]) : '';
    const normNome = normalizarNome(celNome);

    // Cabeçalho "AUDITORES | Unidade | Módulo…" ou repetição da linha dos dias.
    if (normNome.startsWith('AUDITOR') || cab.colunas.some((c) => normalizarNome(texto(row[c.col])) === 'UNIDADE')) continue;
    if (cab.colunas.filter((c) => diaDoTexto(row[c.col]) !== null).length >= 3) continue;

    if (celNome) {
      const { nome, papel } = lerNomeComPapel(celNome);
      if (!nome) {
        res.avisos.push(`Linha ${numLinha}: nome vazio ("${celNome}") — linha ignorada.`);
        atual = null;
        continue;
      }
      atual = nome;
      const chave = normalizarNome(nome);
      const idx = auditoresVistos.get(chave);
      if (idx === undefined) {
        auditoresVistos.set(chave, res.auditores.length);
        res.auditores.push({ nome, papel });
      } else {
        res.avisos.push(`Linha ${numLinha}: ${nome} aparece mais de uma vez na planilha.`);
        if (papel && !res.auditores[idx].papel) res.auditores[idx].papel = papel;
        atual = res.auditores[idx].nome;
      }
    }

    for (const { dia, col } of cab.colunas) {
      const celulas = [row[col], row[col + 1], row[col + 2], row[col + 3]];
      const vazio = celulas.every((c) => texto(c) === '');
      if (vazio) continue;
      if (!atual) {
        res.avisos.push(`Linha ${numLinha}: há dados sem auditor acima — ignorados.`);
        break;
      }
      if (celulas.some(ehFolga)) {
        const chave = `${dia}|${normalizarNome(atual)}`;
        if (!folgasVistas.has(chave)) {
          folgasVistas.add(chave);
          res.folgas.push({ dia, auditorNome: atual });
        }
        continue;
      }
      const rotulo = texto(celulas[0]);
      if (!rotulo) {
        res.avisos.push(`Linha ${numLinha}: módulo/horário sem unidade em ${nomeDia(dia)} — ignorado.`);
        continue;
      }
      const entrada = minutosCelula(celulas[2]);
      const saida = minutosCelula(celulas[3]);
      if (entrada === null && texto(celulas[2]) !== '') res.avisos.push(`Linha ${numLinha}: entrada "${texto(celulas[2])}" ilegível em ${nomeDia(dia)}.`);
      if (saida === null && texto(celulas[3]) !== '') res.avisos.push(`Linha ${numLinha}: saída "${texto(celulas[3])}" ilegível em ${nomeDia(dia)}.`);
      let horas = horasModulo(celulas[1]);
      if (horas === null) {
        if (entrada !== null && saida !== null) {
          const dur = (saida - entrada + 1440) % 1440;
          horas = dur >= 6 * 60 ? 8 : 4;
        } else {
          // Sem módulo nem horário: segundo turno do dia é 4h; o primeiro, 8h.
          horas = res.turnos.some((t) => t.dia === dia && t.auditorNome === atual) ? 4 : 8;
        }
        res.avisos.push(`Linha ${numLinha}: módulo "${texto(celulas[1])}" inválido em ${nomeDia(dia)} — considerado ${horas}h.`);
      }
      const chaveUni = normalizarNome(rotulo);
      if (!unidadesVistas.has(chaveUni)) {
        unidadesVistas.add(chaveUni);
        res.unidadesCitadas.push(rotulo);
      }
      diasComTurno.add(`${dia}|${normalizarNome(atual)}`);
      res.turnos.push({ dia, auditorNome: atual, unidadeRotulo: rotulo, horas, entrada, saida, linha: numLinha });
    }
  }

  for (const f of res.folgas) {
    if (diasComTurno.has(`${f.dia}|${normalizarNome(f.auditorNome)}`)) {
      res.avisos.push(`${f.auditorNome} tem folga e turno em ${nomeDia(f.dia)}.`);
    }
  }
  return res;
}

function nomeDia(d: Dia): string {
  return ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][d];
}
