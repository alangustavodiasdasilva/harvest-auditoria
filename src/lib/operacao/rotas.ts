/**
 * Planejamento de caronas por distrito e dia.
 *
 * Heurística (inserção gulosa, determinística):
 * 1. Cada motorista com turno no dia ganha um "esqueleto": casa → turno(s) → casa. Os horários dos
 *    turnos são fixos; ele só pode dirigir nas JANELAS livres: antes do 1º turno, na pausa de almoço
 *    do 8h, entre dois turnos (ex.: 12:00 → 17:00) e depois do último turno.
 * 2. Cada carona vira PERNAS: casa → 1ª unidade, unidade A → unidade B (troca de turno) e
 *    última unidade → casa.
 * 3. As pernas são tratadas em ordem cronológica. Para cada uma testamos todo motorista, toda janela
 *    e toda posição de embarque/desembarque; fica a inserção viável que acrescenta menos minutos de
 *    estrada (empate: id do motorista, depois ordem da janela).
 * 4. Viável = todos continuam chegando a tempo, nunca há mais gente que lugares no carro, nenhum
 *    carona fica tempo demais esperando ou dando volta e o motorista não roda muito além do próprio
 *    caminho naquela janela (limites `esperaMaxMin` e `desvioMaxMin`).
 * 5. O que não couber vira pendência com o motivo.
 */
import { distanciaKm, minutosViagem, VIAGEM_PADRAO } from './config';
import type {
  Auditor, ConfigViagem, Dia, Itinerario, Parada, Pendencia, Periodo, PlanoDia, Ponto, TipoParada, Trecho, Turno, Unidade,
} from './tipos';

export interface EntradaPlano {
  distrito: string;
  dia: Dia;
  auditores: Auditor[];
  unidades: Unidade[];
  turnos: Turno[];
  viagem?: ConfigViagem;
  /** Espera máxima do carona: chegar cedo demais na unidade ou esperar a volta. Padrão 300 min (5h). */
  esperaMaxMin?: number;
  /** Quanto a viagem de um carona (e o trajeto do motorista em cada janela) pode passar do caminho direto. Padrão 60 min. */
  desvioMaxMin?: number;
}

export const ESPERA_MAX_PADRAO = 300;
export const DESVIO_MAX_PADRAO = 60;
const LUGARES_PADRAO = 4;
const FIM_DO_DIA = 23 * 60 + 59;
const TREZE_HORAS = 13 * 60;
const SEM_LIMITE = Number.POSITIVE_INFINITY;

// ---------------------------------------------------------------- tipos internos

interface Lugar { ponto: Ponto; rotulo: string; unidadeId?: string }

type TipoPerna = 'ida' | 'troca' | 'volta';

/** Deslocamento de um carona que algum motorista precisa cobrir. */
interface Perna {
  auditorId: string;
  tipo: TipoPerna;
  de: Lugar;
  para: Lugar;
  /** Pronto para embarcar a partir de. */
  pronto: number;
  /** Precisa chegar até. */
  limite: number;
  /** Período usado se virar pendência. */
  periodo: Periodo;
}

/** Parada dentro de uma janela (fixa do motorista ou embarque/desembarque de carona). */
interface No {
  tipo: TipoParada;
  lugar: Lugar;
  /** Não pode começar antes de. */
  pronto: number;
  /** Não pode chegar depois de. */
  limite: number;
  /** Minutos parado. */
  servico: number;
  /** +1 embarque, -1 desembarque, 0 fixa. */
  carga: number;
  perna?: Perna;
}

type TipoJanela = 'antes' | 'almoco' | 'entre' | 'depois';

interface Janela {
  motoristaId: string;
  tipo: TipoJanela;
  periodo: Periodo;
  lugares: number;
  nos: No[];
}

interface Contexto { v: ConfigViagem; esperaMax: number; desvioMax: number }

type Falha = 'tempo' | 'conforto' | 'lotacao';

// ---------------------------------------------------------------- utilidades

const porId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Pendência de cadastro: a pessoa não tem a cidade localizada no mapa. */
export const SEM_CIDADE = 'Pessoa sem cidade localizada no mapa (ajuste na tela Equipe)';

