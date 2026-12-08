import { describe, expect, it } from 'vitest';
import * as xlsx from 'xlsx';
import { analisarLinhas, classificarTeste, compararAcumulado, getVal, lerLinhas, paraNumero } from './planilha';
import type { Linha } from './tipos';

const linha = (o: Partial<Record<string, unknown>>): Linha => ({
  'RAZÃO SOCIAL FILIAL PDR': 'FILIAL NORTE',
  'CNPJ FILIAL PDR': '12.345.678/0001-90',
  DATA: '10/12/2025',
  'HORÁRIO': '08:30',
  'NÚMERO DOCUMENTO': 1001,
  'PESO LÍQUIDO (KG)': 30000,
  'RESULTADO DO TESTE ACOMPANHADO': 'Positiva',
  PRODUTOR: 'JOÃO DA SILVA',
  'CNPJ/CPF PRODUTOR': '123.456.789-00',
  'PLACA DO CAMINHÃO': 'ABC1234',
  'NÃO ACOMPANHADA': 'NÃO',
  ...o,
});

describe('utilitários', () => {
  it('getVal ignora acentos e maiúsculas e respeita a prioridade', () => {
    expect(getVal({ 'Placa do Caminhao': 'X' }, ['PLACA DO CAMINHÃO'])).toBe('X');
    expect(getVal({ PLACA: 'B', 'PLACA DO CAMINHÃO': 'A' }, ['PLACA DO CAMINHÃO', 'PLACA'])).toBe('A');
    expect(getVal({}, ['X'])).toBeNull();
  });

  it('paraNumero entende formato brasileiro', () => {
    expect(paraNumero('12.345,67')).toBeCloseTo(12345.67);
    expect(paraNumero(' 1 200 ')).toBe(1200);
    expect(paraNumero(500)).toBe(500);
    expect(paraNumero(undefined)).toBe(0);
  });

  it('classificarTeste', () => {
    expect(classificarTeste('Positiva')).toBe('positiva');
    expect(classificarTeste('NEGATIVA')).toBe('negativa');
    expect(classificarTeste('Declarada')).toBe('declarada');
    expect(classificarTeste('Participante')).toBe('participante');
    expect(classificarTeste('')).toBe('outro');
  });
});

describe('analisarLinhas', () => {
  it('agrega por produtor e filial', () => {
    const a = analisarLinhas([
      linha({}),
      linha({ 'NÚMERO DOCUMENTO': 1002, 'RESULTADO DO TESTE ACOMPANHADO': 'Negativa', 'PESO LÍQUIDO (KG)': '20.000' }),
      linha({ 'NÚMERO DOCUMENTO': 1003, PRODUTOR: 'MARIA', 'RESULTADO DO TESTE ACOMPANHADO': 'Declarada' }),
    ], 'x.xlsx');
    expect(a.cargas).toHaveLength(3);
    expect(a.filiais).toHaveLength(1);
    expect(a.filiais[0].tipo).toBe('filial');
    expect(a.filiais[0].pesoTotalEntregue).toBe(80000);
    const joao = a.produtores.find(p => p.nome === 'JOÃO DA SILVA')!;
    expect(joao.testadasPositivas).toBe(1);
    expect(joao.testadasNegativas).toBe(1);
    expect(joao.pesoNegativas).toBe(20000);
    expect(joao.cnpj).toBe('123.456.789-00');
  });

  it('aceita hora e data vindas do Excel como número', () => {
    const a = analisarLinhas([linha({ DATA: 46000, 'HORÁRIO': 0.5 })], 'x');
    expect(a.cargas[0].horario).toBe('12:00');
    expect(a.cargas[0].data).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(a.filiais[0].horarioPico).toBe('12:00 – 13:00');
  });

  it('produtor vazio vira NÃO INFORMADO e não gera alerta', () => {
    const a = analisarLinhas([
      linha({ PRODUTOR: '' }),
      linha({ PRODUTOR: ' ', 'RESULTADO DO TESTE ACOMPANHADO': 'Negativa' }),
    ], 'x');
    expect(a.produtores.map(p => p.nome)).toEqual(['NÃO INFORMADO']);
    expect(a.alertas).toHaveLength(0);
  });

  it('alerta testagem contraditória (negativa + positiva/declarada)', () => {
    const a = analisarLinhas([
      linha({}),
      linha({ 'NÚMERO DOCUMENTO': 2, 'RESULTADO DO TESTE ACOMPANHADO': 'Negativa' }),
      linha({ 'NÚMERO DOCUMENTO': 3, PRODUTOR: 'SÓ POSITIVA' }),
      linha({ 'NÚMERO DOCUMENTO': 4, PRODUTOR: 'SÓ NEGATIVA', 'RESULTADO DO TESTE ACOMPANHADO': 'Negativa' }),
    ], 'x');
    expect(a.alertas.map(x => x.produtor)).toEqual(['JOÃO DA SILVA']);
    expect(a.alertas[0].cargasEnvolvidas).toHaveLength(2);
  });
});

