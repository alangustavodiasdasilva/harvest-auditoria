import type { Carga, Entidade } from './tipos';

/** Levantamentos: cruzamentos prontos sobre as cargas, calculados no navegador. */

const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 1000) / 10 : 0);
const placaChave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const semCnpj = (s: string) => s.replace(/ \([\d./-]+\)$/, '');

export interface LinhaFilial {
  entidade: Entidade; nome: string; cargas: number; peso: number;
  testadas: number; pctTestadas: number; negativas: number; pctNegativas: number;
  naoAcompanhadas: number; pctNaoAcompanhadas: number; produtores: number; pesoMedio: number;
}
/** Por filial: quanto foi testado, quanto deu negativa e quanto ficou sem acompanhamento. */
export function porFilial(filiais: Entidade[]): LinhaFilial[] {
  return filiais.map(f => {
    const testadas = f.testadasPositivas + f.testadasNegativas;
    const nao = f.detalhesCargas.filter(c => c.naoAcompanhada).length;
    return {
      entidade: f, nome: semCnpj(f.nome), cargas: f.totalCargas, peso: f.pesoTotalEntregue,
      testadas, pctTestadas: pct(testadas, f.totalCargas), negativas: f.testadasNegativas, pctNegativas: pct(f.testadasNegativas, testadas),
      naoAcompanhadas: nao, pctNaoAcompanhadas: pct(nao, f.totalCargas), produtores: f.ligados.length,
      pesoMedio: f.totalCargas ? f.pesoTotalEntregue / f.totalCargas : 0,
    };
  }).sort((a, b) => b.cargas - a.cargas);
}

export interface Concentracao {
  /** Produtores do maior para o menor volume, com a fatia acumulada. */
  linhas: { entidade: Entidade; nome: string; peso: number; pct: number; pctAcumulado: number; cargas: number }[];
  /** Quantos produtores somam metade do volume. */
  metade: number;
  pctDosDezMaiores: number;
  total: number;
}
/** Concentração: quanto do volume está na mão de poucos produtores. */
export function concentracao(produtores: Entidade[]): Concentracao {
  const total = produtores.reduce((s, p) => s + p.pesoTotalEntregue, 0);
  let acumulado = 0, metade = 0;
  const linhas = [...produtores].sort((a, b) => b.pesoTotalEntregue - a.pesoTotalEntregue).map((p, i) => {
    acumulado += p.pesoTotalEntregue;
    if (!metade && total > 0 && acumulado >= total / 2) metade = i + 1;
    return { entidade: p, nome: p.nome, peso: p.pesoTotalEntregue, pct: pct(p.pesoTotalEntregue, total), pctAcumulado: pct(acumulado, total), cargas: p.totalCargas };
  });
  return { linhas, metade, pctDosDezMaiores: linhas[Math.min(9, linhas.length - 1)]?.pctAcumulado ?? 0, total };
}

export interface LinhaNegativas { entidade: Entidade; nome: string; negativas: number; positivas: number; declaradas: number; pesoNegativas: number; filiais: number }
/** Produtores com mais cargas negativas. */
export function maisNegativas(produtores: Entidade[]): LinhaNegativas[] {
  return produtores.filter(p => p.testadasNegativas > 0).map(p => ({
    entidade: p, nome: p.nome, negativas: p.testadasNegativas, positivas: p.testadasPositivas, declaradas: p.declaradas,
    pesoNegativas: p.pesoNegativas, filiais: p.ligados.length,
  })).sort((a, b) => b.negativas - a.negativas || b.pesoNegativas - a.pesoNegativas);
}

export interface LinhaPlaca {
  placa: string; cargas: Carga[]; produtores: number; filiais: number; peso: number;
  negativas: number; positivas: number;
  /** A mesma placa aparece com Negativa e com Positiva ou Declarada. */
  resultadosOpostos: boolean;
}
/** Por caminhão: quantas cargas, para quantos produtores e filiais, e se teve resultados opostos. */
export function porPlaca(cargas: Carga[]): LinhaPlaca[] {
  const grupos = new Map<string, Carga[]>();
  for (const c of cargas) {
    const k = placaChave(c.placa);
    if (!k) continue;
    const g = grupos.get(k);
    if (g) g.push(c); else grupos.set(k, [c]);
  }
  return [...grupos.entries()].map(([placa, cs]) => {
    const neg = cs.filter(c => c.classe === 'negativa').length;
    const pos = cs.filter(c => c.classe === 'positiva').length;
    const decl = cs.filter(c => c.classe === 'declarada').length;
    return {
      placa, cargas: cs, produtores: new Set(cs.map(c => `${c.produtor}|${c.cnpj}`)).size, filiais: new Set(cs.map(c => c.unidade)).size,
      peso: cs.reduce((s, c) => s + c.peso, 0), negativas: neg, positivas: pos, resultadosOpostos: neg > 0 && pos + decl > 0,
    };
  }).sort((a, b) => b.cargas.length - a.cargas.length || b.peso - a.peso);
}

