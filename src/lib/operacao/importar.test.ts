import { describe, expect, it } from 'vitest';
import { lerEscalaPlanilha, lerNomeComPapel } from './importar';

/** Hora em fração de dia do Excel. */
const f = (h: number, m = 0) => (h * 60 + m) / 1440;
const vazio = ['', '', '', ''];

describe('lerNomeComPapel', () => {
  it('remove numeração e espaços, mantém maiúsculas', () => {
    expect(lerNomeComPapel(' 1   FULANO ')).toEqual({ nome: 'FULANO', papel: null });
    expect(lerNomeComPapel('12 BELTRANA  DE   TAL')).toEqual({ nome: 'BELTRANA DE TAL', papel: null });
    expect(lerNomeComPapel('CICRANO')).toEqual({ nome: 'CICRANO', papel: null });
  });

  it('reconhece papel entre parênteses (qualquer caixa, abreviado)', () => {
    expect(lerNomeComPapel('3 JOÃO TESTE (MOTORISTA)')).toEqual({ nome: 'JOÃO TESTE', papel: 'motorista' });
    expect(lerNomeComPapel('MARIA TESTE (carona)')).toEqual({ nome: 'MARIA TESTE', papel: 'carona' });
    expect(lerNomeComPapel('PEDRO (Mot)')).toEqual({ nome: 'PEDRO', papel: 'motorista' });
    expect(lerNomeComPapel('ANA (CAR) ')).toEqual({ nome: 'ANA', papel: 'carona' });
    expect(lerNomeComPapel('LUIZ [MOTORISTA]')).toEqual({ nome: 'LUIZ', papel: 'motorista' });
  });

  it('mantém parênteses que não são papel', () => {
    expect(lerNomeComPapel('JOSÉ (NOVO)').nome).toBe('JOSÉ (NOVO)');
  });
});

describe('lerEscalaPlanilha', () => {
  const dias = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'];
  const linha1 = ['', ...dias.flatMap((d) => [d, '', '', '']), '', '', ''];
  const linha2 = ['AUDITORES ', ...dias.flatMap(() => ['Unidade', 'Módulo', 'Entrada', 'Saída']), '', '', ''];
  // Dom..Sáb, cada dia com 4 células.
  const pessoa = (nome: string, ...ds: unknown[][]) => [nome, ...ds.flat(), '', ''];

  const linhas: unknown[][] = [
    ['Semana 99', ''],
    linha1,
    linha2,
    pessoa(' 1   FULANO (MOTORISTA) ',
      ['X', 'X', 'X', 'X'],
      ['ALFA 89-53', 8, f(7), f(17)],
      ['  BETA/0013-07 ', 4, f(8), f(12)],
      vazio,
      ['ALFA 89-53', 8, '', ''],
      ['GAMA', 4, f(17), '20;00'],
      vazio),
    pessoa('',
      ['X', 'X', 'X', 'X'],
      vazio,
      ['ALFA 89-53', 4, f(17), f(21)],
      vazio,
      vazio,
      ['DELTA', 4, f(8), f(12)],
      vazio),
    pessoa('BELTRANA (carona)',
      ['GAMA', 4, '', ''],
      ['X', '', '', ''],
      vazio, vazio, vazio, vazio, vazio),
    pessoa('',
      ['BETA/0013-07', 4, '', ''],
      vazio, vazio, vazio, vazio, vazio, vazio),
    ['', '', '', ''],
  ];

  const r = lerEscalaPlanilha(linhas);

  it('lê auditores com papel', () => {
    expect(r.auditores).toEqual([
      { nome: 'FULANO', papel: 'motorista' },
      { nome: 'BELTRANA', papel: 'carona' },
    ]);
  });

  it('lê folgas (X), sem repetir', () => {
    expect(r.folgas).toEqual([
      { dia: 0, auditorNome: 'FULANO' },
      { dia: 1, auditorNome: 'BELTRANA' },
    ]);
  });

  it('lê turnos com frações do Excel, "20;00" e horários vazios', () => {
    const fulano = r.turnos.filter((t) => t.auditorNome === 'FULANO');
    expect(fulano).toHaveLength(6);
    expect(fulano[0]).toEqual({ dia: 1, auditorNome: 'FULANO', unidadeRotulo: 'ALFA 89-53', horas: 8, entrada: 420, saida: 1020, linha: 4 });
    expect(fulano.find((t) => t.dia === 2)?.unidadeRotulo).toBe('BETA/0013-07');
    expect(fulano.find((t) => t.dia === 4)).toMatchObject({ entrada: null, saida: null, horas: 8 });
    expect(fulano.find((t) => t.dia === 5)).toMatchObject({ unidadeRotulo: 'GAMA', entrada: 1020, saida: 1200 });
    const seg2 = fulano.filter((t) => t.dia === 2);
    expect(seg2.map((t) => t.linha)).toEqual([4, 5]);
    expect(seg2[1]).toMatchObject({ horas: 4, entrada: 1020, saida: 1260 });
  });

  it('linha de continuação pertence ao auditor de cima', () => {
    const beltrana = r.turnos.filter((t) => t.auditorNome === 'BELTRANA');
    expect(beltrana.map((t) => [t.dia, t.unidadeRotulo, t.entrada])).toEqual([
      [0, 'GAMA', null],
      [0, 'BETA/0013-07', null],
    ]);
  });

  it('lista unidades citadas sem repetição e aparadas', () => {
    expect(r.unidadesCitadas).toEqual(['ALFA 89-53', 'BETA/0013-07', 'GAMA', 'DELTA']);
  });

  it('encontra o cabeçalho em outra posição e sem coluna extra', () => {
    const r2 = lerEscalaPlanilha([[], [], linha1.slice(0, 29), pessoa('2 CICRANO', vazio, ['ALFA', '8', '07:00', '17:00']).slice(0, 9)]);
    expect(r2.turnos).toEqual([{ dia: 1, auditorNome: 'CICRANO', unidadeRotulo: 'ALFA', horas: 8, entrada: 420, saida: 1020, linha: 4 }]);
  });

  it('módulo vazio sem horário: 8h no primeiro turno do dia, 4h no segundo', () => {
    const r4 = lerEscalaPlanilha([linha1, pessoa('ZÉ', ['ALFA', '', '', '']), pessoa('', ['BETA', '', '', ''])]);
    expect(r4.turnos.map((t) => t.horas)).toEqual([8, 4]);
  });

  it('avisa quando não há cabeçalho ou dados inválidos', () => {
    expect(lerEscalaPlanilha([['a', 'b']]).avisos[0]).toMatch(/dias da semana/);
    const r3 = lerEscalaPlanilha([linha1, pessoa('X1', ['ALFA', 6, 'abc', ''])]);
    expect(r3.avisos.some((a) => /entrada "abc"/.test(a))).toBe(true);
    expect(r3.avisos.some((a) => /módulo "6"/.test(a))).toBe(true);
  });
});
