import type { Auditor, ConfigModulo, ConfigViagem, Demanda, Escala, Ponto, TipoModulo, Unidade } from './tipos';
import { MODULOS_PADRAO, VIAGEM_PADRAO, normalizarNome } from './config';
import type { CargaSemanal } from './carga';

/** Tudo o que a operação guarda neste navegador. */
export interface EstadoOperacao {
  versao: 1;
  unidades: Unidade[];
  auditores: Auditor[];
  /** Escala da semana por distrito. */
  escalas: Record<string, Escala>;
  /** Demanda de módulos por distrito (para gerar a escala). */
  demandas: Record<string, Demanda[]>;
  modulos: Record<TipoModulo, ConfigModulo>;
  viagem: ConfigViagem;
  distritoAtual: string;
  /** Distritos criados à mão (ainda sem unidades ou equipe). */
  distritosExtras: string[];
  /** Carga semanal em horas por distrito (para gerar a escala). */
  cargas: Record<string, CargaSemanal>;
}

const CHAVE = 'harvest.operacao';

export const ESTADO_INICIAL: EstadoOperacao = {
  versao: 1, unidades: [], auditores: [], escalas: {}, demandas: {},
  modulos: MODULOS_PADRAO, viagem: VIAGEM_PADRAO, distritoAtual: '', distritosExtras: [], cargas: {},
};

export function lerEstado(): EstadoOperacao {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return ESTADO_INICIAL;
    const e = JSON.parse(bruto) as Partial<EstadoOperacao>;
    if (e.versao !== 1) return ESTADO_INICIAL;
    return {
      ...ESTADO_INICIAL, ...e,
      modulos: { ...MODULOS_PADRAO, ...(e.modulos ?? {}) },
      viagem: { ...VIAGEM_PADRAO, ...(e.viagem ?? {}) },
    };
  } catch {
    return ESTADO_INICIAL;
  }
}

export function gravarEstado(e: EstadoOperacao) {
  try { localStorage.setItem(CHAVE, JSON.stringify(e)); } catch { /* armazenamento cheio ou bloqueado */ }
}

/** Distritos conhecidos (das unidades e da equipe), em ordem alfabética. */
export function listarDistritos(e: Pick<EstadoOperacao, 'unidades' | 'auditores' | 'distritosExtras'>): string[] {
  const s = new Set<string>(e.distritosExtras ?? []);
  for (const u of e.unidades) if (u.distrito) s.add(u.distrito);
  for (const a of e.auditores) if (a.distrito) s.add(a.distrito);
  return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** Id estável para uma pessoa, derivado do nome (assim o plano de rotas não muda entre importações). */
export function idAuditor(nome: string, usados: Iterable<string>): string {
  const base = `aud-${normalizarNome(nome).toLowerCase().replace(/ +/g, '-') || 'sem-nome'}`;
  const set = new Set(usados);
  let id = base, n = 2;
  while (set.has(id)) id = `${base}-${n++}`;
  return id;
}

export const novoId = (prefixo: string) => `${prefixo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Localiza uma cidade pelo nome no OpenStreetMap (Nominatim). Roda no navegador do usuário.
 * Devolve null se não achar ou se a rede falhar — a interface oferece marcar no mapa.
 */
export async function localizarCidade(cidade: string, referencia?: Ponto): Promise<Ponto | null> {
  const q = new URLSearchParams({ q: `${cidade}, Brasil`, format: 'json', limit: '5', countrycodes: 'br', 'accept-language': 'pt-BR' });
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?${q}`, { headers: { Accept: 'application/json' } });
    if (!r.ok) return null;
    const lista = (await r.json()) as { lat: string; lon: string }[];
    if (!lista.length) return null;
    const pontos = lista.map(x => ({ lat: Number(x.lat), lng: Number(x.lon) })).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (!referencia) return pontos[0] ?? null;
    // com homônimos, fica com a cidade mais perto das unidades do distrito
    const d = (p: Ponto) => (p.lat - referencia.lat) ** 2 + (p.lng - referencia.lng) ** 2;
    return pontos.sort((a, b) => d(a) - d(b))[0] ?? null;
  } catch {
    return null;
  }
}

export function centro(pontos: Ponto[]): Ponto | undefined {
  if (!pontos.length) return undefined;
  return { lat: pontos.reduce((s, p) => s + p.lat, 0) / pontos.length, lng: pontos.reduce((s, p) => s + p.lng, 0) / pontos.length };
}

/**
 * Localiza várias cidades em sequência (o serviço gratuito do OpenStreetMap pede no máximo 1 consulta por segundo).
 * Consultas repetidas da mesma cidade usam o resultado anterior.
 */
export async function localizarCidades(cidades: string[], referencia: Ponto | undefined, aoAvancar?: (feitas: number, total: number) => void): Promise<Map<string, Ponto | null>> {
  const unicas = [...new Set(cidades.map(c => c.trim()).filter(Boolean))];
  const r = new Map<string, Ponto | null>();
  for (let i = 0; i < unicas.length; i++) {
    if (i > 0) await new Promise(ok => setTimeout(ok, 1100));
    r.set(unicas[i], await localizarCidade(unicas[i], referencia));
    aoAvancar?.(i + 1, unicas.length);
  }
  return r;
}
