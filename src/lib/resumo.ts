import type { Carga } from './tipos';

export interface Dia { ts: number; rotulo: string; cargas: number; peso: number; positivas: number; negativas: number }

/** Cargas e peso por dia, em ordem cronológica. Cargas sem data legível ficam de fora. */
export function porDia(cargas: Carga[]): Dia[] {
  const dias = new Map<number, Dia>();
  for (const c of cargas) {
    if (!c.timestamp) continue;
    const d = new Date(c.timestamp);
    const ts = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    let dia = dias.get(ts);
    if (!dia) {
      dia = { ts, rotulo: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, cargas: 0, peso: 0, positivas: 0, negativas: 0 };
      dias.set(ts, dia);
    }
    dia.cargas++;
    dia.peso += c.peso;
    if (c.classe === 'positiva') dia.positivas++;
    if (c.classe === 'negativa') dia.negativas++;
  }
  const lista = [...dias.values()].sort((a, b) => a.ts - b.ts);
  // planilha que atravessa a virada do ano: o rótulo ganha o ano, para não haver dois "31/12"
  if (lista.length && new Date(lista[0].ts).getFullYear() !== new Date(lista[lista.length - 1].ts).getFullYear()) {
    for (const d of lista) d.rotulo += `/${String(new Date(d.ts).getFullYear()).slice(2)}`;
  }
  return lista;
}

/** Peso em toneladas com uma casa quando pequeno: 9.616 t, 12,5 t. */
export function emToneladas(kg: number): string {
  const t = kg / 1000;
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: t >= 100 ? 0 : 1 }).format(t);
}