export interface LinhaVisita { visita: string; cargas: Carga[]; dias: number; filiais: number; naoAcompanhadas: number; pctNaoAcompanhadas: number; negativas: number; testadas: number }
/** Por código de visita / auditor. Vazio quando a planilha não traz esse dado. */
export function porVisita(cargas: Carga[]): LinhaVisita[] {
  const grupos = new Map<string, Carga[]>();
  for (const c of cargas) {
    const k = c.auditor.trim();
    if (!k || k === 'Indisponível') continue;
    const g = grupos.get(k);
    if (g) g.push(c); else grupos.set(k, [c]);
  }
  return [...grupos.entries()].map(([visita, cs]) => {
    const nao = cs.filter(c => c.naoAcompanhada).length;
    return {
      visita, cargas: cs, dias: new Set(cs.map(c => c.data)).size, filiais: new Set(cs.map(c => c.unidade)).size,
      naoAcompanhadas: nao, pctNaoAcompanhadas: pct(nao, cs.length), negativas: cs.filter(c => c.classe === 'negativa').length,
      testadas: cs.filter(c => c.classe === 'positiva' || c.classe === 'negativa').length,
    };
  }).sort((a, b) => b.cargas.length - a.cargas.length);
}

export const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export interface MapaHoras { horas: number[]; celulas: { cargas: Carga[]; negativas: number }[][]; max: number; semHora: number }
/** Dia da semana × hora: quando as cargas chegam (linhas = dias, colunas = horas com movimento). */
export function porDiaEHora(cargas: Carga[]): MapaHoras {
  const bruto: Carga[][][] = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => []));
  let semHora = 0;
  for (const c of cargas) {
    const h = c.horario.includes(':') ? parseInt(c.horario, 10) : NaN;
    if (!c.timestamp || !(h >= 0 && h < 24)) { semHora++; continue; }
    bruto[new Date(c.timestamp).getDay()][h].push(c);
  }
  const usadas = Array.from({ length: 24 }, (_, h) => h).filter(h => bruto.some(d => d[h].length));
  const horas = usadas.length ? Array.from({ length: usadas[usadas.length - 1] - usadas[0] + 1 }, (_, i) => usadas[0] + i) : [];
  const celulas = bruto.map(d => horas.map(h => ({ cargas: d[h], negativas: d[h].filter(c => c.classe === 'negativa').length })));
  return { horas, celulas, max: Math.max(0, ...celulas.flat().map(c => c.cargas.length)), semHora };
}

export interface LinhaSemana { inicio: number; rotulo: string; cargas: Carga[]; testadas: number; pctTestadas: number; negativas: number; pctNegativas: number; peso: number }
/** Semana a semana (de segunda a domingo): volume, quanto foi testado e taxa de negativas. */
export function porSemana(cargas: Carga[]): LinhaSemana[] {
  const grupos = new Map<number, Carga[]>();
  for (const c of cargas) {
    if (!c.timestamp) continue;
    const d = new Date(c.timestamp);
    const seg = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
    const g = grupos.get(seg);
    if (g) g.push(c); else grupos.set(seg, [c]);
  }
  const dm = (t: number) => { const d = new Date(t); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
  return [...grupos.entries()].sort((a, b) => a[0] - b[0]).map(([inicio, cs]) => {
    const neg = cs.filter(c => c.classe === 'negativa').length;
    const test = neg + cs.filter(c => c.classe === 'positiva').length;
    return { inicio, rotulo: `${dm(inicio)} a ${dm(inicio + 6 * 86400000)}`, cargas: cs, testadas: test, pctTestadas: pct(test, cs.length), negativas: neg, pctNegativas: pct(neg, test), peso: cs.reduce((s, c) => s + c.peso, 0) };
  });
}

/** Produtores que entregaram em mais de uma filial. */
export function emVariasFiliais(produtores: Entidade[]): Entidade[] {
  return produtores.filter(p => p.ligados.length > 1).sort((a, b) => b.ligados.length - a.ligados.length || b.totalCargas - a.totalCargas);
}
