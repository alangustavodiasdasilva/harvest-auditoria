import type { Carga, ClasseTeste } from './tipos';

export interface Filtros {
  /** "aaaa-mm-dd" ou vazio */
  de: string;
  ate: string;
  /** rótulo da unidade (Carga.unidade) ou vazio para todas */
  filial: string;
}

export const FILTROS_VAZIOS: Filtros = { de: '', ate: '', filial: '' };

const diaLocal = (iso: string, fim = false) => {
  const [a, m, d] = iso.split('-').map(Number);
  return fim ? new Date(a, m - 1, d, 23, 59, 59, 999).getTime() : new Date(a, m - 1, d).getTime();
};

export const temFiltro = (f: Filtros) => Boolean(f.de || f.ate || f.filial);

export function filtrarCargas(cargas: Carga[], f: Filtros): Carga[] {
  if (!temFiltro(f)) return cargas;
  // se o período vier invertido (De depois de Até), considera o intervalo entre as duas datas
  const [ini, fim] = f.de && f.ate && f.de > f.ate ? [f.ate, f.de] : [f.de, f.ate];
  const de = ini ? diaLocal(ini) : -Infinity;
  const ate = fim ? diaLocal(fim, true) : Infinity;
  const porData = Boolean(f.de || f.ate);
  return cargas.filter(c =>
    (!f.filial || c.unidade === f.filial) &&
    (!porData || (c.timestamp > 0 && c.timestamp >= de && c.timestamp <= ate)),
  );
}

/** Menor e maior data (aaaa-mm-dd) entre as cargas com data válida. */
export function intervaloDatas(cargas: Carga[]): { min: string; max: string } {
  let min = Infinity, max = -Infinity;
  for (const c of cargas) if (c.timestamp > 0) { min = Math.min(min, c.timestamp); max = Math.max(max, c.timestamp); }
  const iso = (t: number) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  return Number.isFinite(min) ? { min: iso(min), max: iso(max) } : { min: '', max: '' };
}

export interface Dia {
  data: string;
  timestamp: number;
  cargas: number;
  peso: Record<ClasseTeste, number>;
  total: number;
}

/** Peso entregue por dia, separado por resultado de teste, em ordem cronológica. */
export function porDia(cargas: Carga[]): Dia[] {
  const mapa = new Map<string, Dia>();
  for (const c of cargas) {
    if (c.timestamp <= 0) continue;
    let d = mapa.get(c.data);
    if (!d) {
      const t = new Date(c.timestamp);
      d = { data: c.data, timestamp: new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime(), cargas: 0, total: 0,
        peso: { positiva: 0, negativa: 0, declarada: 0, participante: 0, outro: 0 } };
      mapa.set(c.data, d);
    }
    d.cargas++;
    d.peso[c.classe] += c.peso;
    d.total += c.peso;
  }
  return [...mapa.values()].sort((a, b) => a.timestamp - b.timestamp);
}
