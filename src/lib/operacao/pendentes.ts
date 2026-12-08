import type { EstadoOperacao } from './estado';

/** Situação de cada etapa da operação para um distrito: o que já existe e o que falta. */
export interface SituacaoDistrito {
  unidades: number;
  unidadesSemLocal: string[];
  pessoas: number;
  motoristas: number;
  caronas: number;
  lugares: number;
  pessoasSemCidade: string[];
  turnos: number;
  pessoasEscaladas: number;
  /** Unidades usadas na escala que não têm localização. */
  unidadesEscalaSemLocal: string[];
  /** Pessoas escaladas sem cidade no mapa. */
  escaladosSemCidade: string[];
  /** Pessoas inativas que ainda têm turnos na escala (ficam fora das rotas). */
  escaladosInativos: string[];
}

export function situacaoDistrito(e: EstadoOperacao, distrito: string): SituacaoDistrito {
  const unidades = e.unidades.filter(u => u.distrito === distrito);
  const equipe = e.auditores.filter(a => a.distrito === distrito && a.ativo);
  const turnos = e.escalas[distrito]?.turnos ?? [];
  const idsEscalados = new Set(turnos.map(t => t.auditorId));
  const idsUnidades = new Set(turnos.map(t => t.unidadeId));
  const motoristas = equipe.filter(a => a.papel === 'motorista');
  return {
    unidades: unidades.length,
    unidadesSemLocal: unidades.filter(u => !u.local).map(u => u.nome),
    pessoas: equipe.length,
    motoristas: motoristas.length,
    caronas: equipe.length - motoristas.length,
    lugares: motoristas.reduce((s, a) => s + (a.lugares ?? 4), 0),
    pessoasSemCidade: equipe.filter(a => !a.casa).map(a => a.nome),
    turnos: turnos.length,
    pessoasEscaladas: idsEscalados.size,
    unidadesEscalaSemLocal: e.unidades.filter(u => idsUnidades.has(u.id) && !u.local).map(u => u.nome),
    escaladosSemCidade: e.auditores.filter(a => idsEscalados.has(a.id) && a.ativo && !a.casa).map(a => a.nome),
    escaladosInativos: e.auditores.filter(a => idsEscalados.has(a.id) && !a.ativo).map(a => a.nome),
  };
}

/** Move a chave `de` de um registro para `para`, opcionalmente ajustando o valor. */
function moverChave<T>(r: Record<string, T>, de: string, para: string, ajustar: (v: T) => T = v => v): Record<string, T> {
  if (!(de in r)) return r;
  const { [de]: valor, ...resto } = r;
  return { ...resto, [para]: ajustar(valor) };
}

/** Renomeia um distrito em todos os lugares em que ele aparece. */
export function renomearDistrito(e: EstadoOperacao, de: string, para: string): EstadoOperacao {
  const novo = para.trim();
  if (!novo || novo === de) return e;
  return {
    ...e,
    unidades: e.unidades.map(u => (u.distrito === de ? { ...u, distrito: novo } : u)),
    auditores: e.auditores.map(a => (a.distrito === de ? { ...a, distrito: novo } : a)),
    escalas: moverChave(e.escalas, de, novo, esc => ({ ...esc, distrito: novo })),
    demandas: moverChave(e.demandas, de, novo),
    cargas: moverChave(e.cargas, de, novo),
    distritosExtras: [...new Set(e.distritosExtras.map(d => (d === de ? novo : d)))],
    distritoAtual: e.distritoAtual === de ? novo : e.distritoAtual,
  };
}

/** Apaga um distrito com suas unidades, equipe, escala e configuração. */
export function apagarDistrito(e: EstadoOperacao, distrito: string): EstadoOperacao {
  const sem = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== distrito)) as Record<string, T>;
  return {
    ...e,
    unidades: e.unidades.filter(u => u.distrito !== distrito),
    auditores: e.auditores.filter(a => a.distrito !== distrito),
    escalas: sem(e.escalas), demandas: sem(e.demandas), cargas: sem(e.cargas),
    distritosExtras: e.distritosExtras.filter(d => d !== distrito),
    distritoAtual: e.distritoAtual === distrito ? '' : e.distritoAtual,
  };
}

/** Devolve o nome já existente que só difere por maiúsculas/acentos/espaços, ou o próprio nome limpo. */
export function canonDistrito(nome: string, existentes: string[]): string {
  const limpo = nome.replace(/\s+/g, ' ').trim();
  const chave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return existentes.find(d => chave(d) === chave(limpo)) ?? limpo;
}

/** Quantos turnos (em todas as escalas) usam a pessoa ou a unidade. */
export function contarTurnos(e: EstadoOperacao, filtro: { auditorId?: string; unidadeId?: string }): number {
  return Object.values(e.escalas).reduce((s, esc) => s + esc.turnos.filter(t =>
    (filtro.auditorId === undefined || t.auditorId === filtro.auditorId) && (filtro.unidadeId === undefined || t.unidadeId === filtro.unidadeId)).length, 0);
}

/** Remove a pessoa e todos os turnos e folgas dela. */
export function removerAuditor(e: EstadoOperacao, id: string): EstadoOperacao {
  return {
    ...e,
    auditores: e.auditores.filter(a => a.id !== id),
    escalas: Object.fromEntries(Object.entries(e.escalas).map(([d, esc]) => [d, {
      ...esc, turnos: esc.turnos.filter(t => t.auditorId !== id), folgas: esc.folgas.filter(f => f.auditorId !== id),
    }])),
  };
}

/** Remove a unidade, os turnos nela e a demanda/carga configurada para ela. */
export function removerUnidade(e: EstadoOperacao, id: string): EstadoOperacao {
  return {
    ...e,
    unidades: e.unidades.filter(u => u.id !== id),
    escalas: Object.fromEntries(Object.entries(e.escalas).map(([d, esc]) => [d, { ...esc, turnos: esc.turnos.filter(t => t.unidadeId !== id) }])),
    demandas: Object.fromEntries(Object.entries(e.demandas).map(([d, lista]) => [d, lista.filter(x => x.unidadeId !== id)])),
    cargas: Object.fromEntries(Object.entries(e.cargas).map(([d, c]) => [d, { ...c, unidades: Object.fromEntries(Object.entries(c.unidades).filter(([u]) => u !== id)) }])),
  };
}

/** Muda a pessoa de distrito levando junto os turnos e folgas dela. */
export function moverAuditor(e: EstadoOperacao, id: string, destino: string): EstadoOperacao {
  const a = e.auditores.find(x => x.id === id);
  if (!a || a.distrito === destino) return e;
  const origem = e.escalas[a.distrito];
  const turnos = origem?.turnos.filter(t => t.auditorId === id) ?? [];
  const folgas = origem?.folgas.filter(f => f.auditorId === id) ?? [];
  const escalas = { ...e.escalas };
  if (origem) escalas[a.distrito] = { ...origem, turnos: origem.turnos.filter(t => t.auditorId !== id), folgas: origem.folgas.filter(f => f.auditorId !== id) };
  if (turnos.length || folgas.length) {
    const alvo = escalas[destino] ?? { distrito: destino, semana: '', turnos: [], folgas: [] };
    escalas[destino] = { ...alvo, turnos: [...alvo.turnos, ...turnos], folgas: [...alvo.folgas, ...folgas] };
  }
  return { ...e, auditores: e.auditores.map(x => (x.id === id ? { ...x, distrito: destino } : x)), escalas };
}
