import type { Papel } from './tipos';
import { normalizarNome } from './config';
import { lerNomeComPapel } from './importar';

/** Planilhas modelo (equipe e unidades): baixar em branco, preencher e importar. */

export const COLUNAS_EQUIPE = ['Nome', 'Papel (MOTORISTA ou CARONA)', 'Distrito', 'Cidade de saída', 'Lugares no carro', 'Ativo (SIM/NÃO)'];
export const COLUNAS_UNIDADES = ['Unidade', 'CNPJ (final, ex.: 0089-53)', 'Distrito', 'Cidade', 'Latitude', 'Longitude'];

export interface PessoaPlanilha { nome: string; papel: Papel; distrito: string; /** false quando a célula veio em branco e foi usado o distrito padrão */ distritoInformado: boolean; cidade?: string; lugares?: number; ativo: boolean; linha: number }
export interface UnidadePlanilha { nome: string; cnpj?: string; distrito: string; distritoInformado: boolean; cidade?: string; lat?: number; lng?: number; linha: number }

const texto = (v: unknown) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();
const chave = (v: unknown) => normalizarNome(texto(v));

/** Acha a linha de cabeçalho e devolve o índice de cada coluna pedida (por palavras-chave). */
function mapearCabecalho(linhas: unknown[][], procura: Record<string, string[]>): { linha: number; col: Record<string, number> } | null {
  for (let i = 0; i < Math.min(linhas.length, 15); i++) {
    const cels = (linhas[i] ?? []).map(chave);
    const col: Record<string, number> = {};
    for (const [campo, palavras] of Object.entries(procura)) {
      const j = cels.findIndex(c => palavras.some(p => c === p || c.startsWith(`${p} `)));
      if (j >= 0) col[campo] = j;
    }
    if (col.nome !== undefined && Object.keys(col).length >= 2) return { linha: i, col };
  }
  return null;
}

