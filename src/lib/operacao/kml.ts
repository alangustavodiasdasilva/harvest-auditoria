/**
 * Leitura de mapas exportados do Google My Maps (KML ou KMZ).
 *
 * - A pasta (`<Folder><name>`) mais próxima do marcador é tratada como o DISTRITO.
 * - Marcadores com `<Point>` usam a própria coordenada.
 * - Polígonos usam o centroide do anel externo (`outerBoundaryIs`).
 * - Linhas (`<LineString>`) são ignoradas: não representam uma unidade.
 *
 * O parser é feito sobre a string (sem DOMParser) para funcionar também no Node (testes).
 */
import { unzipSync } from 'fflate';
import type { Ponto } from './tipos';

export interface PontoKml {
  nome: string;
  descricao?: string;
  /** Nome da pasta/camada mais próxima (distrito). */
  pasta?: string;
  local: Ponto;
}

interface No {
  tag: string;
  filhos: No[];
  texto: string;
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Decodifica entidades XML/HTML básicas e numéricas. */
export function decodificarEntidades(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, ent: string) => {
    if (ent[0] === '#') {
      const cod = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return Number.isFinite(cod) && cod > 0 && cod <= 0x10ffff ? String.fromCodePoint(cod) : m;
    }
    return ENTIDADES[ent.toLowerCase()] ?? m;
  });
}

/** Nome local da tag, sem prefixo de namespace ("kml:Placemark" → "placemark"). */
function nomeTag(bruto: string): string {
  const i = bruto.indexOf(':');
  return (i >= 0 ? bruto.slice(i + 1) : bruto).toLowerCase();
}

/** Monta uma árvore mínima a partir do XML. Tolerante a tags mal fechadas. */
function analisarXml(xml: string): No {
  const raiz: No = { tag: '#raiz', filhos: [], texto: '' };
  const pilha: No[] = [raiz];
  let i = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf('<', i);
    const atual = pilha[pilha.length - 1];
    if (lt < 0) {
      atual.texto += decodificarEntidades(xml.slice(i));
      break;
    }
    if (lt > i) atual.texto += decodificarEntidades(xml.slice(i, lt));
    if (xml.startsWith('<!--', lt)) {
      const fim = xml.indexOf('-->', lt + 4);
      i = fim < 0 ? n : fim + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const fim = xml.indexOf(']]>', lt + 9);
      atual.texto += xml.slice(lt + 9, fim < 0 ? n : fim);
      i = fim < 0 ? n : fim + 3;
      continue;
    }
    if (xml.startsWith('<?', lt)) {
      const fim = xml.indexOf('?>', lt + 2);
      i = fim < 0 ? n : fim + 2;
      continue;
    }
    if (xml.startsWith('<!', lt)) {
      const fim = xml.indexOf('>', lt + 2);
      i = fim < 0 ? n : fim + 1;
      continue;
    }
    // Fim da tag, respeitando aspas nos atributos.
    let j = lt + 1;
    let aspas: string | null = null;
    while (j < n) {
      const c = xml[j];
      if (aspas) {
        if (c === aspas) aspas = null;
      } else if (c === '"' || c === "'") {
        aspas = c;
      } else if (c === '>') {
        break;
      }
      j++;
    }
    const corpo = xml.slice(lt + 1, j);
    i = j + 1;
    if (corpo.startsWith('/')) {
      const tag = nomeTag(corpo.slice(1).trim());
      // Fecha até a tag correspondente (se existir na pilha).
      for (let k = pilha.length - 1; k > 0; k--) {
        if (pilha[k].tag === tag) {
          pilha.length = k;
          break;
        }
      }
      continue;
    }
    const auto = corpo.trimEnd().endsWith('/');
    const m = corpo.match(/^\s*([^\s/>]+)/);
    if (!m) continue;
    const no: No = { tag: nomeTag(m[1]), filhos: [], texto: '' };
    atual.filhos.push(no);
    if (!auto) pilha.push(no);
  }
  return raiz;
}

function filho(no: No, tag: string): No | undefined {
  return no.filhos.find((f) => f.tag === tag);
}

function buscar(no: No, tag: string): No | undefined {
  for (const f of no.filhos) {
    if (f.tag === tag) return f;
    const r = buscar(f, tag);
    if (r) return r;
  }
  return undefined;
}

function textoLimpo(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Descrição do My Maps costuma vir em HTML: troca <br> por quebra e remove as demais tags. */
function limparDescricao(s: string): string {
  const semTags = s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodificarEntidades(semTags)
    .split('\n')
    .map((l) => textoLimpo(l))
    .filter(Boolean)
    .join('\n');
}

function lerCoordenadas(s: string): Ponto[] {
  const pts: Ponto[] = [];
  for (const tupla of s.trim().split(/\s+/)) {
    if (!tupla) continue;
    const [lng, lat] = tupla.split(',').map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) pts.push({ lat, lng });
  }
  return pts;
}

/** Centroide de um anel (fórmula da área); se o anel for degenerado, média dos vértices. */
export function centroideAnel(anel: Ponto[]): Ponto | null {
  if (!anel.length) return null;
  const pts = anel.length > 1 && anel[0].lat === anel[anel.length - 1].lat && anel[0].lng === anel[anel.length - 1].lng ? anel.slice(0, -1) : anel;
  let a = 0, cx = 0, cy = 0;
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k], q = pts[(k + 1) % pts.length];
    const cruz = p.lng * q.lat - q.lng * p.lat;
    a += cruz;
    cx += (p.lng + q.lng) * cruz;
    cy += (p.lat + q.lat) * cruz;
  }
  if (Math.abs(a) < 1e-12) {
    const s = pts.reduce((acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }), { lat: 0, lng: 0 });
    return { lat: s.lat / pts.length, lng: s.lng / pts.length };
  }
  return { lat: cy / (3 * a), lng: cx / (3 * a) };
}

