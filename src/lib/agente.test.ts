import { describe, expect, it } from 'vitest';
import { cnpjValido, cpfValido, placaValida, situacaoDocumento, verificarCargas } from './agente';
import { analisarLinhas } from './planilha';
import type { Linha } from './tipos';

const AGORA = new Date(2026, 0, 15).getTime();

const linha = (o: Partial<Record<string, unknown>> = {}): Linha => ({
  'RAZÃO SOCIAL FILIAL PDR': 'FILIAL NORTE',
  'CNPJ FILIAL PDR': '11.222.333/0001-81',
  DATA: '10/12/2025',
  'HORÁRIO': '08:30',
  'NÚMERO DOCUMENTO': 1001,
  'PESO LÍQUIDO (KG)': 30000,
  'RESULTADO DO TESTE ACOMPANHADO': 'Positiva',
  PRODUTOR: 'JOÃO DA SILVA',
  'CNPJ/CPF PRODUTOR': '529.982.247-25',
  'PLACA DO CAMINHÃO': 'ABC1234',
  'NÃO ACOMPANHADA': 'NÃO',
  'CÓDIGO VISITA': 'V-1',
  ...o,
});

const rodar = (linhas: Linha[]) => {
  const a = analisarLinhas(linhas, 't.xlsx');
  return verificarCargas(a.cargas, a.alertas, AGORA);
};
const ids = (linhas: Linha[]) => rodar(linhas).achados.map(a => a.id);

/** Base limpa: 12 cargas diferentes, sem nenhum problema. */
const base = () => Array.from({ length: 12 }, (_, i) => linha({
  'NÚMERO DOCUMENTO': 2000 + i, 'PLACA DO CAMINHÃO': `ABC1D${String(10 + i)}`, 'HORÁRIO': `${String(7 + i).padStart(2, '0')}:15`,
}));

describe('documentos e placas', () => {
  it('valida CPF e CNPJ pelos dígitos verificadores', () => {
    expect(cpfValido('52998224725')).toBe(true);
    expect(cpfValido('52998224724')).toBe(false);
    expect(cpfValido('11111111111')).toBe(false);
    expect(cnpjValido('11222333000181')).toBe(true);
    expect(cnpjValido('11222333000180')).toBe(false);
  });

  it('situacaoDocumento trata vazio, mascarado e zeros cortados pelo Excel', () => {
    expect(situacaoDocumento('')).toBe('ausente');
    expect(situacaoDocumento('***.982.247-**')).toBe('mascarado');
    expect(situacaoDocumento('529.982.247-25')).toBe('ok');
    expect(situacaoDocumento('123.456.789-00')).toBe('invalido');
    // CPF 012.345.678-90 lido como número perde o zero inicial
    expect(situacaoDocumento('1234567890')).toBe('ok');
  });

  it('placaValida aceita o padrão antigo e o Mercosul', () => {
    expect(placaValida('ABC1234')).toBe(true);
    expect(placaValida('abc-1234')).toBe(true);
    expect(placaValida('ABC1D23')).toBe(true);
    expect(placaValida('AB12345')).toBe(false);
  });
});

