import { describe, expect, it } from 'vitest';
import { MODULOS_PADRAO } from './config';
import { planejarDia, planejarSemana, type EntradaPlano } from './rotas';
import type { Auditor, Dia, Parada, Ponto, TipoModulo, Turno, Unidade } from './tipos';

// Pontos sintéticos perto de -28.9 / -51.6 (0,01° de latitude ≈ 1,1 km).
const P = (lat: number, lng = -51.6): Ponto => ({ lat, lng });
const CIDADE_A = P(-28.85); // ~5,5 km ao norte da U1
const CIDADE_B = P(-28.87); // no caminho entre A e U1
const CIDADE_LONGE = P(-28.54); // ~40 km da U1
const U1 = P(-28.9);
const U2 = P(-28.95);

const SEG: Dia = 1;

function unidade(id: string, local?: Ponto, distrito = 'Norte'): Unidade {
  return { id, nome: `Unidade ${id}`, distrito, local, apelidos: [] };
}

function auditor(id: string, papel: Auditor['papel'], casa?: Ponto, extra: Partial<Auditor> = {}): Auditor {
  return { id, nome: id.toUpperCase(), papel, distrito: 'Norte', cidade: casa ? `Cidade ${id}` : undefined, casa, ativo: true, ...extra };
}

function turno(auditorId: string, unidadeId: string, tipo: TipoModulo, dia: Dia = SEG): Turno {
  const m = MODULOS_PADRAO[tipo];
  return { id: `${auditorId}-${tipo}-${dia}`, dia, auditorId, unidadeId, horas: m.horas, entrada: m.entrada, saida: m.saida, almoco: m.almoco };
}

function entrada(auditores: Auditor[], turnos: Turno[], unidades: Unidade[] = [unidade('u1', U1), unidade('u2', U2)]): EntradaPlano {
  return { distrito: 'Norte', dia: SEG, auditores, unidades, turnos };
}

/** Maior número de caronas no carro ao mesmo tempo em uma sequência de paradas. */
function lotacaoMaxima(paradas: Parada[]): number {
  let carga = 0, max = 0;
  for (const p of paradas) {
    if (p.tipo === 'embarque') carga += p.pessoas.length;
    if (p.tipo === 'desembarque') carga -= p.pessoas.length;
    max = Math.max(max, carga);
  }
  return max;
}