describe('compararAcumulado', () => {
  const base = analisarLinhas([
    linha({}),
    linha({ 'NÚMERO DOCUMENTO': 1002, 'PLACA DO CAMINHÃO': 'DEF5678', 'RESULTADO DO TESTE ACOMPANHADO': 'Declarada' }),
    linha({ 'NÚMERO DOCUMENTO': 1003, 'PLACA DO CAMINHÃO': 'GHI9012', 'RESULTADO DO TESTE ACOMPANHADO': '' }),
  ], 'x').cargas;

  const acum = (o: Record<string, unknown>): Linha => ({
    ROMANEIO: 1001, PRODUTOR: 'JOÃO DA SILVA', PLACA: 'ABC1234', 'PESO LÍQUIDO (KG)': 30000, 'RESULTADO DO TESTE': 'Positiva', ...o,
  });

  const status = (o: Record<string, unknown>) => compararAcumulado([acum(o)], base)[0]?.status;

  it('conforme quando tudo bate (acentos e caixa ignorados no produtor)', () => {
    expect(status({})).toBe('OK');
    expect(status({ PRODUTOR: 'joao da silva' })).toBe('OK');
  });

  it('declarada e positiva são compatíveis', () => {
    expect(status({ ROMANEIO: 1002, PLACA: 'DEF5678', 'RESULTADO DO TESTE': 'Positiva' })).toBe('OK');
  });

  it('teste diferente envolvendo negativa é divergente', () => {
    expect(status({ 'RESULTADO DO TESTE': 'Negativa' })).toBe('DIVERGENTE');
  });

  it('peso fora da tolerância de 1 kg ou outro produtor é possível rateio', () => {
    expect(status({ 'PESO LÍQUIDO (KG)': 30001 })).toBe('OK');
    expect(status({ 'PESO LÍQUIDO (KG)': 30500 })).toBe('POSSÍVEL RATEIO');
    expect(status({ PRODUTOR: 'OUTRO' })).toBe('POSSÍVEL RATEIO');
  });

  it('carga sem teste equivale a célula vazia no acumulado', () => {
    expect(status({ ROMANEIO: 1003, PLACA: 'GHI9012', 'RESULTADO DO TESTE': '' })).toBe('OK');
  });

  it('romaneio ausente na auditoria ou com placa diferente', () => {
    const r = compararAcumulado([acum({ ROMANEIO: 9999 })], base)[0];
    expect(r.status).toBe('NÃO ENCONTRADO NA AUDITORIA');
    expect(r.acumulado.peso).toBe(30000);
    expect(status({ PLACA: 'ZZZ0000' })).toBe('NÃO ENCONTRADO NA AUDITORIA');
  });

  it('ignora linhas sem romaneio numérico', () => {
    expect(compararAcumulado([acum({ ROMANEIO: 'abc' })], base)).toHaveLength(0);
  });
});

