import { describe, expect, it } from 'vitest';
import { casa } from './busca';

describe('casa', () => {
  it('ignora acento, caixa e espaços', () => {
    expect(casa('joao', ['JOÃO AÇAÍ'])).toBe(true);
    expect(casa(' jose  da silva ', ['JOSÉ DA SILVA'])).toBe(true);
    expect(casa('JOSÉ', ['jose pereira'])).toBe(true);
    expect(casa('maria', ['JOSÉ'])).toBe(false);
  });
  it('placa e romaneio sem pontuação', () => {
    expect(casa('XYZ9A88', ['XYZ-9A88'])).toBe(true);
    expect(casa('abc-1007', ['ABC1007'])).toBe(true);
    expect(casa('#20000', ['20000'])).toBe(true);
  });
  it('documento só por dígitos, e só quando o termo é numérico', () => {
    expect(casa('22222222222', [], ['222.222.222-22'])).toBe(true);
    expect(casa('222.222', [], ['222.222.222-22'])).toBe(true);
    expect(casa('IAB1234', ['IAB9999'], ['123.456.789-00'])).toBe(false);
  });
  it('termo vazio casa com tudo', () => {
    expect(casa('  ', [])).toBe(true);
  });
});
