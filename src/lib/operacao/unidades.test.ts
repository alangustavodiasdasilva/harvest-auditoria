import { describe, expect, it } from 'vitest';
import type { PontoKml } from './kml';
import type { Unidade } from './tipos';
import { casarUnidade, montarUnidades, sufixoCnpj } from './unidades';

describe('sufixoCnpj', () => {
  it('normaliza as variações para 6 dígitos', () => {
    expect(sufixoCnpj('0089-53')).toBe('008953');
    expect(sufixoCnpj('89-53')).toBe('008953');
    expect(sufixoCnpj('/0001-34')).toBe('000134');
    expect(sufixoCnpj('12.345.678/0089-53')).toBe('008953');
    expect(sufixoCnpj('12345678008953')).toBe('008953');
    expect(sufixoCnpj('Copercampos/0089-53')).toBe('008953');
    expect(sufixoCnpj('COPERCAMPO 82-87')).toBe('008287');
    expect(sufixoCnpj('Bocchi/03-27')).toBe('000327');
    expect(sufixoCnpj('                                PROTASIO 01-08')).toBe('000108');
    expect(sufixoCnpj('FRASSON')).toBeUndefined();
    expect(sufixoCnpj('')).toBeUndefined();
  });
});

const u = (id: string, nome: string, extra: Partial<Unidade> = {}): Unidade => ({ id, nome, distrito: 'D1', apelidos: [], ...extra });

const UNIDADES: Unidade[] = [
  u('cop8953', 'Copercampos 89-53', { cnpjSufixo: '008953' }),
  u('cop8287', 'Copercampos 82-87', { cnpjSufixo: '008287' }),
  u('boc1307', 'Bocchi 13-07'),
  u('boc0327', 'Bocchi 03-27'),
  u('fra', 'Cerealista Frasson/0001-50'),
  u('ceag', 'Ceag Cereais E Agrop Dall Agnol Ltd/0001-34'),
  u('agro', 'Agro Sta Cruz L/0001-45'),
  u('cdm', 'CDM Agronegocios LTDA/0001-02'),
  u('lib', 'Com Cereais S Liberal Me/0001-10'),
  u('coop', 'Cooperlate/0007-06'),
];

describe('casarUnidade', () => {
  const casa = (r: string) => casarUnidade(r, UNIDADES)?.id ?? null;

  it('casa pelo final do CNPJ e primeira palavra (com tolerância a prefixo)', () => {
    expect(casa('Copercampos/0089-53')).toBe('cop8953');
    expect(casa('COPERCAMPOS 89-53')).toBe('cop8953');
    expect(casa('Copercampos Filial 89-53')).toBe('cop8953');
    expect(casa('COPERCAMPO 82-87')).toBe('cop8287');
    expect(casa('Bocchi Ind/0013-07')).toBe('boc1307');
    expect(casa('BOCCHI 13-07')).toBe('boc1307');
    expect(casa('Bocchi/03-27')).toBe('boc0327');
    expect(casa('CDM 01-02')).toBe('cdm');
  });

  it('casa pelo nome ignorando palavras genéricas', () => {
    expect(casa('FRASSON')).toBe('fra');
    expect(casa('CEAG')).toBe('ceag');
    expect(casa('AGRO S. CRUZ')).toBe('agro');
    expect(casa('COM CEREAIS S LIBERAL')).toBe('lib');
    expect(casa('  Cerealista Frasson/0001-50  ')).toBe('fra');
    // Uma letra de diferença em palavra longa.
    expect(casa('COPERLATE')).toBe('coop');
  });

  it('retorna null quando é ambíguo ou desconhecido', () => {
    expect(casa('BOCCHI')).toBeNull();
    expect(casa('COPERCAMPOS')).toBeNull();
    expect(casa('MARCUZZO')).toBeNull();
    // Mesmo nome, mas final de CNPJ que não existe: não casa com outra filial.
    expect(casa('COPERCAMPOS 11-11')).toBeNull();
    // Mesmo final de CNPJ, empresa diferente.
    expect(casa('Outra Empresa/0001-50')).toBeNull();
    expect(casa('')).toBeNull();
  });

  it('usa apelidos', () => {
    const us = [u('x', 'Unidade Xis', { apelidos: ['Armazém do Zé'] })];
    expect(casarUnidade('ARMAZEM DO ZE', us)?.id).toBe('x');
  });
});