const rotuloCasa = (a: Auditor): string => (a.cidade?.trim() ? `Casa — ${a.cidade.trim()}` : `Casa de ${a.nome}`);

function fixo(tipo: TipoParada, lugar: Lugar, pronto: number, limite: number): No {
  return { tipo, lugar, pronto, limite, servico: 0, carga: 0 };
}

function deslocamento(nos: No[], i: number, v: ConfigViagem): number {
  return minutosViagem(nos[i].lugar.ponto, nos[i + 1].lugar.ponto, v);
}

/** Minutos de estrada da sequência (custo da janela). */
function custo(nos: No[], v: ConfigViagem): number {
  let total = 0;
  for (let i = 0; i + 1 < nos.length; i++) total += deslocamento(nos, i, v);
  return total;
}

/**
 * Horário de chegada em cada parada.
 * Na janela "antes" o motorista sai de casa o mais tarde possível (conta de trás para frente);
 * nas demais ele sai assim que fica livre. Em ambos os casos espera quem ainda não está pronto.
 */
function horarios(j: Janela, nos: No[], v: ConfigViagem): number[] {
  let t = nos[0].pronto;
  if (j.tipo === 'antes') {
    let ultimo = nos[nos.length - 1].limite;
    for (let i = nos.length - 2; i >= 0; i--) {
      ultimo = Math.min(nos[i].limite, ultimo - deslocamento(nos, i, v) - nos[i].servico);
    }
    t = Math.max(t, ultimo);
  }
  const horas = [t];
  for (let i = 1; i < nos.length; i++) {
    t = Math.max(t + nos[i - 1].servico + deslocamento(nos, i - 1, v), nos[i].pronto);
    horas.push(t);
  }
  // Mostra a saída do ponto inicial no último momento que não atrasa a próxima parada.
  if (nos.length > 1) horas[0] = Math.max(horas[0], horas[1] - nos[0].servico - deslocamento(nos, 0, v));
  return horas;
}

/** Verifica horários, conforto do carona e lotação, nessa ordem. */
function verificar(j: Janela, nos: No[], ctx: Contexto): { horas: number[] } | { falha: Falha } {
  const horas = horarios(j, nos, ctx.v);
  if (nos.some((n, i) => horas[i] > n.limite)) return { falha: 'tempo' };

  // O motorista também não deve rodar muito além do próprio caminho (evita duas viagens de madrugada).
  const rodado = custo(nos, ctx.v) + nos.reduce((s, n) => s + n.servico, 0);
  const proprio = minutosViagem(nos[0].lugar.ponto, nos[nos.length - 1].lugar.ponto, ctx.v);
  if (rodado - proprio > ctx.desvioMax) return { falha: 'conforto' };

  for (let e = 0; e < nos.length; e++) {
    const perna = nos[e].perna;
    if (!perna || nos[e].carga !== 1) continue;
    const d = nos.findIndex((n, i) => i > e && n.perna === perna);
    const direto = minutosViagem(perna.de.ponto, perna.para.ponto, ctx.v);
    if (horas[d] - (horas[e] + nos[e].servico) - direto > ctx.desvioMax) return { falha: 'conforto' };
    if (perna.tipo === 'ida' && perna.limite - horas[d] > ctx.esperaMax) return { falha: 'conforto' };
    if (perna.tipo === 'volta' && horas[e] - perna.pronto > ctx.esperaMax) return { falha: 'conforto' };
  }

  let carga = 0;
  for (const n of nos) {
    carga += n.carga;
    if (carga > j.lugares) return { falha: 'lotacao' };
  }
  return { horas };
}

// ---------------------------------------------------------------- montagem

function lugarDaUnidade(id: string, unidades: Map<string, Unidade>): Lugar | string {
  const u = unidades.get(id);
  if (!u) return 'Unidade apagada do cadastro (remova o turno na Escala)';
  if (!u.local) return `Unidade sem localização no mapa: ${u.nome}`;
  return { ponto: u.local, rotulo: u.nome, unidadeId: u.id };
}

const nomeUnidade = (id: string, unidades: Map<string, Unidade>): string => unidades.get(id)?.nome ?? id;