describe('verificarCargas', () => {
  it('planilha limpa tira nota 100 e não tem achados', () => {
    const r = rodar(base());
    expect(r.achados).toEqual([]);
    expect(r.nota).toBe(100);
    expect(r.situacao).toBe('Confiável');
    expect(r.verificacoes.every(v => v.ok)).toBe(true);
  });

  it('acha romaneio repetido na mesma filial, mas não em filiais diferentes', () => {
    const rep = [...base(), linha({ 'NÚMERO DOCUMENTO': 2000, 'PLACA DO CAMINHÃO': 'XYZ9A88', 'HORÁRIO': '20:00' })];
    const r = rodar(rep);
    expect(r.achados[0].id).toBe('romaneio-repetido');
    expect(r.achados[0].cargas).toHaveLength(2);
    const outraFilial = [...base(), linha({ 'NÚMERO DOCUMENTO': 2000, 'RAZÃO SOCIAL FILIAL PDR': 'FILIAL SUL', 'CNPJ FILIAL PDR': '11.444.777/0001-61', 'PLACA DO CAMINHÃO': 'XYZ9A88', DATA: '11/12/2025' })];
    expect(ids(outraFilial)).not.toContain('romaneio-repetido');
  });

  it('acha a mesma placa em duas filiais em menos de 30 minutos', () => {
    const l = [...base(), linha({ 'NÚMERO DOCUMENTO': 3000, 'RAZÃO SOCIAL FILIAL PDR': 'FILIAL SUL', 'CNPJ FILIAL PDR': '11.444.777/0001-61', 'PLACA DO CAMINHÃO': 'abc-1d10', 'HORÁRIO': '07:30' })];
    const r = rodar(l);
    const a = r.achados.find(x => x.id === 'placa-simultanea');
    expect(a?.cargas).toHaveLength(2);
  });

  it('acha peso zerado, peso atípico e auditado maior que o entregue', () => {
    const l = [...base(),
      linha({ 'NÚMERO DOCUMENTO': 3001, 'PLACA DO CAMINHÃO': 'DEF1A11', 'PESO LÍQUIDO (KG)': 0 }),
      linha({ 'NÚMERO DOCUMENTO': 3002, 'PLACA DO CAMINHÃO': 'DEF1A12', 'PESO LÍQUIDO (KG)': 300000 }),
      linha({ 'NÚMERO DOCUMENTO': 3003, 'PLACA DO CAMINHÃO': 'DEF1A13', 'PESO AUDITADO': 31000 }),
    ];
    const i = ids(l);
    expect(i).toContain('sem-peso');
    expect(i).toContain('peso-atipico');
    expect(i).toContain('auditado-maior');
  });

  it('acha teste em carga não acompanhada, sem teste e resultado desconhecido', () => {
    const l = [...base(),
      linha({ 'NÚMERO DOCUMENTO': 3001, 'PLACA DO CAMINHÃO': 'DEF1A11', 'NÃO ACOMPANHADA': 'Sim' }),
      linha({ 'NÚMERO DOCUMENTO': 3002, 'PLACA DO CAMINHÃO': 'DEF1A12', 'RESULTADO DO TESTE ACOMPANHADO': '' }),
      linha({ 'NÚMERO DOCUMENTO': 3003, 'PLACA DO CAMINHÃO': 'DEF1A13', 'RESULTADO DO TESTE ACOMPANHADO': 'Talvez' }),
    ];
    const i = ids(l);
    expect(i).toContain('teste-nao-acompanhado');
    expect(i).toContain('sem-teste');
    expect(i).toContain('teste-desconhecido');
  });

  it('acha datas inválidas e futuras', () => {
    const l = [...base(),
      linha({ 'NÚMERO DOCUMENTO': 3001, 'PLACA DO CAMINHÃO': 'DEF1A11', DATA: 'ontem' }),
      linha({ 'NÚMERO DOCUMENTO': 3002, 'PLACA DO CAMINHÃO': 'DEF1A12', DATA: '10/12/2027' }),
    ];
    const i = ids(l);
    expect(i).toContain('data-invalida');
    expect(i).toContain('data-futura');
  });

  it('acha produtor com dois documentos e documento com dois nomes', () => {
    const l = [...base(),
      linha({ 'NÚMERO DOCUMENTO': 3001, 'PLACA DO CAMINHÃO': 'DEF1A11', 'CNPJ/CPF PRODUTOR': '11.222.333/0001-81' }),
      linha({ 'NÚMERO DOCUMENTO': 3002, 'PLACA DO CAMINHÃO': 'DEF1A12', PRODUTOR: 'JOAO SILVA' }),
    ];
    const i = ids(l);
    expect(i).toContain('produtor-docs');
    expect(i).toContain('doc-nomes');
  });

  it('coluna inteira ausente vira um único achado de coluna, sem listar todas as cargas', () => {
    const l = base().map(x => { const c = { ...x }; delete c['PLACA DO CAMINHÃO']; return c; });
    const r = rodar(l);
    const a = r.achados.find(x => x.id === 'sem-placa');
    expect(a?.titulo).toContain('Coluna não encontrada');
    expect(a?.cargas).toEqual([]);
    expect(a?.severidade).toBe('baixa');
  });

  it('inclui a testagem contraditória e ordena por gravidade', () => {
    const l = [...base(), linha({ 'NÚMERO DOCUMENTO': 3001, 'PLACA DO CAMINHÃO': 'DEF1A11', 'RESULTADO DO TESTE ACOMPANHADO': 'Negativa', 'HORÁRIO': '03:10' })];
    const r = rodar(l);
    expect(r.achados[0].id).toBe('testagem-contraditoria');
    expect(r.achados[r.achados.length - 1].severidade).toBe('baixa');
    expect(r.nota).toBeLessThan(100);
    expect(r.cargasComProblema).toBe(13);
  });

  it('sem cargas devolve relatório vazio', () => {
    const r = verificarCargas([], [], AGORA);
    expect(r.nota).toBe(0);
    expect(r.achados).toEqual([]);
  });
});

