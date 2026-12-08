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

describe('limpeza ao excluir ou mover', () => {
  it('nome de distrito não duplica por maiúsculas ou acento', async () => {
    const { canonDistrito } = await import('./pendentes');
    expect(canonDistrito('  nova  prata ', ['Nova Prata'])).toBe('Nova Prata');
    expect(canonDistrito('LAGOA VERMELHA', ['Lagoa Vermelha', 'Vacaria'])).toBe('Lagoa Vermelha');
    expect(canonDistrito('Guaporé', ['Nova Prata'])).toBe('Guaporé');
  });
  it('excluir pessoa remove os turnos dela', async () => {
    const { removerAuditor, contarTurnos } = await import('./pendentes');
    expect(contarTurnos(base, { auditorId: 'c' })).toBe(1);
    const e = removerAuditor(base, 'c');
    expect(e.auditores.some(a => a.id === 'c')).toBe(false);
    expect(e.escalas.A.turnos).toHaveLength(0);
  });
  it('excluir unidade remove os turnos nela', async () => {
    const { removerUnidade, contarTurnos } = await import('./pendentes');
    expect(contarTurnos(base, { unidadeId: 'u2' })).toBe(1);
    const e = removerUnidade(base, 'u2');
    expect(e.unidades.map(u => u.id)).toEqual(['u1', 'u3']);
    expect(e.escalas.A.turnos).toHaveLength(0);
  });
  it('mudar a pessoa de distrito leva os turnos junto', async () => {
    const { moverAuditor } = await import('./pendentes');
    const e = moverAuditor(base, 'c', 'B');
    expect(e.auditores.find(a => a.id === 'c')!.distrito).toBe('B');
    expect(e.escalas.A.turnos).toHaveLength(0);
    expect(e.escalas.B.turnos.map(t => t.id)).toEqual(['t1']);
  });
});

describe('nomes de camada do My Maps', () => {
  it('tira a anotação "(N unidades …)" do fim', async () => {
    const { limparNomeCamada } = await import('./pendentes');
    expect(limparNomeCamada('Nova Prata (20 unidades )')).toBe('Nova Prata');
    expect(limparNomeCamada('Vacaria (17 unidades - 6268h)')).toBe('Vacaria');
    expect(limparNomeCamada('Capão Bonito do Sul (7 unidades)')).toBe('Capão Bonito do Sul');
    expect(limparNomeCamada('Casca (1 unidade)')).toBe('Casca');
    expect(limparNomeCamada('São João (da Urtiga)')).toBe('São João (da Urtiga)');
    expect(limparNomeCamada('Geral')).toBe('Geral');
  });
  it('junta o distrito da camada com o distrito de mesmo nome, sem perder nada', async () => {
    const { normalizarDistritos } = await import('./pendentes');
    const e: EstadoOperacao = {
      ...ESTADO_INICIAL,
      distritoAtual: 'Nova Prata (20 unidades )',
      distritosExtras: ['Nova Prata'],
      unidades: [
        { id: 'u1', nome: 'U1', distrito: 'Nova Prata (20 unidades )', apelidos: [] },
        { id: 'u2', nome: 'U2', distrito: 'Vacaria (17 unidades - 6268h)', apelidos: [] },
      ],
      auditores: [{ id: 'a', nome: 'A', papel: 'motorista', distrito: 'Nova Prata', ativo: true }],
      escalas: { 'Nova Prata': { distrito: 'Nova Prata', semana: 's', folgas: [], turnos: [{ id: 't', dia: 1, auditorId: 'a', unidadeId: 'u1', horas: 8, entrada: 420, saida: 1020 }] } },
    };
    const n = normalizarDistritos(e);
    expect(n.unidades.map(u => u.distrito)).toEqual(['Nova Prata', 'Vacaria']);
    expect(n.auditores[0].distrito).toBe('Nova Prata');
    expect(n.escalas['Nova Prata'].turnos).toHaveLength(1);
    expect(n.distritoAtual).toBe('Nova Prata');
    expect(normalizarDistritos(n)).toEqual(n);
  });
});