const periodoChegada = (limite: number): Periodo => (limite < TREZE_HORAS ? 'manha' : 'noite');
const periodoVolta = (saida: number): Periodo => (saida < TREZE_HORAS ? 'almoco' : 'noite');

/** Janelas livres de um motorista, em ordem cronológica. */
function janelasDoMotorista(m: Auditor, turnos: Turno[], casa: Lugar, locais: Lugar[], v: ConfigViagem): Janela[] {
  const janelas: Janela[] = [];
  const nova = (tipo: TipoJanela, periodo: Periodo, inicio: No, fim: No) =>
    janelas.push({ motoristaId: m.id, tipo, periodo, lugares: m.lugares ?? LUGARES_PADRAO, nos: [inicio, fim] });

  const primeiro = turnos[0];
  const chegada = primeiro.entrada - v.folgaChegadaMin;
  nova('antes', periodoChegada(chegada), fixo('saida-casa', casa, 0, SEM_LIMITE), fixo('chegada-unidade', locais[0], 0, chegada));

  turnos.forEach((t, k) => {
    if (t.almoco) {
      nova('almoco', 'almoco',
        fixo('saida-unidade', locais[k], t.almoco.inicio, SEM_LIMITE),
        fixo('chegada-unidade', locais[k], 0, t.almoco.fim));
    }
    const prox = turnos[k + 1];
    if (prox) {
      nova('entre', 'almoco',
        fixo('saida-unidade', locais[k], t.saida, SEM_LIMITE),
        fixo('chegada-unidade', locais[k + 1], 0, prox.entrada - v.folgaChegadaMin));
    }
  });

  const ultimo = turnos[turnos.length - 1];
  nova('depois', periodoVolta(ultimo.saida),
    fixo('saida-unidade', locais[locais.length - 1], ultimo.saida, SEM_LIMITE),
    fixo('chegada-casa', casa, 0, FIM_DO_DIA));
  return janelas;
}

/** Pernas de um carona; o que não dá para montar (sem casa/sem mapa) vira pendência. */
function pernasDoCarona(
  c: Auditor, turnos: Turno[], unidades: Map<string, Unidade>, p: EntradaPlano, v: ConfigViagem, pendencias: Pendencia[],
): Perna[] {
  const pernas: Perna[] = [];
  const casa: Lugar | string = c.casa ? { ponto: c.casa, rotulo: rotuloCasa(c) } : SEM_CIDADE;
  const locais = turnos.map(t => lugarDaUnidade(t.unidadeId, unidades));
  const rotulo = (l: Lugar | string, unidadeId?: string) =>
    typeof l !== 'string' ? l.rotulo : unidadeId ? nomeUnidade(unidadeId, unidades) : rotuloCasa(c);

  const adicionar = (tipo: TipoPerna, de: Lugar | string, para: Lugar | string, pronto: number, limite: number,
    periodo: Periodo, deUnidade?: string, paraUnidade?: string) => {
    if (typeof de === 'string' || typeof para === 'string') {
      pendencias.push({
        dia: p.dia, auditorId: c.id, periodo,
        de: rotulo(de, deUnidade), para: rotulo(para, paraUnidade),
        motivo: typeof de === 'string' ? de : (para as string),
      });
      return;
    }
    pernas.push({ auditorId: c.id, tipo, de, para, pronto, limite, periodo });
  };

  const t0 = turnos[0];
  const chegada = t0.entrada - v.folgaChegadaMin;
  adicionar('ida', casa, locais[0], 0, chegada, periodoChegada(chegada), undefined, t0.unidadeId);
  for (let k = 0; k + 1 < turnos.length; k++) {
    const a = turnos[k], b = turnos[k + 1];
    if (a.unidadeId === b.unidadeId) continue; // fica na mesma unidade
    adicionar('troca', locais[k], locais[k + 1], a.saida, b.entrada - v.folgaChegadaMin, 'almoco', a.unidadeId, b.unidadeId);
  }
  const tn = turnos[turnos.length - 1];
  adicionar('volta', locais[locais.length - 1], casa, tn.saida, FIM_DO_DIA, periodoVolta(tn.saida), tn.unidadeId);
  return pernas;
}

