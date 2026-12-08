import { describe, expect, it } from 'vitest';
import { MODULOS_PADRAO } from './config';
import { converterImportada, gerarEscala, tipoDoTurno } from './escala';
import type { EscalaImportada } from './importar';
import type { Auditor, Demanda, Dia, Unidade } from './tipos';

const aud = (id: string, nome: string, extra: Partial<Auditor> = {}): Auditor => ({ id, nome, papel: 'carona', distrito: 'D1', ativo: true, ...extra });
const uni = (id: string, nome: string, extra: Partial<Unidade> = {}): Unidade => ({ id, nome, distrito: 'D1', apelidos: [], ...extra });

describe('tipoDoTurno', () => {
  it('classifica pelas horas e entrada', () => {
    expect(tipoDoTurno(8, null)).toBe('8h');
    expect(tipoDoTurno(4, 8 * 60)).toBe('4h-manha');
    expect(tipoDoTurno(4, 13 * 60)).toBe('4h-noite');
    expect(tipoDoTurno(4, null, 0)).toBe('4h-manha');
    expect(tipoDoTurno(4, null, 1)).toBe('4h-noite');
  });
});

describe('converterImportada', () => {
  const auditores = [aud('a1', 'FULANO', { papel: 'motorista' }), aud('a2', 'BELTRANA')];
  const unidades = [uni('alfa', 'Alfa 89-53', { cnpjSufixo: '008953' }), uni('beta', 'Beta')];
  const importada: EscalaImportada = {
    auditores: [{ nome: 'FULANO', papel: 'motorista' }, { nome: 'BELTRANA', papel: null }, { nome: 'NINGUÉM', papel: null }],
    unidadesCitadas: ['ALFA 89-53', 'BETA', 'ZETA'],
    turnos: [
      { dia: 1, auditorNome: 'FULANO', unidadeRotulo: 'ALFA 89-53', horas: 8, entrada: null, saida: null, linha: 3 },
      { dia: 2, auditorNome: 'FULANO', unidadeRotulo: 'ALFA 89-53', horas: 8, entrada: 630, saida: 1200, linha: 3 },
      { dia: 1, auditorNome: 'BELTRANA', unidadeRotulo: 'BETA', horas: 4, entrada: null, saida: null, linha: 5 },
      { dia: 1, auditorNome: 'BELTRANA', unidadeRotulo: 'alfa 0089-53', horas: 4, entrada: null, saida: null, linha: 6 },
      { dia: 3, auditorNome: 'BELTRANA', unidadeRotulo: 'BETA', horas: 4, entrada: null, saida: null, linha: 5 },
      { dia: 3, auditorNome: 'BELTRANA', unidadeRotulo: 'ALFA 89-53', horas: 4, entrada: 480, saida: null, linha: 6 },
      { dia: 4, auditorNome: 'BELTRANA', unidadeRotulo: 'ZETA', horas: 4, entrada: 480, saida: 720, linha: 5 },
      { dia: 4, auditorNome: 'NINGUÉM', unidadeRotulo: 'BETA', horas: 4, entrada: 480, saida: 720, linha: 7 },
    ],
    folgas: [{ dia: 0, auditorNome: 'FULANO' }, { dia: 0, auditorNome: 'fulano' }, { dia: 6, auditorNome: 'NINGUÉM' }],
    avisos: [],
  };
  const { escala, avisos } = converterImportada({ importada, auditores, unidades, distrito: 'D1', semana: '2026-W14' });
  const turno = (dia: Dia, auditorId: string) => escala.turnos.filter((t) => t.dia === dia && t.auditorId === auditorId);

  it('preenche horários do módulo 8h com almoço', () => {
    expect(turno(1, 'a1')).toEqual([{ id: 't-1-a1-1', dia: 1, auditorId: 'a1', unidadeId: 'alfa', horas: 8, entrada: 420, saida: 1020, almoco: { inicio: 690, fim: 780 } }]);
  });

  it('desloca o almoço quando o 8h começa em outro horário', () => {
    expect(turno(2, 'a1')[0]).toMatchObject({ entrada: 630, saida: 1200, almoco: { inicio: 900, fim: 990 } });
  });

  it('4h sem horário: primeiro = manhã, segundo = noite; complementa o período conhecido', () => {
    expect(turno(1, 'a2').map((t) => [t.unidadeId, t.entrada, t.saida])).toEqual([
      ['beta', 480, 720],
      ['alfa', 1020, 1260],
    ]);
    // Dia 3: o segundo turno já é manhã (08:00), então o primeiro sem horário vira noite.
    expect(turno(3, 'a2').map((t) => [t.unidadeId, t.entrada, t.saida])).toEqual([
      ['alfa', 480, 720],
      ['beta', 1020, 1260],
    ]);
    expect(turno(1, 'a2').every((t) => t.almoco === undefined)).toBe(true);
  });

  it('converte folgas sem repetir e avisa nomes/unidades desconhecidos', () => {
    expect(escala.folgas).toEqual([{ dia: 0, auditorId: 'a1' }]);
    expect(escala.semana).toBe('2026-W14');
    expect(escala.distrito).toBe('D1');
    expect(avisos).toContain('Auditor não cadastrado: NINGUÉM.');
    expect(avisos).toContain('Unidade não identificada: "ZETA".');
    expect(turno(4, 'a2')).toEqual([]);
  });

  it('usa os módulos configurados', () => {
    const modulos = { ...MODULOS_PADRAO, '8h': { ...MODULOS_PADRAO['8h'], entrada: 360, saida: 960, almoco: { inicio: 660, fim: 720 } } };
    const r = converterImportada({ importada, auditores, unidades, distrito: 'D1', modulos });
    expect(r.escala.turnos.find((t) => t.dia === 1 && t.auditorId === 'a1')).toMatchObject({ entrada: 360, saida: 960, almoco: { inicio: 660, fim: 720 } });
  });
});

