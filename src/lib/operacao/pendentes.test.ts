import { describe, expect, it } from 'vitest';
import { ESTADO_INICIAL, type EstadoOperacao } from './estado';
import { apagarDistrito, renomearDistrito, situacaoDistrito } from './pendentes';

const base: EstadoOperacao = {
  ...ESTADO_INICIAL,
  distritoAtual: 'A',
  distritosExtras: ['A'],
  unidades: [
    { id: 'u1', nome: 'U1', distrito: 'A', apelidos: [], local: { lat: 1, lng: 1 } },
    { id: 'u2', nome: 'U2', distrito: 'A', apelidos: [] },
    { id: 'u3', nome: 'U3', distrito: 'B', apelidos: [] },
  ],
  auditores: [
    { id: 'm', nome: 'M', papel: 'motorista', distrito: 'A', ativo: true, lugares: 3, casa: { lat: 1, lng: 1 } },
    { id: 'c', nome: 'C', papel: 'carona', distrito: 'A', ativo: true },
    { id: 'x', nome: 'X', papel: 'carona', distrito: 'A', ativo: false },
    { id: 'b', nome: 'B', papel: 'carona', distrito: 'B', ativo: true },
  ],
  escalas: { A: { distrito: 'A', semana: 's', folgas: [], turnos: [
    { id: 't1', dia: 1, auditorId: 'c', unidadeId: 'u2', horas: 8, entrada: 420, saida: 1020 },
  ] } },
};

describe('situação do distrito', () => {
  it('conta o que existe e lista o que falta', () => {
    const s = situacaoDistrito(base, 'A');
    expect(s).toMatchObject({ unidades: 2, pessoas: 2, motoristas: 1, caronas: 1, lugares: 3, turnos: 1, pessoasEscaladas: 1 });
    expect(s.unidadesSemLocal).toEqual(['U2']);
    expect(s.pessoasSemCidade).toEqual(['C']);
    expect(s.unidadesEscalaSemLocal).toEqual(['U2']);
    expect(s.escaladosSemCidade).toEqual(['C']);
  });
});

describe('renomear e apagar distrito', () => {
  it('renomeia em unidades, equipe, escala e seleção', () => {
    const e = renomearDistrito(base, 'A', 'Nova Prata');
    expect(e.unidades.filter(u => u.distrito === 'Nova Prata')).toHaveLength(2);
    expect(e.auditores.filter(a => a.distrito === 'Nova Prata')).toHaveLength(3);
    expect(e.escalas['Nova Prata'].distrito).toBe('Nova Prata');
    expect(e.escalas.A).toBeUndefined();
    expect(e.distritoAtual).toBe('Nova Prata');
    expect(e.distritosExtras).toEqual(['Nova Prata']);
    expect(renomearDistrito(base, 'A', '  ')).toBe(base);
  });
  it('apaga só o distrito pedido', () => {
    const e = apagarDistrito(base, 'A');
    expect(e.unidades.map(u => u.id)).toEqual(['u3']);
    expect(e.auditores.map(a => a.id)).toEqual(['b']);
    expect(e.escalas.A).toBeUndefined();
    expect(e.distritoAtual).toBe('');
  });
});