function lerNumero(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = texto(v).replace(',', '.');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

function lerPapel(v: unknown): Papel | null {
  const s = chave(v);
  if (/^MOT/.test(s)) return 'motorista';
  if (/^CAR/.test(s)) return 'carona';
  return null;
}

const SIM_NAO_FALSO = new Set(['NAO', 'N', 'INATIVO', 'FALSE', '0']);

/** Lê a planilha da equipe (modelo). Papel pode vir da coluna ou do nome "JOÃO (MOTORISTA)". */
export function lerPlanilhaEquipe(linhas: unknown[][], distritoPadrao: string): { pessoas: PessoaPlanilha[]; avisos: string[] } {
  const avisos: string[] = [];
  const cab = mapearCabecalho(linhas, {
    nome: ['NOME', 'AUDITOR', 'PESSOA', 'COLABORADOR'], papel: ['PAPEL', 'FUNCAO', 'TIPO'], distrito: ['DISTRITO', 'REGIAO'],
    cidade: ['CIDADE', 'CIDADE DE SAIDA', 'MUNICIPIO'], lugares: ['LUGARES', 'LUGARES NO CARRO', 'VAGAS'], ativo: ['ATIVO', 'SITUACAO'],
  });
  if (!cab) return { pessoas: [], avisos: ['Não encontrei a coluna “Nome”. Use a planilha modelo.'] };
  const { col } = cab;
  const pessoas: PessoaPlanilha[] = [];
  const vistos = new Set<string>();
  for (let i = cab.linha + 1; i < linhas.length; i++) {
    const r = linhas[i] ?? [];
    const bruto = texto(r[col.nome]);
    if (!bruto) continue;
    const lido = lerNomeComPapel(bruto);
    const nome = lido.nome.toLocaleUpperCase('pt-BR');
    const papelNome = lido.papel;
    if (!nome) continue;
    const papel = (col.papel !== undefined ? lerPapel(r[col.papel]) : null) ?? papelNome;
    if (!papel) avisos.push(`Linha ${i + 1}: ${nome} sem papel — entrou como carona.`);
    const k = normalizarNome(nome);
    if (vistos.has(k)) { avisos.push(`Linha ${i + 1}: ${nome} repetido — mantida a primeira linha.`); continue; }
    vistos.add(k);
    const lugares = col.lugares !== undefined ? lerNumero(r[col.lugares]) : undefined;
    pessoas.push({
      nome, papel: papel ?? 'carona',
      distrito: (col.distrito !== undefined ? texto(r[col.distrito]) : '') || distritoPadrao,
      distritoInformado: col.distrito !== undefined && texto(r[col.distrito]) !== '',
      cidade: col.cidade !== undefined ? texto(r[col.cidade]) || undefined : undefined,
      lugares: papel === 'motorista' ? Math.min(8, Math.max(0, Math.round(lugares ?? 4))) : undefined,
      ativo: col.ativo !== undefined ? !SIM_NAO_FALSO.has(chave(r[col.ativo])) : true,
      linha: i + 1,
    });
  }
  return { pessoas, avisos };
}

/** Lê a planilha de unidades (modelo). Latitude/longitude são opcionais (dá para marcar no mapa depois). */
export function lerPlanilhaUnidades(linhas: unknown[][], distritoPadrao: string): { unidades: UnidadePlanilha[]; avisos: string[] } {
  const avisos: string[] = [];
  const cab = mapearCabecalho(linhas, {
    nome: ['UNIDADE', 'FILIAL'], cnpj: ['CNPJ'], distrito: ['DISTRITO', 'REGIAO'], cidade: ['CIDADE', 'MUNICIPIO'],
    lat: ['LATITUDE', 'LAT'], lng: ['LONGITUDE', 'LONG', 'LNG', 'LON'],
  });
  if (!cab) return { unidades: [], avisos: ['Não encontrei a coluna “Unidade”. Use a planilha modelo.'] };
  const { col } = cab;
  const unidades: UnidadePlanilha[] = [];
  for (let i = cab.linha + 1; i < linhas.length; i++) {
    const r = linhas[i] ?? [];
    const nome = texto(r[col.nome]);
    if (!nome) continue;
    let lat = col.lat !== undefined ? lerNumero(r[col.lat]) : undefined;
    let lng = col.lng !== undefined ? lerNumero(r[col.lng]) : undefined;
    if ((lat === undefined) !== (lng === undefined)) avisos.push(`Linha ${i + 1}: ${nome} tem só latitude ou só longitude — ficou sem localização.`);
    if (lat !== undefined && lng !== undefined && (Math.abs(lat) > 90 || Math.abs(lng) > 180)) {
      avisos.push(`Linha ${i + 1}: coordenadas inválidas em ${nome} — marque no mapa.`);
      lat = lng = undefined;
    }
    unidades.push({
      nome, linha: i + 1,
      cnpj: col.cnpj !== undefined ? texto(r[col.cnpj]) || undefined : undefined,
      distrito: (col.distrito !== undefined ? texto(r[col.distrito]) : '') || distritoPadrao,
      distritoInformado: col.distrito !== undefined && texto(r[col.distrito]) !== '',
      cidade: col.cidade !== undefined ? texto(r[col.cidade]) || undefined : undefined,
      lat: lat !== undefined && lng !== undefined ? lat : undefined,
      lng: lat !== undefined && lng !== undefined ? lng : undefined,
    });
  }
  return { unidades, avisos };
}

/** Gera e baixa um modelo .xlsx com instruções. */
export async function baixarModelo(tipo: 'equipe' | 'unidades', distrito: string) {
  const xlsx = await import('xlsx');
  const d = distrito || 'Nova Prata';
  const dados = tipo === 'equipe'
    ? [COLUNAS_EQUIPE, ['JOÃO DA SILVA', 'MOTORISTA', d, 'Nova Prata', 4, 'SIM'], ['MARIA SOUZA', 'CARONA', d, 'Veranópolis', '', 'SIM']]
    : [COLUNAS_UNIDADES, ['Copercampos 89-53', '0089-53', d, 'Nova Prata', -28.7836, -51.6102], ['Bocchi 13-07', '0013-07', d, 'Nova Bassano', '', '']];
  const instrucoes = tipo === 'equipe'
    ? [['Como preencher'], ['Uma linha por pessoa. Apague os exemplos.'], ['Papel: MOTORISTA (tem carro) ou CARONA (precisa de carona).'], ['Distrito: igual ao nome usado no sistema (ex.: Nova Prata). Em branco = distrito selecionado na tela.'], ['Cidade de saída: de onde a pessoa sai e para onde volta. O sistema localiza no mapa.'], ['Lugares no carro: só para motoristas. É quantas pessoas ele leva de carona, sem contar ele mesmo (em branco = 4).'], ['Ativo: SIM ou NÃO.']]
    : [['Como preencher'], ['Uma linha por unidade. Apague os exemplos.'], ['CNPJ: o final da filial (ex.: 0089-53) — liga a unidade aos dados da planilha de cargas.'], ['Latitude/Longitude: opcionais. No Google Maps, clique com o botão direito no local e copie os números. Sem elas, marque no mapa do sistema.']];
  const wb = xlsx.utils.book_new();
  const ws = xlsx.utils.aoa_to_sheet(dados);
  ws['!cols'] = dados[0].map(() => ({ wch: 24 }));
  xlsx.utils.book_append_sheet(wb, ws, tipo === 'equipe' ? 'Equipe' : 'Unidades');
  xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet(instrucoes), 'Instruções');
  xlsx.writeFile(wb, tipo === 'equipe' ? 'modelo_equipe.xlsx' : 'modelo_unidades.xlsx');
}

/** Lê a primeira aba de um arquivo de planilha. */
export async function lerPrimeiraAba(f: File): Promise<unknown[][]> {
  const xlsx = await import('xlsx');
  const wb = xlsx.read(await f.arrayBuffer(), { type: 'array' });
  return xlsx.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
}
