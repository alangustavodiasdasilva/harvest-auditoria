/** Mapas do Google (My Maps) que o usuário salva para consultar dentro do sistema. */
export interface MapaSalvo {
  id: string;
  nome: string;
  /** link original colado pelo usuário */
  url: string;
}

const CHAVE = 'harvest.mapas';

export const MAPA_PADRAO: MapaSalvo = {
  id: 'padrao',
  nome: 'Mapa das unidades',
  url: 'https://www.google.com/maps/d/u/0/viewer?mid=1u6Yzfg-As6Zi2zzpgxz6smvccmRYuLo&ll=-28.226154894555933%2C-51.54501068770673&z=10',
};

/**
 * Converte um link do Google My Maps (viewer, edit ou embed) ou do Google Maps "incorporar"
 * no endereço que pode ser exibido dentro da página. Devolve null se o link não for reconhecido.
 */
export function linkIncorporavel(bruto: string): string | null {
  let u: URL;
  try { u = new URL(bruto.trim()); } catch { return null; }
  if (!/(^|\.)google\.[a-z.]+$/.test(u.hostname)) return null;

  if (u.pathname.includes('/maps/embed')) return u.toString();

  const mid = u.searchParams.get('mid');
  if (u.pathname.startsWith('/maps/d/') && mid) {
    const e = new URL('https://www.google.com/maps/d/embed');
    e.searchParams.set('mid', mid);
    const ll = u.searchParams.get('ll');
    const z = u.searchParams.get('z');
    if (ll) e.searchParams.set('ll', ll);
    if (z) e.searchParams.set('z', z);
    return e.toString();
  }
  return null;
}

/** Link para abrir o mapa no próprio Google (nova aba). */
export function linkAbrir(bruto: string): string {
  const embed = linkIncorporavel(bruto);
  if (!embed) return bruto;
  const u = new URL(embed);
  if (u.pathname === '/maps/d/embed') u.pathname = '/maps/d/viewer';
  return u.toString();
}

export function lerMapas(): MapaSalvo[] {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (bruto === null) return [MAPA_PADRAO];
    const lista = JSON.parse(bruto);
    return Array.isArray(lista) ? lista.filter(m => m && typeof m.url === 'string' && typeof m.nome === 'string') : [MAPA_PADRAO];
  } catch {
    return [MAPA_PADRAO];
  }
}

export function gravarMapas(lista: MapaSalvo[]) {
  try { localStorage.setItem(CHAVE, JSON.stringify(lista)); } catch { /* armazenamento cheio ou bloqueado */ }
}
