import { describe, expect, it } from 'vitest';
import { filtrarCargas, intervaloDatas, porDia } from './filtros';
import { linkAbrir, linkIncorporavel } from './mapas';
import { linhasParaCargas } from './planilha';

const cargas = linhasParaCargas([
  { DATA: '01/12/2025', 'HORÁRIO': '08:00', UNIDADE: 'A', PESO: 100, TESTE: 'Positiva', PRODUTOR: 'X' },
  { DATA: '02/12/2025', 'HORÁRIO': '09:00', UNIDADE: 'B', PESO: 200, TESTE: 'Negativa', PRODUTOR: 'Y' },
  { DATA: '02/12/2025', 'HORÁRIO': '23:30', UNIDADE: 'A', PESO: 50, TESTE: 'Negativa', PRODUTOR: 'X' },
  { DATA: '', UNIDADE: 'A', PESO: 10, PRODUTOR: 'Z' },
]);

describe('filtros', () => {
  it('sem filtro devolve tudo', () => {
    expect(filtrarCargas(cargas, { de: '', ate: '', filial: '' })).toHaveLength(4);
  });
  it('por filial', () => {
    expect(filtrarCargas(cargas, { de: '', ate: '', filial: 'A' })).toHaveLength(3);
  });
  it('por período inclui o dia final inteiro e exclui cargas sem data', () => {
    expect(filtrarCargas(cargas, { de: '2025-12-02', ate: '2025-12-02', filial: '' }).map(c => c.peso)).toEqual([200, 50]);
    expect(filtrarCargas(cargas, { de: '2025-12-01', ate: '', filial: 'A' })).toHaveLength(2);
  });
  it('intervalo de datas', () => {
    expect(intervaloDatas(cargas)).toEqual({ min: '2025-12-01', max: '2025-12-02' });
  });
  it('agrupa por dia e classe', () => {
    const d = porDia(cargas);
    expect(d.map(x => x.data)).toEqual(['01/12/2025', '02/12/2025']);
    expect(d[1].peso.negativa).toBe(250);
    expect(d[1].cargas).toBe(2);
  });
});

describe('mapas', () => {
  const viewer = 'https://www.google.com/maps/d/u/0/viewer?mid=ABC123&ll=-28.2%2C-51.5&z=10';
  it('converte link do My Maps para incorporar', () => {
    const e = new URL(linkIncorporavel(viewer)!);
    expect(e.pathname).toBe('/maps/d/embed');
    expect(e.searchParams.get('mid')).toBe('ABC123');
    expect(e.searchParams.get('ll')).toBe('-28.2,-51.5');
    expect(e.searchParams.get('z')).toBe('10');
  });
  it('aceita link de edição e de incorporação', () => {
    expect(linkIncorporavel('https://www.google.com/maps/d/edit?mid=XYZ')).toContain('mid=XYZ');
    expect(linkIncorporavel('https://www.google.com/maps/embed?pb=!1m18')).toContain('/maps/embed');
  });
  it('recusa links que não são do Google Maps', () => {
    expect(linkIncorporavel('https://exemplo.com/maps/d/viewer?mid=1')).toBeNull();
    expect(linkIncorporavel('https://www.google.com/search?q=mapa')).toBeNull();
    expect(linkIncorporavel('isso não é link')).toBeNull();
  });
  it('link para abrir no Google', () => {
    expect(linkAbrir(viewer)).toContain('/maps/d/viewer?mid=ABC123');
  });
});
