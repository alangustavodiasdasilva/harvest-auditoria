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

/**
 * Nome do distrito a partir do nome da camada do My Maps: tira a anotação entre parênteses no fim,
 * como "Nova Prata (20 unidades )" ou "Vacaria (17 unidades - 6268h)" → "Nova Prata", "Vacaria".
 */
export function limparNomeCamada(nome: string): string {
  const limpo = nome.replace(/\s+/g, ' ').trim().replace(/\s*\([^()]*\bunidades?\b[^()]*\)\s*$/i, '').trim();
  return limpo || nome.replace(/\s+/g, ' ').trim();
}

/** Junta o distrito `de` dentro de `para` (unidades, equipe, escala e configurações), sem perder o que `para` já tem. */
export function fundirDistrito(e: EstadoOperacao, de: string, para: string): EstadoOperacao {
  if (de === para) return e;
  const juntar = <T,>(r: Record<string, T>, unir: (alvo: T, origem: T) => T): Record<string, T> => {
    if (!(de in r)) return r;
    const { [de]: origem, ...resto } = r;
    return { ...resto, [para]: para in resto ? unir(resto[para], origem) : origem };
  };
  return {
    ...e,
    unidades: e.unidades.map(u => (u.distrito === de ? { ...u, distrito: para } : u)),
    auditores: e.auditores.map(a => (a.distrito === de ? { ...a, distrito: para } : a)),
    escalas: Object.fromEntries(Object.entries(juntar(e.escalas, (alvo, origem) => ({
      ...alvo, turnos: [...alvo.turnos, ...origem.turnos], folgas: [...alvo.folgas, ...origem.folgas],
    }))).map(([d, esc]) => [d, { ...esc, distrito: d }])),
    demandas: juntar(e.demandas, (alvo, origem) => [...alvo, ...origem]),
    cargas: juntar(e.cargas, alvo => alvo),
    distritosExtras: [...new Set(e.distritosExtras.map(d => (d === de ? para : d)))],
    distritoAtual: e.distritoAtual === de ? para : e.distritoAtual,
  };
}

/**
 * Arruma distritos criados com o nome cru da camada ("Nova Prata (20 unidades )"): passam a usar o nome
 * limpo e são juntados ao distrito de mesmo nome, se ele já existir.
 */
export function normalizarDistritos(e: EstadoOperacao): EstadoOperacao {
  const nomes = new Set<string>(e.distritosExtras);
  for (const u of e.unidades) nomes.add(u.distrito);
  for (const a of e.auditores) nomes.add(a.distrito);
  for (const d of Object.keys(e.escalas)) nomes.add(d);
  let atual = e;
  const limpos = [...nomes].filter(d => d && limparNomeCamada(d) === d);
  for (const d of nomes) {
    if (!d) continue;
    const alvo = canonDistrito(limparNomeCamada(d), limpos);
    if (alvo !== d) { atual = fundirDistrito(atual, d, alvo); if (!limpos.includes(alvo)) limpos.push(alvo); }
  }
  return atual;
}
