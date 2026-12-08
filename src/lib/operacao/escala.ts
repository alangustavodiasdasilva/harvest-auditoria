/**
 * Escala semanal: conversão da planilha importada e geração automática.
 */
import { distanciaKm, MODULOS_PADRAO, normalizarNome } from './config';
import type { EscalaImportada } from './importar';
import type { Auditor, ConfigModulo, Demanda, Dia, Escala, TipoModulo, Turno, Unidade } from './tipos';
import { casarUnidade } from './unidades';

const NOMES_DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const DIAS_SEMANA: Dia[] = [0, 1, 2, 3, 4, 5, 6];

/** Tipo de módulo de um turno a partir das horas e da entrada (4h antes das 13:00 = manhã). */
export function tipoDoTurno(horas: 4 | 8, entrada: number | null, ordemNoDia = 0): TipoModulo {
  if (horas === 8) return '8h';
  if (entrada !== null) return entrada < 13 * 60 ? '4h-manha' : '4h-noite';
  return ordemNoDia === 0 ? '4h-manha' : '4h-noite';
}

/** Almoço do módulo 8h deslocado conforme a entrada real; omitido se cair fora do turno. */
function almocoPara(mod: ConfigModulo, entrada: number, saida: number): { inicio: number; fim: number } | undefined {
  if (!mod.almoco) return undefined;
  const desl = entrada - mod.entrada;
  const inicio = mod.almoco.inicio + desl, fim = mod.almoco.fim + desl;
  return inicio >= entrada && fim <= saida ? { inicio, fim } : undefined;
}

/**
 * Converte a escala lida da planilha para ids de auditores e unidades.
 * Horários ausentes vêm do módulo; almoço do 8h vem da configuração do módulo.
 */