describe('lerLinhas', () => {
  it('detecta o cabeçalho abaixo de linhas de título', async () => {
    const ws = xlsx.utils.aoa_to_sheet([['Relatório'], [], ['PRODUTOR', 'ROMANEIO'], ['JOÃO', 1], ['MARIA', 2]]);
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, ws, 'A');
    const buf = xlsx.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const linhas = await lerLinhas(new File([buf], 'a.xlsx'));
    expect(linhas).toEqual([{ PRODUTOR: 'JOÃO', ROMANEIO: 1 }, { PRODUTOR: 'MARIA', ROMANEIO: 2 }]);
  });

  it('recusa planilha vazia', async () => {
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet([['X']]), 'A');
    const buf = xlsx.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    await expect(lerLinhas(new File([buf], 'a.xlsx'))).rejects.toThrow(/vazia/);
  });
});

describe('validação da planilha de cargas', () => {
  it('aceita a planilha certa e recusa outras', async () => {
    const { validarPlanilhaCargas } = await import('./planilha');
    expect(validarPlanilhaCargas([linha({})])).toBeNull();
    expect(validarPlanilhaCargas([{ Nome: 'ANA', Papel: 'MOTORISTA', Distrito: 'X' }])).toMatch(/não parece/);
    expect(validarPlanilhaCargas([{ ROMANEIO: 1, PRODUTOR: 'X', PESO: 100 }])).toBeNull();
    expect(validarPlanilhaCargas([{ ROMANEIO: 1, PRODUTOR: 'X', PLACA: 'A' }])).toMatch(/Peso líquido, Resultado do teste/);
    expect(validarPlanilhaCargas([])).toMatch(/linhas/);
  });
});

