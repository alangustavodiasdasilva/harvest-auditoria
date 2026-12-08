import type { ConfigModulo, ConfigViagem, Ponto, TipoModulo } from './tipos';

/** Horários padrão dos módulos (da planilha de rotas, versão nova). Editáveis na interface. */
export const MODULOS_PADRAO: Record<TipoModulo, ConfigModulo> = {
  '8h': { tipo: '8h', rotulo: '8h (07:00–17:00, com almoço)', horas: 8, entrada: 7 * 60, saida: 17 * 60, almoco: { inicio: 11 * 60 + 30, fim: 13 * 60 } },
  '4h-manha': { tipo: '4h-manha', rotulo: '4h manhã (08:00–12:00)', horas: 4, entrada: 8 * 60, saida: 12 * 60 },
  '4h-noite': { tipo: '4h-noite', rotulo: '4h noite (17:00–21:00)', horas: 4, entrada: 17 * 60, saida: 21 * 60 },
};

export const VIAGEM_PADRAO: ConfigViagem = { velocidadeKmh: 60, fatorEstrada: 1.3, paradaMin: 3, folgaChegadaMin: 10 };

/** "07:30" a partir de minutos. */
export function hhmm(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Minutos a partir de "07:30", "7h30", "20;00" ou fração de dia do Excel (0.2916…). null se inválido. */
export function paraMinutos(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (v >= 0 && v < 1) return Math.round(v * 1440);
    if (v >= 0 && v <= 24) return Math.round(v * 60);
    return null;
  }
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d{1,2})\s*[:;h.]\s*(\d{2})?$/i);
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2] ?? 0);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

/** Distância em linha reta (km), fórmula de haversine. */
export function distanciaKm(a: Ponto, b: Ponto): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Tempo de viagem estimado em minutos (arredondado para cima). */
export function minutosViagem(a: Ponto, b: Ponto, v: ConfigViagem = VIAGEM_PADRAO): number {
  return Math.ceil((distanciaKm(a, b) * v.fatorEstrada / v.velocidadeKmh) * 60);
}

/** Normaliza nome para comparação: sem acento, maiúsculo, só letras/dígitos e espaços simples. */
export function normalizarNome(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
}