export function converterImportada(p: {
  importada: EscalaImportada;
  auditores: Auditor[];
  unidades: Unidade[];
  distrito: string;
  modulos?: Record<TipoModulo, ConfigModulo>;
  semana?: string;
}): { escala: Escala; avisos: string[] } {
  const modulos = p.modulos ?? MODULOS_PADRAO;
  const avisos: string[] = [];
  const porNome = new Map<string, Auditor>();
  // Prioriza auditores do distrito quando há nomes repetidos.
  for (const a of [...p.auditores].sort((x, y) => Number(x.distrito === p.distrito) - Number(y.distrito === p.distrito))) {
    porNome.set(normalizarNome(a.nome), a);
  }
  const nomesAvisados = new Set<string>();
  const acharAuditor = (nome: string): Auditor | null => {
    const n = normalizarNome(nome);
    const a = porNome.get(n) ?? null;
    if (!nomesAvisados.has(n)) {
      if (!a) avisos.push(`Auditor não cadastrado: ${nome}.`);
      else if (a.distrito !== p.distrito) avisos.push(`${a.nome} é do distrito ${a.distrito}, não de ${p.distrito}.`);
      else if (!a.ativo) avisos.push(`${a.nome} está inativo.`);
      nomesAvisados.add(n);
    }
    return a;
  };
  const cacheUnidade = new Map<string, Unidade | null>();
  const acharUnidade = (rotulo: string): Unidade | null => {
    const n = normalizarNome(rotulo);
    if (!cacheUnidade.has(n)) {
      const u = casarUnidade(rotulo, p.unidades);
      if (!u) avisos.push(`Unidade não identificada: "${rotulo}".`);
      cacheUnidade.set(n, u);
    }
    return cacheUnidade.get(n) ?? null;
  };

  // Agrupa por pessoa/dia, mantendo a ordem da planilha.
  const grupos = new Map<string, EscalaImportada['turnos']>();
  for (const t of p.importada.turnos) {
    const k = `${normalizarNome(t.auditorNome)}|${t.dia}`;
    const g = grupos.get(k);
    if (g) g.push(t);
    else grupos.set(k, [t]);
  }

  const turnos: Turno[] = [];
  const contagem = new Map<string, number>();
  for (const grupo of grupos.values()) {
    const a = acharAuditor(grupo[0].auditorNome);
    // Tipos: 4h com entrada conhecida definem o período; os sem entrada pegam o período que sobrou.
    const conhecidos = new Set(grupo.filter((t) => t.horas === 4 && t.entrada !== null).map((t) => tipoDoTurno(4, t.entrada)));
    let ordem4 = 0;
    const tipos = grupo.map((t): TipoModulo => {
      if (t.horas === 8 || t.entrada !== null) return tipoDoTurno(t.horas, t.entrada);
      let tipo = tipoDoTurno(4, null, ordem4++);
      if (conhecidos.has(tipo)) tipo = tipo === '4h-manha' ? '4h-noite' : '4h-manha';
      conhecidos.add(tipo);
      return tipo;
    });
    const usados = new Set<TipoModulo>();
    grupo.forEach((t, i) => {
      const tipo = tipos[i];
      if (usados.has(tipo) || (tipo === '8h' && usados.size) || (tipo !== '8h' && usados.has('8h'))) {
        avisos.push(`Linha ${t.linha}: ${t.auditorNome} tem turnos sobrepostos em ${NOMES_DIAS[t.dia]}.`);
      }
      usados.add(tipo);
      if (!a) return;
      const u = acharUnidade(t.unidadeRotulo);
      if (!u) return;
      const mod = modulos[tipo];
      const dur = mod.saida - mod.entrada;
      const entrada = t.entrada ?? (t.saida !== null ? t.saida - dur : mod.entrada);
      const saida = t.saida ?? entrada + dur;
      const k = `${t.dia}-${a.id}`;
      const n = (contagem.get(k) ?? 0) + 1;
      contagem.set(k, n);
      const turno: Turno = { id: `t-${t.dia}-${a.id}-${n}`, dia: t.dia, auditorId: a.id, unidadeId: u.id, horas: t.horas, entrada, saida };
      if (tipo === '8h') {
        const al = almocoPara(mod, entrada, saida);
        if (al) turno.almoco = al;
      }
      turnos.push(turno);
    });
  }

  const folgas: Escala['folgas'] = [];
  const vistas = new Set<string>();
  for (const f of p.importada.folgas) {
    const a = acharAuditor(f.auditorNome);
    if (!a) continue;
    const k = `${f.dia}|${a.id}`;
    if (vistas.has(k)) continue;
    vistas.add(k);
    folgas.push({ dia: f.dia, auditorId: a.id });
  }

  turnos.sort((x, y) => x.dia - y.dia || x.entrada - y.entrada || x.auditorId.localeCompare(y.auditorId));
  return { escala: { distrito: p.distrito, semana: p.semana ?? '', turnos, folgas }, avisos };
}

export interface EntradaGerador {
  distrito: string;
  auditores: Auditor[];
  unidades: Unidade[];
  demandas: Demanda[];
  modulos?: Record<TipoModulo, ConfigModulo>;
  folgas?: { dia: Dia; auditorId: string }[];
  /** Limite de horas por auditor na semana. Padrão 44. */
  maxHorasSemana?: number;
  semana?: string;
}

const ORDEM_TIPO: Record<TipoModulo, number> = { '8h': 0, '4h-manha': 1, '4h-noite': 2 };

/** Período usado para a regra do motorista: 8h e 4h-manhã saem de manhã; 4h-noite à tarde/noite. */
function periodoDo(tipo: TipoModulo): 'manha' | 'noite' {
  return tipo === '4h-noite' ? 'noite' : 'manha';
}