describe('falhas de leitura corrigidas', () => {
  it('coluna prioritária vazia não esconde a preenchida', () => {
    const a = analisarLinhas([linha({ 'PESO LÍQUIDO C/ DESCONTO (KG)': '', 'PESO LÍQUIDO (KG)': 30000 })], 'x');
    expect(a.cargas[0].peso).toBe(30000);
  });

  it('paraNumero aceita ponto decimal sem vírgula', () => {
    expect(paraNumero('30480.5')).toBeCloseTo(30480.5);
    expect(paraNumero('12.345')).toBe(12345);
  });

  it('coluna ACOMPANHADA tem o sentido contrário de NÃO ACOMPANHADA', () => {
    const l = (v: string) => { const x = linha({ ACOMPANHADA: v }); delete x['NÃO ACOMPANHADA']; return x; };
    const a = analisarLinhas([l('Sim'), l('Não')], 'x');
    expect(a.cargas.map(c => c.naoAcompanhada)).toEqual([false, true]);
    expect(analisarLinhas([linha({ 'NÃO ACOMPANHADA': 'X' })], 'x').cargas[0].naoAcompanhada).toBe(true);
  });

  it('mesma filial escrita de formas diferentes é uma só', () => {
    const a = analisarLinhas([
      linha({}), linha({ 'CNPJ FILIAL PDR': 12345678000190 }), linha({ 'RAZÃO SOCIAL FILIAL PDR': 'Filial Norte ' }),
    ], 'x');
    expect(a.filiais).toHaveLength(1);
    expect(new Set(a.cargas.map(c => c.unidade)).size).toBe(1);
  });

  it('mesmo produtor com grafias diferentes é um só; homônimos com CPF diferente não se misturam', () => {
    const a = analisarLinhas([
      linha({}), linha({ PRODUTOR: 'Joao da  Silva', 'RESULTADO DO TESTE ACOMPANHADO': 'Negativa' }),
    ], 'x');
    expect(a.produtores).toHaveLength(1);
    expect(a.alertas).toHaveLength(1);
    const b = analisarLinhas([
      linha({}), linha({ 'CNPJ/CPF PRODUTOR': '529.982.247-25', 'RESULTADO DO TESTE ACOMPANHADO': 'Negativa' }),
    ], 'x');
    expect(b.produtores).toHaveLength(2);
    expect(b.alertas).toHaveLength(0);
  });

  it('coluna "CNPJ" solta: da filial quando há coluna do produtor, e o contrário', () => {
    const semFilial = (o: Record<string, unknown>) => { const x = linha(o); delete x['CNPJ FILIAL PDR']; return x; };
    const a = analisarLinhas([semFilial({ CNPJ: '11.222.333/0001-81' })], 'x');
    expect(a.cargas[0].filialCnpj).toBe('11.222.333/0001-81');
    expect(a.cargas[0].cnpj).toBe('123.456.789-00');
    const semProd = (o: Record<string, unknown>) => { const x = linha(o); delete x['CNPJ/CPF PRODUTOR']; return x; };
    const b = analisarLinhas([semProd({ CNPJ: '529.982.247-25' })], 'x');
    expect(b.cargas[0].cnpj).toBe('529.982.247-25');
    expect(b.cargas[0].filialCnpj).toBe('12.345.678/0001-90');
  });

  it('linha de total no fim não vira carga', () => {
    const a = analisarLinhas([linha({}), { PRODUTOR: 'TOTAL', 'PESO LÍQUIDO (KG)': 30000 }], 'x');
    expect(a.cargas).toHaveLength(1);
  });

  it('datas em outros formatos e hora "14h30"', () => {
    const a = analisarLinhas([linha({ DATA: '2025-12-10', 'HORÁRIO': '14h30' }), linha({ DATA: '10/12/25' })], 'x');
    expect(new Date(a.cargas[0].timestamp).getFullYear()).toBe(2025);
    expect(a.cargas[0].horario).toBe('14:30');
    expect(new Date(a.cargas[1].timestamp).getFullYear()).toBe(2025);
  });

  it('título acima do cabeçalho não é confundido com ele', async () => {
    const ws = xlsx.utils.aoa_to_sheet([
      ['Relatório de cargas - Unidade Sorriso'],
      ['PRODUTOR', 'ROMANEIO', 'PESO', 'TESTE'],
      ['JOÃO', 10, 100, 'Positiva'],
    ]);
    const wb = xlsx.utils.book_new(); xlsx.utils.book_append_sheet(wb, ws, 'a');
    const file = new File([xlsx.write(wb, { type: 'array', bookType: 'xlsx' })], 'a.xlsx');
    const linhas = await lerLinhas(file);
    expect(linhas).toHaveLength(1);
    expect(linhas[0].PRODUTOR).toBe('JOÃO');
  });

  it('comparativo: placa com hífen ou espaço casa; prefere a placa idêntica', () => {
    const a = analisarLinhas([
      linha({ 'PLACA DO CAMINHÃO': '', PRODUTOR: 'MARIA', 'CNPJ/CPF PRODUTOR': '', 'RESULTADO DO TESTE ACOMPANHADO': 'Negativa', 'PESO LÍQUIDO (KG)': 10000 }),
      linha({ 'PLACA DO CAMINHÃO': 'ABC-1234' }),
    ], 'x');
    const r = compararAcumulado([{ ROMANEIO: 1001, PLACA: 'abc 1234', PRODUTOR: 'JOÃO DA SILVA', PESO: 30000, TESTE: 'Testada Positiva' }], a.cargas);
    expect(r[0].status).toBe('OK');
  });

  it('comparativo: "Sem Teste" dos dois lados não é divergência', () => {
    const a = analisarLinhas([linha({ 'RESULTADO DO TESTE ACOMPANHADO': '' })], 'x');
    const r = compararAcumulado([{ ROMANEIO: 1001, PLACA: 'ABC1234', PRODUTOR: 'JOÃO DA SILVA', PESO: 30000, TESTE: 'Sem teste' }], a.cargas);
    expect(r[0].status).toBe('OK');
  });
});
