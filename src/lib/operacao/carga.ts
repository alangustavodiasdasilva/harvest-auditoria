import type { ConfigModulo, Demanda, Dia, TipoModulo, Unidade } from './tipos';

/**
 * Carga semanal em HORAS por tipo de módulo (ex.: "módulo de 8h: 128 horas na semana" = 16 módulos).
 * Pode ser informada para o distrito inteiro (dividida entre as unidades) ou por unidade.
 */
export interface CargaSemanal {
  modo: 'distrito' | 'unidade';
  /** Dias em que há turno (0 = domingo … 6 = sábado). */
  dias: Dia[];
  distrito: Record<TipoModulo, number>;
  unidades: Record<string, Record<TipoModulo, number>>;
  /** Limite de horas por pessoa na semana. */
  maxHorasSemana: number;
}

export const TIPOS_MODULO: TipoModulo[] = ['8h', '4h-manha', '4h-noite'];
const zero = (): Record<TipoModulo, number> => ({ '8h': 0, '4h-manha': 0, '4h-noite': 0 });

export const CARGA_PADRAO: CargaSemanal = { modo: 'distrito', dias: [0, 1, 2, 3, 4, 5, 6], distrito: zero(), unidades: {}, maxHorasSemana: 44 };

/** Horas → número de módulos (arredonda para baixo) e sobra em horas. */
export function modulosDeHoras(horas: number, m: ConfigModulo): { modulos: number; sobra: number } {
  const h = Math.max(0, horas || 0);
  const modulos = Math.floor(h / m.horas);
  return { modulos, sobra: h - modulos * m.horas };
}

/** Totais da carga (horas e módulos) por tipo, somando unidades quando o modo é por unidade. */
export function totaisCarga(c: CargaSemanal, unidades: Unidade[], modulos: Record<TipoModulo, ConfigModulo>) {
  const horas = zero();
  for (const t of TIPOS_MODULO) {
    horas[t] = c.modo === 'distrito' ? c.distrito[t] ?? 0 : unidades.reduce((s, u) => s + (c.unidades[u.id]?.[t] ?? 0), 0);
  }
  const mods = zero();
  let horasTotal = 0;
  for (const t of TIPOS_MODULO) {
    mods[t] = c.modo === 'distrito' ? modulosDeHoras(horas[t], modulos[t]).modulos
      : unidades.reduce((s, u) => s + modulosDeHoras(c.unidades[u.id]?.[t] ?? 0, modulos[t]).modulos, 0);
    horasTotal += mods[t] * modulos[t].horas;
  }
  return { horas, modulos: mods, horasTotal };
}

/**
 * Converte a carga semanal em demanda por unidade e dia, espalhando os módulos o mais
 * igualmente possível (rodízio de dias e de unidades). Determinístico.
 */
export function demandasDaCarga(c: CargaSemanal, unidades: Unidade[], modulos: Record<TipoModulo, ConfigModulo>): { demandas: Demanda[]; avisos: string[] } {
  const avisos: string[] = [];
  const dias = [...new Set(c.dias)].sort((a, b) => a - b);
  const lista = [...unidades].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const mapa = new Map<string, Demanda>();
  const somar = (unidadeId: string, dia: Dia, tipo: TipoModulo) => {
    const k = `${unidadeId}|${dia}|${tipo}`;
    const d = mapa.get(k) ?? { unidadeId, dia, tipo, quantidade: 0 };
    d.quantidade++;
    mapa.set(k, d);
  };
  if (!dias.length) return { demandas: [], avisos: ['Nenhum dia de funcionamento marcado.'] };
  if (!lista.length) return { demandas: [], avisos: ['O distrito não tem unidades cadastradas.'] };

  for (const tipo of TIPOS_MODULO) {
    const m = modulos[tipo];
    if (c.modo === 'distrito') {
      const { modulos: n, sobra } = modulosDeHoras(c.distrito[tipo] ?? 0, m);
      if (sobra) avisos.push(`${m.rotulo}: ${sobra}h não fecham um módulo de ${m.horas}h e foram ignoradas.`);
      // rodízio independente de dias e de unidades: o módulo i vai para o dia i e a unidade i (em círculo),
      // então todos os dias e todas as unidades recebem a sua parte antes de alguém repetir
      for (let i = 0; i < n; i++) somar(lista[i % lista.length].id, dias[i % dias.length], tipo);
      if (n > 0 && n < lista.length) avisos.push(`${m.rotulo}: ${n} módulo(s) para ${lista.length} unidades — ${lista.length - n} unidade(s) ficam sem este módulo. Use “Por unidade” para escolher quais.`);
    } else {
      for (const u of lista) {
        const { modulos: n, sobra } = modulosDeHoras(c.unidades[u.id]?.[tipo] ?? 0, m);
        if (sobra) avisos.push(`${u.nome} · ${m.rotulo}: ${sobra}h não fecham um módulo e foram ignoradas.`);
        for (let i = 0; i < n; i++) somar(u.id, dias[i % dias.length], tipo);
      }
    }
  }
  return { demandas: [...mapa.values()], avisos };
}
