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
    escaladosSemCidade: e.auditores.filter(a => idsEscalados.has(a.id) && !a.casa).map(a => a.nome),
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
