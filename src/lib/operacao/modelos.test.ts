import { describe, expect, it } from 'vitest';
import { COLUNAS_EQUIPE, COLUNAS_UNIDADES, lerPlanilhaEquipe, lerPlanilhaUnidades } from './modelos';

describe('planilha modelo da equipe', () => {
  it('lê o modelo, com papel da coluna ou do nome e distrito padrão', () => {
    const { pessoas, avisos } = lerPlanilhaEquipe([
      COLUNAS_EQUIPE,
      ['João da Silva', 'Motorista', 'Nova Prata', 'Nova Prata', 3, 'SIM'],
      ['MARIA (CARONA)', '', '', 'Veranópolis', '', ''],
      ['Pedro', '', 'Vacaria', '', '', 'NÃO'],
      ['', '', '', '', '', ''],
      ['João da Silva', 'CARONA', '', '', '', ''],
    ], 'Guaporé');
    expect(pessoas.map(p => [p.nome, p.papel, p.distrito, p.ativo])).toEqual([
      ['JOÃO DA SILVA', 'motorista', 'Nova Prata', true],
      ['MARIA', 'carona', 'Guaporé', true],
      ['PEDRO', 'carona', 'Vacaria', false],
    ]);
    expect(pessoas[0].lugares).toBe(3);
    expect(pessoas[1].lugares).toBeUndefined();
    expect(avisos.some(a => a.includes('PEDRO'))).toBe(true);
    expect(avisos.some(a => a.includes('repetido'))).toBe(true);
  });

  it('acha o cabeçalho abaixo de um título e recusa planilha sem Nome', () => {
    expect(lerPlanilhaEquipe([['Equipe 2026'], [], ['NOME', 'PAPEL'], ['ANA', 'MOT']], 'X').pessoas[0]).toMatchObject({ nome: 'ANA', papel: 'motorista', lugares: 4 });
    expect(lerPlanilhaEquipe([['A', 'B'], ['1', '2']], 'X').avisos[0]).toMatch(/Nome/);
  });
});

describe('planilha modelo de unidades', () => {
  it('lê unidades com e sem coordenadas, com vírgula decimal', () => {
    const { unidades, avisos } = lerPlanilhaUnidades([
      COLUNAS_UNIDADES,
      ['Copercampos 89-53', '0089-53', 'Nova Prata', 'Nova Prata', '-28,78', '-51,61'],
      ['Bocchi 13-07', '0013-07', '', '', '', ''],
      ['Errada', '', 'X', '', 200, 10],
    ], 'Guaporé');
    expect(unidades[0]).toMatchObject({ nome: 'Copercampos 89-53', cnpj: '0089-53', lat: -28.78, lng: -51.61 });
    expect(unidades[1]).toMatchObject({ distrito: 'Guaporé', lat: undefined });
    expect(unidades[2].lat).toBeUndefined();
    expect(avisos[0]).toMatch(/inválidas/);
  });
});
