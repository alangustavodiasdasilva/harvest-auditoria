import { describe, expect, it } from 'vitest';
import { CARGA_PADRAO, demandasDaCarga, modulosDeHoras, totaisCarga, type CargaSemanal } from './carga';
import { MODULOS_PADRAO } from './config';
import type { Unidade } from './tipos';

const U = (id: string): Unidade => ({ id, nome: id.toUpperCase(), distrito: 'D', apelidos: [] });
const unidades = [U('a'), U('b')];
const soma = (ds: { quantidade: number }[]) => ds.reduce((s, d) => s + d.quantidade, 0);

describe('carga semanal em horas', () => {
  it('128 horas de módulo de 8h = 16 módulos', () => {
    expect(modulosDeHoras(128, MODULOS_PADRAO['8h'])).toEqual({ modulos: 16, sobra: 0 });
    expect(modulosDeHoras(130, MODULOS_PADRAO['8h'])).toEqual({ modulos: 16, sobra: 2 });
    expect(modulosDeHoras(20, MODULOS_PADRAO['4h-manha'])).toEqual({ modulos: 5, sobra: 0 });
  });

  it('por distrito: divide entre dias e unidades de forma equilibrada', () => {
    const c: CargaSemanal = { ...CARGA_PADRAO, distrito: { '8h': 128, '4h-manha': 0, '4h-noite': 28 } };
    const { demandas, avisos } = demandasDaCarga(c, unidades, MODULOS_PADRAO);
    expect(avisos).toEqual([]);
    const oito = demandas.filter(d => d.tipo === '8h');
    expect(soma(oito)).toBe(16);
    const porDia = [0, 1, 2, 3, 4, 5, 6].map(d => soma(oito.filter(x => x.dia === d)));
    expect(Math.max(...porDia) - Math.min(...porDia)).toBeLessThanOrEqual(1);
    const porUnidade = ['a', 'b'].map(u => soma(oito.filter(x => x.unidadeId === u)));
    expect(Math.abs(porUnidade[0] - porUnidade[1])).toBeLessThanOrEqual(1);
    expect(soma(demandas.filter(d => d.tipo === '4h-noite'))).toBe(7);
  });

  it('por unidade e só nos dias marcados', () => {
    const c: CargaSemanal = { ...CARGA_PADRAO, modo: 'unidade', dias: [1, 2, 3, 4, 5], unidades: { a: { '8h': 80, '4h-manha': 8, '4h-noite': 0 } } };
    const { demandas } = demandasDaCarga(c, unidades, MODULOS_PADRAO);
    expect(demandas.every(d => d.unidadeId === 'a' && d.dia >= 1 && d.dia <= 5)).toBe(true);
    expect(soma(demandas.filter(d => d.tipo === '8h'))).toBe(10);
    expect(soma(demandas.filter(d => d.tipo === '4h-manha'))).toBe(2);
    const t = totaisCarga(c, unidades, MODULOS_PADRAO);
    expect(t.modulos['8h']).toBe(10);
    expect(t.horasTotal).toBe(88);
  });

  it('avisa horas que não fecham módulo, dias vazios e distrito sem unidades', () => {
    expect(demandasDaCarga({ ...CARGA_PADRAO, distrito: { '8h': 12, '4h-manha': 0, '4h-noite': 0 } }, unidades, MODULOS_PADRAO).avisos[0]).toMatch(/4h/);
    expect(demandasDaCarga({ ...CARGA_PADRAO, dias: [] }, unidades, MODULOS_PADRAO).avisos[0]).toMatch(/dia/);
    expect(demandasDaCarga(CARGA_PADRAO, [], MODULOS_PADRAO).avisos[0]).toMatch(/unidades/);
  });
});

describe('rodízio entre unidades', () => {
  it('com mais unidades que dias, todas recebem antes de alguém repetir', () => {
    const muitas = Array.from({ length: 15 }, (_, i) => U(`u${String(i).padStart(2, '0')}`));
    const c: CargaSemanal = { ...CARGA_PADRAO, distrito: { '8h': 160, '4h-manha': 0, '4h-noite': 0 } };
    const { demandas } = demandasDaCarga(c, muitas, MODULOS_PADRAO);
    const porUnidade = muitas.map(u => soma(demandas.filter(d => d.unidadeId === u.id)));
    expect(Math.min(...porUnidade)).toBe(1);
    expect(Math.max(...porUnidade)).toBe(2);
    expect(soma(demandas)).toBe(20);
  });
  it('avisa quando há menos módulos que unidades', () => {
    const muitas = Array.from({ length: 5 }, (_, i) => U(`u${i}`));
    const { avisos } = demandasDaCarga({ ...CARGA_PADRAO, distrito: { '8h': 16, '4h-manha': 0, '4h-noite': 0 } }, muitas, MODULOS_PADRAO);
    expect(avisos.join(' ')).toMatch(/3 unidade\(s\) ficam sem/);
  });
});