describe('verificarCargas: regras da segunda rodada', () => {
  it('rateio legítimo não é romaneio repetido; lançamento em dobro é', () => {
    const rateio = [...base(), linha({ 'NÚMERO DOCUMENTO': 2000, 'PLACA DO CAMINHÃO': 'ABC1D10', 'HORÁRIO': '07:15', PRODUTOR: 'PEDRO ALVES', 'CNPJ/CPF PRODUTOR': '', 'PESO LÍQUIDO (KG)': 12000 })];
    const i = ids(rateio);
    expect(i).toContain('rateio');
    expect(i).not.toContain('romaneio-repetido');
    const dobro = [...base(), linha({ 'NÚMERO DOCUMENTO': '002000', 'PLACA DO CAMINHÃO': 'ABC1D10', 'HORÁRIO': '07:15' })];
    expect(ids(dobro)).toContain('romaneio-repetido');
  });

  it('mesma carga com Negativa para um e Positiva para outro é crítico', () => {
    const l = [...base(), linha({ 'NÚMERO DOCUMENTO': 2000, 'PLACA DO CAMINHÃO': 'ABC1D10', 'HORÁRIO': '07:15', PRODUTOR: 'PEDRO ALVES', 'CNPJ/CPF PRODUTOR': '', 'RESULTADO DO TESTE ACOMPANHADO': 'Negativa' })];
    const r = rodar(l);
    expect(r.achados[0].id).toBe('resultado-diferente-mesma-carga');
    expect(r.situacao).toBe('Crítica');
  });

  it('mesma placa e peso em romaneios diferentes; placa rápida na mesma filial', () => {
    const l = [...base(), linha({ 'NÚMERO DOCUMENTO': 9000, 'PLACA DO CAMINHÃO': 'ABC1D10', 'HORÁRIO': '07:21' })];
    const i = ids(l);
    expect(i).toContain('placa-peso-repetidos');
    expect(i).toContain('placa-rapida');
  });

  it('negativa não acompanhada é separada e alta; data fora do período', () => {
    const l = [...base(),
      linha({ 'NÚMERO DOCUMENTO': 9001, 'PLACA DO CAMINHÃO': 'DEF1A11', 'PESO LÍQUIDO (KG)': 28111, PRODUTOR: 'MARIA', 'CNPJ/CPF PRODUTOR': '', 'RESULTADO DO TESTE ACOMPANHADO': 'Negativa', 'NÃO ACOMPANHADA': 'Sim' }),
      linha({ 'NÚMERO DOCUMENTO': 9002, 'PLACA DO CAMINHÃO': 'DEF1A12', 'PESO LÍQUIDO (KG)': 28222, DATA: '10/12/2024' }),
    ];
    const r = rodar(l);
    expect(r.achados.find(a => a.id === 'negativa-nao-acompanhada')?.severidade).toBe('alta');
    expect(r.achados.map(a => a.id)).toContain('data-fora-do-periodo');
    expect(r.nota).toBeLessThanOrEqual(84);
  });

  it('placa em duas filiais sem horário não é acusada', () => {
    const l = [...base().map(x => ({ ...x, 'HORÁRIO': '' })), linha({ 'NÚMERO DOCUMENTO': 3000, 'RAZÃO SOCIAL FILIAL PDR': 'FILIAL SUL', 'CNPJ FILIAL PDR': '11.444.777/0001-61', 'PLACA DO CAMINHÃO': 'ABC1D10', 'HORÁRIO': '', 'PESO LÍQUIDO (KG)': 28333 })];
    expect(ids(l)).not.toContain('placa-simultanea');
  });

  it('zero cortado e documento mascarado não contam como CPF diferente', () => {
    const l = [...base(),
      linha({ 'NÚMERO DOCUMENTO': 9001, 'PLACA DO CAMINHÃO': 'DEF1A11', 'PESO LÍQUIDO (KG)': 28111, 'CNPJ/CPF PRODUTOR': '***.982.247-**' }),
      linha({ 'NÚMERO DOCUMENTO': 9002, 'PLACA DO CAMINHÃO': 'DEF1A12', 'PESO LÍQUIDO (KG)': 28222, PRODUTOR: 'MARIA', 'CNPJ/CPF PRODUTOR': '012.345.678-90' }),
      linha({ 'NÚMERO DOCUMENTO': 9003, 'PLACA DO CAMINHÃO': 'DEF1A13', 'PESO LÍQUIDO (KG)': 28333, PRODUTOR: 'MARIA', 'CNPJ/CPF PRODUTOR': 1234567890 }),
    ];
    expect(ids(l)).not.toContain('produtor-docs');
  });

  it('planilha sem nenhum peso não sai como confiável', () => {
    const r = rodar(base().map(x => ({ ...x, 'PESO LÍQUIDO (KG)': 0 })));
    expect(r.situacao).not.toBe('Confiável');
  });
});