/** Hora de referência para tratar as pernas em ordem cronológica. */
const referencia = (p: Perna): number => (p.tipo === 'ida' ? p.limite : p.pronto);
const ORDEM_TIPO: Record<TipoPerna, number> = { ida: 0, troca: 1, volta: 2 };

function motivoPendencia(falhas: Set<Falha>, ctx: Contexto, haMotoristas: boolean): string {
  if (!haMotoristas) return 'Nenhum motorista do distrito trabalha neste dia';
  if (falhas.has('lotacao')) return 'Carros lotados: quem passa a tempo não tem lugar livre';
  if (falhas.has('conforto')) {
    const h = Math.round((ctx.esperaMax / 60) * 10) / 10;
    return `Só daria com espera acima de ${h}h ou desvio acima de ${ctx.desvioMax} min`;
  }
  return 'Nenhum motorista com turno passa perto a tempo';
}

const arred1 = (x: number): number => Math.round(x * 10) / 10;

// ---------------------------------------------------------------- API

export function planejarDia(p: EntradaPlano): PlanoDia {
  const v = p.viagem ?? VIAGEM_PADRAO;
  const ctx: Contexto = { v, esperaMax: p.esperaMaxMin ?? ESPERA_MAX_PADRAO, desvioMax: p.desvioMaxMin ?? DESVIO_MAX_PADRAO };
  const unidades = new Map(p.unidades.map(u => [u.id, u]));
  const auditores = p.auditores.filter(a => a.ativo && a.distrito === p.distrito).sort(porId);
  const doDistrito = new Set(auditores.map(a => a.id));

  // Turnos do dia por auditor, em ordem de entrada.
  const turnosDe = new Map<string, Turno[]>();
  for (const t of p.turnos) {
    if (t.dia !== p.dia || !doDistrito.has(t.auditorId)) continue;
    const lista = turnosDe.get(t.auditorId) ?? [];
    lista.push(t);
    turnosDe.set(t.auditorId, lista);
  }
  for (const lista of turnosDe.values()) {
    lista.sort((a, b) => a.entrada - b.entrada || a.saida - b.saida || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  const pendencias: Pendencia[] = [];
  const janelas: Janela[] = [];
  const pernas: Perna[] = [];

  for (const a of auditores) {
    const turnos = turnosDe.get(a.id);
    if (!turnos?.length) continue;

    if (a.papel === 'carona') {
      pernas.push(...pernasDoCarona(a, turnos, unidades, p, v, pendencias));
      continue;
    }

    // Motorista: sem casa ou unidade fora do mapa não dá para montar a rota dele.
    const locais = turnos.map(t => lugarDaUnidade(t.unidadeId, unidades));
    const semLocal = locais.findIndex(l => typeof l === 'string');
    const chegada = turnos[0].entrada - v.folgaChegadaMin;
    if (!a.casa || semLocal >= 0) {
      pendencias.push({
        dia: p.dia, auditorId: a.id, periodo: periodoChegada(chegada),
        de: rotuloCasa(a), para: nomeUnidade(turnos[Math.max(semLocal, 0)].unidadeId, unidades),
        motivo: !a.casa ? SEM_CIDADE : (locais[semLocal] as string),
      });
      continue;
    }
    const casa: Lugar = { ponto: a.casa, rotulo: rotuloCasa(a) };
    const minhas = janelasDoMotorista(a, turnos, casa, locais as Lugar[], v);
    for (const j of minhas) {
      // O próprio motorista não consegue cumprir o horário (ex.: unidade longe demais).
      if ('falha' in verificar(j, j.nos, ctx)) {
        pendencias.push({
          dia: p.dia, auditorId: a.id, periodo: j.periodo,
          de: j.nos[0].lugar.rotulo, para: j.nos[1].lugar.rotulo,
          motivo: 'Motorista não chega a tempo: deslocamento longo demais para o horário',
        });
      }
    }
    janelas.push(...minhas);
  }

  // Pernas em ordem cronológica (manhã primeiro), empate pelo id do carona.
  pernas.sort((a, b) => referencia(a) - referencia(b) || ORDEM_TIPO[a.tipo] - ORDEM_TIPO[b.tipo]
    || (a.auditorId < b.auditorId ? -1 : a.auditorId > b.auditorId ? 1 : 0));

  for (const perna of pernas) {
    const embarque: No = { tipo: 'embarque', lugar: perna.de, pronto: perna.pronto, limite: SEM_LIMITE, servico: v.paradaMin, carga: 1, perna };
    const desembarque: No = { tipo: 'desembarque', lugar: perna.para, pronto: 0, limite: perna.limite, servico: v.paradaMin, carga: -1, perna };
    let melhor: { janela: Janela; nos: No[]; extra: number } | null = null;
    const falhas = new Set<Falha>();

    // Janelas já estão em ordem de motorista (id) e cronológica: o 1º empate encontrado vence.
    for (const janela of janelas) {
      const base = custo(janela.nos, v);
      const n = janela.nos.length;
      for (let i = 1; i < n; i++) {
        for (let k = i; k < n; k++) {
          const nos = [...janela.nos.slice(0, i), embarque, ...janela.nos.slice(i, k), desembarque, ...janela.nos.slice(k)];
          const r = verificar(janela, nos, ctx);
          if ('falha' in r) { falhas.add(r.falha); continue; }
          const extra = custo(nos, v) - base;
          if (!melhor || extra < melhor.extra) melhor = { janela, nos, extra };
        }
      }
    }

    if (melhor) {
      melhor.janela.nos = melhor.nos;
    } else {
      pendencias.push({
        dia: p.dia, auditorId: perna.auditorId, periodo: perna.periodo,
        de: perna.de.rotulo, para: perna.para.rotulo,
        motivo: motivoPendencia(falhas, ctx, janelas.length > 0),
      });
    }
  }

  // Saída: itinerários por motorista e lista de caronas.
  const itinerarios: Itinerario[] = [];
  const caronas: PlanoDia['caronas'] = [];
  for (const j of janelas) {
    let it = itinerarios.find(i => i.motoristaId === j.motoristaId);
    if (!it) {
      it = { dia: p.dia, motoristaId: j.motoristaId, trechos: [], kmTotal: 0 };
      itinerarios.push(it);
    }
    let kmBruto = 0;
    for (let i = 0; i + 1 < j.nos.length; i++) kmBruto += distanciaKm(j.nos[i].lugar.ponto, j.nos[i + 1].lugar.ponto) * v.fatorEstrada;
    // Janela sem carona e sem sair do lugar (ex.: almoço na própria unidade) não é trecho.
    if (j.nos.length === 2 && kmBruto === 0) continue;

    const horas = horarios(j, j.nos, v);
    const paradas: Parada[] = j.nos.map((n, i) => {
      const parada: Parada = { tipo: n.tipo, local: n.lugar.ponto, lugar: n.lugar.rotulo, hora: horas[i], pessoas: n.perna ? [n.perna.auditorId] : [] };
      if (n.lugar.unidadeId) parada.unidadeId = n.lugar.unidadeId;
      return parada;
    });
    const trecho: Trecho = { periodo: j.periodo, paradas, km: arred1(kmBruto) };
    it.trechos.push(trecho);
    it.kmTotal += kmBruto;

    j.nos.forEach((n, i) => {
      if (n.perna && n.carga === 1) {
        caronas.push({ auditorId: n.perna.auditorId, motoristaId: j.motoristaId, periodo: j.periodo, de: n.perna.de.rotulo, para: n.perna.para.rotulo, hora: horas[i] });
      }
    });
  }
  for (const it of itinerarios) it.kmTotal = arred1(it.kmTotal);
  caronas.sort((a, b) => a.hora - b.hora || (a.auditorId < b.auditorId ? -1 : a.auditorId > b.auditorId ? 1 : 0));

  return { distrito: p.distrito, dia: p.dia, itinerarios, pendencias, caronas };
}

export function planejarSemana(p: Omit<EntradaPlano, 'dia'>): PlanoDia[] {
  const dias: Dia[] = [0, 1, 2, 3, 4, 5, 6];
  return dias.map(dia => planejarDia({ ...p, dia }));
}