describe('planejarDia', () => {
  it('busca o carona no caminho de manhã e leva para casa à noite', () => {
    const plano = planejarDia(entrada(
      [auditor('m1', 'motorista', CIDADE_A), auditor('c1', 'carona', CIDADE_B)],
      [turno('m1', 'u1', '8h'), turno('c1', 'u1', '8h')],
    ));

    expect(plano.pendencias).toEqual([]);
    expect(plano.caronas.map(c => [c.auditorId, c.motoristaId, c.periodo])).toEqual([
      ['c1', 'm1', 'manha'],
      ['c1', 'm1', 'noite'],
    ]);

    const [it1] = plano.itinerarios;
    expect(it1.motoristaId).toBe('m1');
    const manha = it1.trechos.find(t => t.periodo === 'manha')!;
    expect(manha.paradas.map(p => p.tipo)).toEqual(['saida-casa', 'embarque', 'desembarque', 'chegada-unidade']);
    // Sai de casa calculado de trás para frente: perto das 06:30, não à meia-noite.
    expect(manha.paradas[0].hora).toBeGreaterThan(6 * 60);
    expect(manha.paradas[3].hora).toBeLessThanOrEqual(7 * 60 - 10);
    expect(manha.paradas[0].lugar).toBe('Casa — Cidade m1');
    expect(manha.paradas[3].unidadeId).toBe('u1');

    const noite = it1.trechos.find(t => t.periodo === 'noite')!;
    expect(noite.paradas.map(p => p.tipo)).toEqual(['saida-unidade', 'embarque', 'desembarque', 'chegada-casa']);
    expect(noite.paradas[0].hora).toBe(17 * 60);
    expect(noite.km).toBeGreaterThan(0);
    expect(it1.kmTotal).toBeCloseTo(manha.km + noite.km, 0);
  });

  it('troca de unidade no almoço usando a pausa do motorista de 8h', () => {
    const plano = planejarDia(entrada(
      [auditor('m1', 'motorista', CIDADE_A), auditor('c1', 'carona', CIDADE_A)],
      [turno('m1', 'u1', '8h'), turno('c1', 'u1', '4h-manha'), turno('c1', 'u2', '4h-noite')],
    ));

    const troca = plano.caronas.find(c => c.de === 'Unidade u1' && c.para === 'Unidade u2');
    expect(troca).toMatchObject({ auditorId: 'c1', motoristaId: 'm1', periodo: 'almoco', hora: 12 * 60 });

    const almoco = plano.itinerarios[0].trechos.find(t => t.periodo === 'almoco')!;
    // Volta para a própria unidade até o fim da pausa (13:00).
    const ultima = almoco.paradas[almoco.paradas.length - 1];
    expect(ultima).toMatchObject({ tipo: 'chegada-unidade', unidadeId: 'u1' });
    expect(ultima.hora).toBeLessThanOrEqual(13 * 60);
  });

  it('troca de unidade no almoço com motorista que também tem 4h + 4h', () => {
    const plano = planejarDia(entrada(
      [auditor('m1', 'motorista', CIDADE_A), auditor('c1', 'carona', CIDADE_B)],
      [
        turno('m1', 'u1', '4h-manha'), turno('m1', 'u2', '4h-noite'),
        turno('c1', 'u1', '4h-manha'), turno('c1', 'u2', '4h-noite'),
      ],
    ));

    expect(plano.pendencias).toEqual([]);
    expect(plano.caronas.map(c => c.periodo)).toEqual(['manha', 'almoco', 'noite']);
    const almoco = plano.itinerarios[0].trechos.find(t => t.periodo === 'almoco')!;
    expect(almoco.paradas.map(p => p.tipo)).toEqual(['saida-unidade', 'embarque', 'desembarque', 'chegada-unidade']);
    expect(almoco.paradas[3].hora).toBeLessThanOrEqual(17 * 60 - 10);
  });

  it('respeita a lotação: 5 caronas e 4 lugares deixam o 5º sem carona', () => {
    const caronas = ['c1', 'c2', 'c3', 'c4', 'c5'].map((id, i) => auditor(id, 'carona', P(-28.54 - i * 0.001)));
    const plano = planejarDia(entrada(
      [auditor('m1', 'motorista', CIDADE_LONGE), ...caronas],
      [turno('m1', 'u1', '8h'), ...caronas.map(c => turno(c.id, 'u1', '8h'))],
    ));

    // Uma segunda viagem (~110 min a mais) passa do desvio máximo; o 5º fica sem ida e sem volta.
    expect(plano.pendencias.map(p => [p.auditorId, p.periodo])).toEqual([['c5', 'manha'], ['c5', 'noite']]);
    expect(plano.pendencias[0].motivo).toMatch(/lotados/);
    expect(plano.caronas).toHaveLength(8);
    for (const t of plano.itinerarios[0].trechos) expect(lotacaoMaxima(t.paradas)).toBeLessThanOrEqual(4);
  });

  it('unidade a 300 km vira pendência', () => {
    const plano = planejarDia(entrada(
      [auditor('m1', 'motorista', CIDADE_A), auditor('c1', 'carona', CIDADE_A)],
      [turno('m1', 'u1', '8h'), turno('c1', 'ulonge', '8h')],
      [unidade('u1', U1), unidade('ulonge', P(-31.6))],
    ));

    expect(plano.caronas).toEqual([]);
    expect(plano.pendencias.map(p => [p.auditorId, p.periodo, p.motivo])).toEqual([
      ['c1', 'manha', 'Nenhum motorista com turno passa perto a tempo'],
      ['c1', 'noite', 'Nenhum motorista com turno passa perto a tempo'],
    ]);
  });

  it('considera só o distrito pedido (e auditores ativos)', () => {
    const plano = planejarDia(entrada(
      [
        auditor('m1', 'motorista', CIDADE_A),
        auditor('m2', 'motorista', CIDADE_B, { distrito: 'Sul' }),
        auditor('c1', 'carona', CIDADE_B, { distrito: 'Sul' }),
        auditor('c2', 'carona', CIDADE_B, { ativo: false }),
      ],
      [turno('m1', 'u1', '8h'), turno('m2', 'u1', '8h'), turno('c1', 'u1', '8h'), turno('c2', 'u1', '8h')],
    ));

    expect(plano.itinerarios.map(i => i.motoristaId)).toEqual(['m1']);
    expect(plano.caronas).toEqual([]);
    expect(plano.pendencias).toEqual([]);
  });

  it('sem motorista trabalhando no dia, o carona fica pendente', () => {
    const plano = planejarDia(entrada(
      [auditor('m1', 'motorista', CIDADE_A), auditor('c1', 'carona', CIDADE_B)],
      [turno('m1', 'u1', '8h', 2), turno('c1', 'u1', '8h')],
    ));
    expect(plano.itinerarios).toEqual([]);
    expect(plano.pendencias.map(p => p.motivo)).toEqual([
      'Nenhum motorista do distrito trabalha neste dia',
      'Nenhum motorista do distrito trabalha neste dia',
    ]);
  });

  it('casa ou unidade sem localização viram pendência sem quebrar', () => {
    const entradaPlano = entrada(
      [
        auditor('m1', 'motorista', CIDADE_A),
        auditor('m2', 'motorista'), // sem casa
        auditor('c1', 'carona'), // sem casa
        auditor('c2', 'carona', CIDADE_B),
      ],
      [turno('m1', 'u1', '8h'), turno('m2', 'u1', '8h'), turno('c1', 'u1', '8h'), turno('c2', 'usemmapa', '8h')],
      [unidade('u1', U1), unidade('usemmapa')],
    );

    let plano: ReturnType<typeof planejarDia> | undefined;
    expect(() => { plano = planejarDia(entradaPlano); }).not.toThrow();
    expect(plano!.itinerarios.map(i => i.motoristaId)).toEqual(['m1']);
    expect(plano!.pendencias.map(p => [p.auditorId, p.motivo])).toEqual([
      ['c1', 'Auditor sem cidade cadastrada'],
      ['c1', 'Auditor sem cidade cadastrada'],
      ['c2', 'Unidade sem localização no mapa'],
      ['c2', 'Unidade sem localização no mapa'],
      ['m2', 'Auditor sem cidade cadastrada'],
    ]);
  });

  it('é determinístico, inclusive com a entrada em outra ordem', () => {
    const auditores = [
      auditor('m1', 'motorista', CIDADE_A), auditor('m2', 'motorista', CIDADE_B, { lugares: 2 }),
      auditor('c1', 'carona', CIDADE_B), auditor('c2', 'carona', CIDADE_A), auditor('c3', 'carona', CIDADE_LONGE),
    ];
    const turnos = [
      turno('m1', 'u1', '8h'), turno('m2', 'u2', '4h-manha'), turno('m2', 'u1', '4h-noite'),
      turno('c1', 'u1', '4h-manha'), turno('c1', 'u2', '4h-noite'), turno('c2', 'u2', '8h'), turno('c3', 'u1', '8h'),
    ];
    const a = planejarDia(entrada(auditores, turnos));
    const b = planejarDia(entrada(auditores, turnos));
    const c = planejarDia(entrada([...auditores].reverse(), [...turnos].reverse(), [unidade('u2', U2), unidade('u1', U1)]));
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });
});

describe('planejarSemana', () => {
  it('gera um plano por dia, de domingo a sábado', () => {
    const { auditores, unidades } = entrada([auditor('m1', 'motorista', CIDADE_A)], []);
    const semana = planejarSemana({ distrito: 'Norte', auditores, unidades, turnos: [turno('m1', 'u1', '8h', 3)] });
    expect(semana.map(d => d.dia)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(semana.map(d => d.itinerarios.length)).toEqual([0, 0, 0, 1, 0, 0, 0]);
  });
});