/**
 * Gera a escala da semana de forma determinística (gulosa).
 *
 * Regras:
 * - só auditores ativos do distrito;
 * - por dia, cada auditor faz um 8h, ou um 4h-manhã e/ou um 4h-noite (podem ser em unidades diferentes);
 * - pelo menos uma folga por semana (usa `folgas`; quem não tem recebe uma, espalhando pelos dias);
 * - respeita `maxHorasSemana`;
 * - escolha do auditor: menos horas na semana (em faixas de 8h), depois motorista quando o período
 *   ainda não tem motorista, depois casa mais perto da unidade, depois menos horas exatas e nome;
 * - demanda não coberta vai para `naoAtendidas` com a quantidade que faltou.
 */
export function gerarEscala(p: EntradaGerador): { escala: Escala; naoAtendidas: Demanda[]; avisos: string[] } {
  const modulos = p.modulos ?? MODULOS_PADRAO;
  const maxHoras = p.maxHorasSemana ?? 44;
  const avisos: string[] = [];
  const equipe = p.auditores
    .filter((a) => a.ativo && a.distrito === p.distrito)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.id.localeCompare(b.id));
  const unidades = new Map(p.unidades.map((u) => [u.id, u]));
  const idsEquipe = new Set(equipe.map((a) => a.id));

  if (!equipe.length) avisos.push(`Nenhum auditor ativo no distrito ${p.distrito}.`);

  // ---- Folgas ----
  const folgaDe = new Map<string, Set<Dia>>(equipe.map((a) => [a.id, new Set<Dia>()]));
  for (const f of p.folgas ?? []) folgaDe.get(f.auditorId)?.add(f.dia);
  const folgasPorDia = DIAS_SEMANA.map((d) => equipe.filter((a) => folgaDe.get(a.id)?.has(d)).length);
  const horasDemandaDia = DIAS_SEMANA.map((d) =>
    p.demandas.filter((x) => x.dia === d).reduce((s, x) => s + Math.max(0, x.quantidade) * modulos[x.tipo].horas, 0),
  );
  equipe.forEach((a, i) => {
    const fs = folgaDe.get(a.id);
    if (!fs || fs.size) return;
    // Dia com menos folgas já marcadas, depois com menos demanda; rodízio pelo índice no empate.
    const dia = [...DIAS_SEMANA].sort(
      (x, y) => folgasPorDia[x] - folgasPorDia[y] || horasDemandaDia[x] - horasDemandaDia[y] || ((x - i + 7) % 7) - ((y - i + 7) % 7),
    )[0];
    fs.add(dia);
    folgasPorDia[dia]++;
  });

  // ---- Alocação ----
  const horas = new Map<string, number>(equipe.map((a) => [a.id, 0]));
  const ocupado = new Map<string, Set<TipoModulo>>(); // `${dia}|${id}` → tipos
  const motoristasNoPeriodo = new Map<string, number>(); // `${dia}|${periodo}`
  const caronasNoPeriodo = new Map<string, number>();
  const turnos: Turno[] = [];
  const naoAtendidas: Demanda[] = [];

  const demandas = p.demandas
    .filter((d) => d.quantidade > 0)
    .map((d, i) => ({ d, i }))
    .sort((x, y) => x.d.dia - y.d.dia || ORDEM_TIPO[x.d.tipo] - ORDEM_TIPO[y.d.tipo] || x.d.unidadeId.localeCompare(y.d.unidadeId) || x.i - y.i)
    .map((x) => x.d);

  const avisadasUnidade = new Set<string>();
  for (const dem of demandas) {
    const mod = modulos[dem.tipo];
    const uni = unidades.get(dem.unidadeId);
    if (!uni && !avisadasUnidade.has(dem.unidadeId)) {
      avisos.push(`Demanda para unidade desconhecida: ${dem.unidadeId}.`);
      avisadasUnidade.add(dem.unidadeId);
    }
    const chavePer = `${dem.dia}|${periodoDo(dem.tipo)}`;
    let faltam = dem.quantidade;
    const naUnidade = new Set<string>();
    while (faltam > 0) {
      const precisaMotorista = (motoristasNoPeriodo.get(chavePer) ?? 0) === 0;
      const candidatos = equipe.filter((a) => {
        if (naUnidade.has(a.id)) return false;
        if (folgaDe.get(a.id)?.has(dem.dia)) return false;
        if ((horas.get(a.id) ?? 0) + mod.horas > maxHoras) return false;
        const oc = ocupado.get(`${dem.dia}|${a.id}`);
        if (!oc) return true;
        if (dem.tipo === '8h' || oc.has('8h')) return false;
        return !oc.has(dem.tipo);
      });
      if (!candidatos.length) break;
      const dist = (a: Auditor) => (a.casa && uni?.local ? distanciaKm(a.casa, uni.local) : Number.POSITIVE_INFINITY);
      candidatos.sort((a, b) => {
        const ha = horas.get(a.id) ?? 0, hb = horas.get(b.id) ?? 0;
        const faixa = Math.floor(ha / 8) - Math.floor(hb / 8);
        if (faixa) return faixa;
        if (precisaMotorista && a.papel !== b.papel) return a.papel === 'motorista' ? -1 : 1;
        const da = dist(a), db = dist(b);
        if (da !== db) return da < db ? -1 : 1;
        return ha - hb || a.nome.localeCompare(b.nome, 'pt-BR') || a.id.localeCompare(b.id);
      });
      const esc = candidatos[0];
      naUnidade.add(esc.id);
      const k = `${dem.dia}|${esc.id}`;
      const oc = ocupado.get(k) ?? new Set<TipoModulo>();
      oc.add(dem.tipo);
      ocupado.set(k, oc);
      horas.set(esc.id, (horas.get(esc.id) ?? 0) + mod.horas);
      const mapa = esc.papel === 'motorista' ? motoristasNoPeriodo : caronasNoPeriodo;
      mapa.set(chavePer, (mapa.get(chavePer) ?? 0) + 1);
      const turno: Turno = {
        id: `g-${dem.dia}-${esc.id}-${dem.tipo}`,
        dia: dem.dia,
        auditorId: esc.id,
        unidadeId: dem.unidadeId,
        horas: mod.horas,
        entrada: mod.entrada,
        saida: mod.saida,
      };
      if (mod.almoco) turno.almoco = { ...mod.almoco };
      turnos.push(turno);
      faltam--;
    }
    if (faltam > 0) naoAtendidas.push({ ...dem, quantidade: faltam });
  }

  for (const [k, n] of caronasNoPeriodo) {
    if (n > 0 && !(motoristasNoPeriodo.get(k) ?? 0)) {
      const [d, per] = k.split('|');
      avisos.push(`${NOMES_DIAS[Number(d)]} (${per === 'manha' ? 'manhã' : 'noite'}): há caronas escaladas sem nenhum motorista.`);
    }
  }
  for (const nd of naoAtendidas) {
    const nomeU = unidades.get(nd.unidadeId)?.nome ?? nd.unidadeId;
    avisos.push(`Faltou ${nd.quantidade} módulo(s) ${modulos[nd.tipo].rotulo} em ${nomeU} (${NOMES_DIAS[nd.dia]}).`);
  }
  for (const f of p.folgas ?? []) {
    if (!idsEquipe.has(f.auditorId)) avisos.push(`Folga informada para auditor fora da equipe ativa do distrito: ${f.auditorId}.`);
  }

  const folgas: Escala['folgas'] = [];
  for (const a of equipe) for (const d of [...(folgaDe.get(a.id) ?? [])].sort((x, y) => x - y)) folgas.push({ dia: d, auditorId: a.id });
  turnos.sort((x, y) => x.dia - y.dia || x.entrada - y.entrada || x.auditorId.localeCompare(y.auditorId));

  return { escala: { distrito: p.distrito, semana: p.semana ?? '', turnos, folgas }, naoAtendidas, avisos };
}