describe('montarUnidades', () => {
  const pontos: PontoKml[] = [
    { nome: 'Copercampos 89-53', pasta: 'Nova Prata', local: { lat: -28.7, lng: -51.6 } },
    { nome: 'Bocchi Ind', descricao: 'CNPJ 12.345.678/0013-07', pasta: 'Nova Prata', local: { lat: -28.6, lng: -51.5 } },
    { nome: 'Frasson', local: { lat: -28.5, lng: -51.4 } },
  ];
  const rotulosEscala = ['COPERCAMPOS 89-53', 'BOCCHI 13-07', 'FRASSON', 'Cerealista Frasson/0001-50', 'MARCUZZO', 'marcuzzo ', 'COPERCAMPO 82-87'];
  const filiais = [{ nome: 'COOP COPERCAMPOS LTDA', cnpj: '12.345.678/0089-53' }, { nome: 'FILIAL DE OUTRO DISTRITO', cnpj: '99.999.999/0001-99' }];

  const r = montarUnidades({ pontos, rotulosEscala, filiais });

  it('cria uma unidade por ponto com distrito da pasta', () => {
    const [cop, boc, fra] = r.unidades;
    expect(cop).toMatchObject({ id: 'u-copercampos-89-53', distrito: 'Nova Prata', cnpjSufixo: '008953', local: { lat: -28.7, lng: -51.6 } });
    expect(boc).toMatchObject({ nome: 'Bocchi Ind', cnpjSufixo: '001307' });
    expect(fra).toMatchObject({ distrito: 'Sem distrito' });
  });

  it('junta apelidos da escala e das filiais', () => {
    const [cop, boc, fra] = r.unidades;
    expect(cop.apelidos).toEqual(['COOP COPERCAMPOS LTDA']);
    expect(boc.apelidos).toEqual(['BOCCHI 13-07']);
    expect(fra.apelidos).toEqual(['Cerealista Frasson/0001-50']);
    expect(fra.cnpjSufixo).toBe('000150');
  });

  it('rótulos sem ponto viram unidades sem local', () => {
    expect(r.semLocal).toEqual(['MARCUZZO', 'COPERCAMPO 82-87']);
    const sem = r.unidades.filter((x) => !x.local);
    expect(sem.map((x) => [x.id, x.distrito, x.cnpjSufixo])).toEqual([
      ['u-marcuzzo', 'Sem distrito', undefined],
      ['u-copercampo-82-87', 'Sem distrito', '008287'],
    ]);
  });

  it('mantém ids e edições das existentes ao reimportar', () => {
    const editadas = r.unidades.map((x) => (x.id === 'u-copercampos-89-53' ? { ...x, nome: 'Copercampos Matriz Editada', cidade: 'Cidade X' } : x));
    const r2 = montarUnidades({
      pontos: [{ ...pontos[0], local: { lat: -28.71, lng: -51.61 } }, ...pontos.slice(1)],
      rotulosEscala,
      filiais,
      existentes: editadas,
    });
    expect(r2.unidades.map((x) => x.id).sort()).toEqual(r.unidades.map((x) => x.id).sort());
    const cop = r2.unidades.find((x) => x.id === 'u-copercampos-89-53');
    expect(cop).toMatchObject({ nome: 'Copercampos Matriz Editada', cidade: 'Cidade X', local: { lat: -28.71, lng: -51.61 } });
    expect(r2.unidades.find((x) => x.id === 'u-marcuzzo')?.local).toBeUndefined();
    expect(r2.semLocal).toEqual(['MARCUZZO', 'COPERCAMPO 82-87']);
    // Não altera a lista de entrada.
    expect(editadas.find((x) => x.id === 'u-copercampos-89-53')?.local).toEqual({ lat: -28.7, lng: -51.6 });
  });

  it('gera ids distintos para nomes repetidos', () => {
    const r3 = montarUnidades({ pontos: [pontos[2], { ...pontos[2], local: { lat: 0, lng: 0 } }], rotulosEscala: [], filiais: [] });
    expect(r3.unidades.map((x) => x.id)).toEqual(['u-frasson', 'u-frasson-2']);
  });
});

describe('acharUnidadeExata', () => {
  it('não junta unidades de nomes parecidos', async () => {
    const { acharUnidadeExata } = await import('./unidades');
    const lista: Unidade[] = [{ id: 'u1', nome: 'UNIDADE TESTE 1 - Nova Prata', distrito: 'D', apelidos: [] }, { id: 'u2', nome: 'Copercampos', cnpjSufixo: '008953', distrito: 'D', apelidos: ['COPERCAMPOS 89-53'] }];
    expect(acharUnidadeExata('UNIDADE TESTE 2 - Veranópolis', undefined, lista)).toBeNull();
    expect(acharUnidadeExata('unidade teste 1 - nova prata', undefined, lista)?.id).toBe('u1');
    expect(acharUnidadeExata('Copercampos 89-53', undefined, lista)?.id).toBe('u2');
    expect(acharUnidadeExata('Copercampos Filial', '0089-53', lista)?.id).toBe('u2');
    expect(acharUnidadeExata('Copercampos Filial', '0082-87', lista)).toBeNull();
  });
});