describe('gerarEscala', () => {
  const unidades = [
    uni('norte', 'Norte', { local: { lat: -28.0, lng: -51.0 } }),
    uni('sul', 'Sul', { local: { lat: -29.0, lng: -51.0 } }),
  ];
  const equipe = [
    aud('m1', 'MOTORISTA UM', { papel: 'motorista', casa: { lat: -28.0, lng: -51.0 } }),
    aud('c1', 'CARONA UM', { casa: { lat: -28.01, lng: -51.0 } }),
    aud('c2', 'CARONA DOIS', { casa: { lat: -29.0, lng: -51.0 } }),
    aud('c3', 'CARONA TRES', { casa: { lat: -29.01, lng: -51.0 } }),
    aud('x1', 'INATIVO', { ativo: false }),
    aud('x2', 'OUTRO DISTRITO', { distrito: 'D2' }),
  ];
  const todosOsDias = (unidadeId: string, tipo: Demanda['tipo'], quantidade = 1): Demanda[] =>
    ([0, 1, 2, 3, 4, 5, 6] as Dia[]).map((dia) => ({ dia, unidadeId, tipo, quantidade }));

  it('só usa auditores ativos do distrito e respeita uma atividade por período', () => {
    const r = gerarEscala({ distrito: 'D1', auditores: equipe, unidades, demandas: [{ dia: 1, unidadeId: 'norte', tipo: '8h', quantidade: 2 }, { dia: 1, unidadeId: 'sul', tipo: '4h-manha', quantidade: 2 }, { dia: 1, unidadeId: 'sul', tipo: '4h-noite', quantidade: 2 }] });
    const ids = new Set(r.escala.turnos.map((t) => t.auditorId));
    expect(ids.has('x1') || ids.has('x2')).toBe(false);
    expect(r.naoAtendidas).toEqual([]);
    const dia1 = r.escala.turnos.filter((t) => t.dia === 1);
    expect(dia1).toHaveLength(6);
    for (const a of ['m1', 'c1', 'c2', 'c3']) {
      const ts = dia1.filter((t) => t.auditorId === a);
      const horas = ts.reduce((s, t) => s + t.horas, 0);
      expect(horas).toBeLessThanOrEqual(8);
    }
    const oito = dia1.filter((t) => t.horas === 8);
    expect(oito.every((t) => t.almoco?.inicio === 690)).toBe(true);
  });

  it('prefere quem mora mais perto da unidade', () => {
    const r = gerarEscala({ distrito: 'D1', auditores: equipe, unidades, demandas: [{ dia: 2, unidadeId: 'sul', tipo: '4h-manha', quantidade: 1 }, { dia: 2, unidadeId: 'norte', tipo: '4h-noite', quantidade: 1 }] });
    const ts = r.escala.turnos.filter((t) => t.dia === 2);
    // Manhã ainda sem motorista: motorista tem preferência sobre distância.
    expect(ts.find((t) => t.unidadeId === 'sul')?.auditorId).toBe('m1');
    // Noite sem motorista: o motorista (m1) vai de novo, pois é o mais perto do Norte e o período precisa dele.
    expect(ts.find((t) => t.unidadeId === 'norte')?.auditorId).toBe('m1');
    const r2 = gerarEscala({ distrito: 'D1', auditores: equipe.filter((a) => a.papel === 'carona'), unidades, demandas: [{ dia: 2, unidadeId: 'sul', tipo: '8h', quantidade: 1 }, { dia: 2, unidadeId: 'norte', tipo: '8h', quantidade: 1 }] });
    expect(r2.escala.turnos.find((t) => t.unidadeId === 'sul')?.auditorId).toBe('c2');
    expect(r2.escala.turnos.find((t) => t.unidadeId === 'norte')?.auditorId).toBe('c1');
  });

  it('cada auditor tem ao menos uma folga, espalhadas pela semana, e respeita folgas informadas', () => {
    const r = gerarEscala({ distrito: 'D1', auditores: equipe, unidades, demandas: [...todosOsDias('norte', '8h', 4)], folgas: [{ dia: 3, auditorId: 'c3' }] });
    const porAud = new Map<string, Dia[]>();
    for (const f of r.escala.folgas) porAud.set(f.auditorId, [...(porAud.get(f.auditorId) ?? []), f.dia]);
    expect([...porAud.keys()].sort()).toEqual(['c1', 'c2', 'c3', 'm1']);
    expect(porAud.get('c3')).toEqual([3]);
    const dias = r.escala.folgas.map((f) => f.dia);
    expect(new Set(dias).size).toBe(4);
    for (const f of r.escala.folgas) expect(r.escala.turnos.some((t) => t.auditorId === f.auditorId && t.dia === f.dia)).toBe(false);
    // 4 pessoas x 7 dias - 4 folgas = 24 turnos de 8h; mas o limite de 44h corta em 5 turnos por pessoa (40h).
    expect(r.escala.turnos).toHaveLength(20);
    const total = r.naoAtendidas.reduce((s, d) => s + d.quantidade, 0);
    expect(total).toBe(28 - 20);
  });

  it('respeita o máximo de horas e equilibra a carga', () => {
    const r = gerarEscala({ distrito: 'D1', auditores: equipe, unidades, demandas: todosOsDias('sul', '4h-manha', 2), maxHorasSemana: 12 });
    const horas = new Map<string, number>();
    for (const t of r.escala.turnos) horas.set(t.auditorId, (horas.get(t.auditorId) ?? 0) + t.horas);
    for (const h of horas.values()) expect(h).toBeLessThanOrEqual(12);
    expect([...horas.values()].sort()).toEqual([12, 12, 12, 12]);
    expect(r.naoAtendidas.reduce((s, d) => s + d.quantidade, 0)).toBe(14 - 12);
  });

  it('lista a demanda não atendida com a quantidade que faltou', () => {
    const r = gerarEscala({ distrito: 'D1', auditores: equipe, unidades, demandas: [{ dia: 4, unidadeId: 'norte', tipo: '8h', quantidade: 6 }], folgas: [{ dia: 0, auditorId: 'm1' }, { dia: 0, auditorId: 'c1' }, { dia: 0, auditorId: 'c2' }, { dia: 0, auditorId: 'c3' }] });
    expect(r.naoAtendidas).toEqual([{ dia: 4, unidadeId: 'norte', tipo: '8h', quantidade: 2 }]);
    expect(r.avisos.some((a) => a.includes('Faltou 2'))).toBe(true);
  });

  it('é determinística', () => {
    const p = { distrito: 'D1', auditores: equipe, unidades, demandas: [...todosOsDias('norte', '8h'), ...todosOsDias('sul', '4h-noite', 2)] };
    expect(gerarEscala(p)).toEqual(gerarEscala(p));
  });

  it('avisa caronas sem motorista no período', () => {
    const r = gerarEscala({ distrito: 'D1', auditores: equipe, unidades, demandas: [{ dia: 5, unidadeId: 'sul', tipo: '4h-noite', quantidade: 1 }], folgas: [{ dia: 5, auditorId: 'm1' }] });
    expect(r.avisos.some((a) => /sem nenhum motorista/.test(a))).toBe(true);
  });
});