function localDoMarcador(pm: No): Ponto | null {
  const pt = buscar(pm, 'point');
  if (pt) {
    const c = buscar(pt, 'coordinates');
    const pts = c ? lerCoordenadas(c.texto) : [];
    if (pts.length) return pts[0];
  }
  const pol = buscar(pm, 'polygon');
  if (pol) {
    const ext = buscar(pol, 'outerboundaryis') ?? pol;
    const c = buscar(ext, 'coordinates');
    const pts = c ? lerCoordenadas(c.texto) : [];
    return centroideAnel(pts);
  }
  return null;
}

/** Lê os marcadores de um KML. Ignora linhas e marcadores sem coordenada válida. */
export function lerKml(xml: string): PontoKml[] {
  const raiz = analisarXml(xml);
  const res: PontoKml[] = [];
  const visitar = (no: No, pasta: string | undefined) => {
    for (const f of no.filhos) {
      if (f.tag === 'folder') {
        const nomePasta = textoLimpo(filho(f, 'name')?.texto ?? '');
        visitar(f, nomePasta || pasta);
      } else if (f.tag === 'placemark') {
        const local = localDoMarcador(f);
        if (!local) continue;
        const nome = textoLimpo(filho(f, 'name')?.texto ?? '');
        const descricao = limparDescricao(filho(f, 'description')?.texto ?? '');
        const p: PontoKml = { nome: nome || 'Sem nome', local };
        if (descricao) p.descricao = descricao;
        if (pasta) p.pasta = pasta;
        res.push(p);
      } else {
        visitar(f, pasta);
      }
    }
  };
  visitar(raiz, undefined);
  return res;
}

function ehZip(b: Uint8Array): boolean {
  return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
}

/** Lê KML ou KMZ a partir dos bytes do arquivo (detecta o zip pela assinatura "PK"). */
/** Mensagem para o KML exportado com "Manter os dados atualizados com o link de rede", que não traz os pontos. */
export const ERRO_LINK_DE_REDE = 'Este arquivo só tem um link para o mapa online, sem os pontos. No My Maps, exporte de novo para KML/KMZ com "Mapa inteiro" e DESMARQUE a opção "Manter os dados atualizados com o link de rede".';

/** Erro do KML que só aponta para o mapa online. `link` é o endereço do mapa completo, quando reconhecido. */
export class ErroLinkDeRede extends Error {
  link: string | null;
  constructor(link: string | null) {
    super(ERRO_LINK_DE_REDE);
    this.name = 'ErroLinkDeRede';
    this.link = link;
  }
}

/**
 * Extrai do NetworkLink o endereço de download do mapa completo. Só aceita links do Google My Maps
 * e sempre devolve a forma padrão (https://www.google.com/maps/d/kml?forcekml=1&mid=…).
 */
export function linkDoMapaCompleto(xml: string): string | null {
  const m = xml.match(/<(?:\w+:)?href>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/i);
  if (!m) return null;
  try {
    const u = new URL(decodificarEntidades(m[1]));
    const mid = u.searchParams.get('mid');
    if (u.protocol !== 'https:' || !/(^|\.)google\.com$/.test(u.hostname) || !u.pathname.includes('/maps/d/') || !mid || !/^[\w-]+$/.test(mid)) return null;
    return `https://www.google.com/maps/d/kml?forcekml=1&mid=${mid}`;
  } catch {
    return null;
  }
}

/** Lê o KML e, se ele não tiver pontos mas tiver um NetworkLink, avisa com o link do mapa completo. */
function lerKmlComDiagnostico(xml: string): PontoKml[] {
  const pontos = lerKml(xml);
  if (!pontos.length && /<(?:\w+:)?NetworkLink[\s>]/i.test(xml)) throw new ErroLinkDeRede(linkDoMapaCompleto(xml));
  return pontos;
}

export function lerBytesMapa(bytes: Uint8Array): PontoKml[] {
  const dec = new TextDecoder('utf-8');
  if (!ehZip(bytes)) return lerKmlComDiagnostico(dec.decode(bytes));
  const arquivos = unzipSync(bytes, { filter: (f) => f.name.toLowerCase().endsWith('.kml') });
  const nomes = Object.keys(arquivos);
  if (!nomes.length) throw new Error('O KMZ não contém nenhum arquivo .kml.');
  // Preferência: doc.kml na raiz; depois o .kml mais raso.
  nomes.sort((a, b) => {
    const pa = a.toLowerCase() === 'doc.kml' ? 0 : 1, pb = b.toLowerCase() === 'doc.kml' ? 0 : 1;
    return pa - pb || a.split('/').length - b.split('/').length || a.localeCompare(b);
  });
  return lerKmlComDiagnostico(dec.decode(arquivos[nomes[0]]));
}

/** Lê um arquivo .kml ou .kmz escolhido pelo usuário. */
export async function lerArquivoMapa(arquivo: File): Promise<PontoKml[]> {
  const buf = await arquivo.arrayBuffer();
  try {
    return lerBytesMapa(new Uint8Array(buf));
  } catch (err) {
    // arquivo só com link de rede: tenta buscar o mapa completo direto do Google.
    // O Google costuma bloquear essa leitura por outro site; nesse caso a tela oferece o download manual.
    if (!(err instanceof ErroLinkDeRede) || !err.link) throw err;
    try {
      const r = await fetch(err.link);
      if (!r.ok) throw err;
      const pontos = lerBytesMapa(new Uint8Array(await r.arrayBuffer()));
      if (!pontos.length) throw err;
      return pontos;
    } catch {
      throw err;
    }
  }
}
