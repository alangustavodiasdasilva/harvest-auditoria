import { describe, expect, it } from 'vitest';
import { concentracao, emVariasFiliais, maisNegativas, porDiaEHora, porFilial, porPlaca, porSemana, porVisita } from './levantamentos';
import { analisarLinhas } from './planilha';
import type { Linha } from './tipos';

const linha = (o: Partial<Record<string, unknown>> = {}): Linha => ({
  'RAZÃO SOCIAL FILIAL PDR': 'FILIAL NORTE', 'CNPJ FILIAL PDR': '11.222.333/0001-81', DATA: '09/11/2026', 'HORÁRIO': '08:30',
  'NÚMERO DOCUMENTO': 1, 'PESO LÍQUIDO (KG)': 30000, 'RESULTADO DO TESTE ACOMPANHADO': 'Declarada', PRODUTOR: 'ANA', 'CNPJ/CPF PRODUTOR': '529.982.247-25',
  'PLACA DO CAMINHÃO': 'ABC1D23', 'NÃO ACOMPANHADA': 'Não', 'CÓDIGO VISITA': 'V1', ...o,
});
const base = () => analisarLinhas([
  linha({ 'NÚMERO DOCUMENTO': 1 }),
  linha({ 'NÚMERO DOCUMENTO': 2, 'RESULTADO DO TESTE ACOMPANHADO': 'Testada Positiva' }),
  linha({ 'NÚMERO DOCUMENTO': 3, 'RESULTADO DO TESTE ACOMPANHADO': 'Testada Negativa', 'NÃO ACOMPANHADA': 'Sim', 'HORÁRIO': '14:10' }),
  linha({ 'NÚMERO DOCUMENTO': 4, PRODUTOR: 'BETO', 'CNPJ/CPF PRODUTOR': '', 'PESO LÍQUIDO (KG)': 10000, 'PLACA DO CAMINHÃO': 'abc-1d23', DATA: '17/11/2026', 'CÓDIGO VISITA': 'V2',
    'RAZÃO SOCIAL FILIAL PDR': 'FILIAL SUL', 'CNPJ FILIAL PDR': '11.444.777/0001-61' }),
  linha({ 'NÚMERO DOCUMENTO': 5, 'RAZÃO SOCIAL FILIAL PDR': 'FILIAL SUL', 'CNPJ FILIAL PDR': '11.444.777/0001-61', DATA: '17/11/2026', 'CÓDIGO VISITA': 'V2', 'PLACA DO CAMINHÃO': 'ZZZ9Z99' }),
], 'x');

describe('levantamentos', () => {
  it('por filial: testadas, negativas e não acompanhadas', () => {
    const f = porFilial(base().filiais);
    const norte = f.find(x => x.nome === 'FILIAL NORTE')!;
    expect(norte).toMatchObject({ cargas: 3, testadas: 2, negativas: 1, naoAcompanhadas: 1, produtores: 1 });
    expect(norte.pctTestadas).toBeCloseTo(66.7, 1);
    expect(norte.pctNegativas).toBe(50);
    expect(f[0].nome).toBe('FILIAL NORTE');
  });

  it('concentração: fatia acumulada e quantos somam metade', () => {
    const c = concentracao(base().produtores);
    expect(c.total).toBe(130000);
    expect(c.linhas[0]).toMatchObject({ nome: 'ANA', peso: 120000 });
    expect(c.linhas[0].pct).toBeCloseTo(92.3, 1);
    expect(c.metade).toBe(1);
    expect(c.linhas[c.linhas.length - 1].pctAcumulado).toBe(100);
  });

  it('mais negativas e produtores em várias filiais', () => {
    const a = base();
    expect(maisNegativas(a.produtores).map(x => [x.nome, x.negativas])).toEqual([['ANA', 1]]);
    expect(emVariasFiliais(a.produtores).map(p => p.nome)).toEqual(['ANA']);
  });

  it('por placa: junta a mesma placa com pontuação diferente e marca resultados opostos', () => {
    const p = porPlaca(base().cargas);
    const abc = p.find(x => x.placa === 'ABC1D23')!;
    expect(abc.cargas).toHaveLength(4);
    expect(abc.produtores).toBe(2);
    expect(abc.filiais).toBe(2);
    expect(abc.resultadosOpostos).toBe(true);
    expect(p.find(x => x.placa === 'ZZZ9Z99')!.resultadosOpostos).toBe(false);
  });

  it('por visita, por semana e por dia e hora', () => {
    const a = base();
    const v = porVisita(a.cargas);
    expect(v.map(x => [x.visita, x.cargas.length])).toEqual([['V1', 3], ['V2', 2]]);
    expect(v[0].pctNaoAcompanhadas).toBeCloseTo(33.3, 1);
    const s = porSemana(a.cargas);
    expect(s.map(x => [x.rotulo, x.cargas.length])).toEqual([['09/11 a 15/11', 3], ['16/11 a 22/11', 2]]);
    expect(s[0].pctNegativas).toBe(50);
    const m = porDiaEHora(a.cargas);
    expect(m.horas[0]).toBe(8);
    expect(m.horas[m.horas.length - 1]).toBe(14);
    expect(m.celulas[1][0].cargas).toHaveLength(2);       // segunda-feira, 8h
    expect(m.celulas[1][m.horas.indexOf(14)].negativas).toBe(1);
    expect(m.max).toBe(2);
  });

  it('sem código de visita devolve lista vazia', () => {
    const a = analisarLinhas([linha({ 'CÓDIGO VISITA': '' })], 'x');
    expect(porVisita(a.cargas)).toEqual([]);
  });
});
