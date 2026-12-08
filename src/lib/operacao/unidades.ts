/**
 * Cadastro de unidades: casa os rótulos da planilha de rotas, da planilha de cargas e do mapa (KML).
 *
 * Regras de casamento (`casarUnidade`):
 * 1. Rótulo idêntico (normalizado) ao nome ou a um apelido de exatamente uma unidade.
 * 2. Se o rótulo tem final de CNPJ ("89-53", "/0089-53"): unidades com o mesmo final e cuja
 *    primeira palavra significativa seja compatível (prefixo: COPERCAMPO ≈ COPERCAMPOS).
 *    Unidades com final de CNPJ DIFERENTE nunca casam.
 * 3. Senão, semelhança de nome (palavras significativas em comum, tolerando prefixo),
 *    exigindo que a primeira palavra significativa de um apareça no outro.
 * Empate entre unidades diferentes → null (ambíguo).
 */
import { normalizarNome } from './config';
import type { PontoKml } from './kml';
import type { Unidade } from './tipos';

/** Palavras genéricas ignoradas na comparação de nomes. */
const GENERICAS = new Set([
  'LTDA', 'LTD', 'ME', 'EPP', 'SA', 'S', 'A', 'EIRELI', 'CIA',
  'IND', 'INDUSTRIA', 'INDUSTRIAL', 'COM', 'COMERCIO', 'COMERCIAL',
  'CEREAIS', 'CEREALISTA', 'AGROP', 'AGROPECUARIA', 'AGRONEGOCIOS',
  'E', 'DE', 'DA', 'DO', 'DOS', 'DAS', 'EM',
  'FILIAL', 'MATRIZ', 'UNIDADE', 'UNID', 'CNPJ', 'ARMAZEM', 'ARMAZENS', 'ARMAZENAGEM', 'SILO', 'SILOS',
]);

/**
 * Final do CNPJ (filial + dígitos) em 6 dígitos: "0089-53" | "89-53" | "/0001-34" | "12.345.678/0089-53" → "008953".
 * Também aceita CNPJ só com dígitos (14).
 */
export function sufixoCnpj(s: string): string | undefined {
  if (!s) return undefined;
  const t = String(s);
  const cheio = t.match(/(?<!\d)\d{14}(?!\d)/);
  if (cheio) return cheio[0].slice(8);
  let ultimo: RegExpMatchArray | undefined;
  for (const m of t.matchAll(/(?<![\d.])(\d{1,4})\s*-\s*(\d{2})(?!\d)/g)) ultimo = m;
  if (!ultimo) return undefined;
  return ultimo[1].padStart(4, '0') + ultimo[2];
}

/** Palavras significativas (sem genéricas, números ou letras soltas). */
function palavras(s: string): string[] {
  return normalizarNome(s)
    .split(' ')
    .filter((w) => w.length > 1 && !/^\d+$/.test(w) && !GENERICAS.has(w));
}

/** Distância de edição limitada a 1 (uma letra a mais, a menos ou trocada). */
function umaLetraDeDiferenca(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/** Palavras equivalentes: iguais, uma prefixo da outra (≥ 3 letras) ou, com ≥ 5 letras, uma letra de diferença (COPERLATE ≈ COOPERLATE). */
function compativeis(a: string, b: string): boolean {
  if (a === b) return true;
  const [curta, longa] = a.length <= b.length ? [a, b] : [b, a];
  if (curta.length >= 3 && longa.startsWith(curta)) return true;
  return curta.length >= 5 && umaLetraDeDiferenca(a, b);
}

/** Semelhança (Dice) entre conjuntos de palavras, com tolerância a prefixo. */
function semelhanca(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const usadas = new Set<number>();
  let iguais = 0;
  for (const w of a) {
    const k = b.findIndex((x, i) => !usadas.has(i) && compativeis(w, x));
    if (k >= 0) {
      usadas.add(k);
      iguais++;
    }
  }
  return (2 * iguais) / (a.length + b.length);
}

/** A primeira palavra significativa de um aparece no outro (nos dois sentidos). */
function primeiraCompativel(a: string[], b: string[]): boolean {
  if (!a.length || !b.length) return false;
  return b.some((x) => compativeis(a[0], x)) || a.some((x) => compativeis(b[0], x));
}

function textosDa(u: Unidade): string[] {
  return [u.nome, ...u.apelidos];
}

function sufixosDa(u: Unidade): Set<string> {
  const s = new Set<string>();
  if (u.cnpjSufixo) s.add(u.cnpjSufixo);
  for (const t of textosDa(u)) {
    const x = sufixoCnpj(t);
    if (x) s.add(x);
  }
  return s;
}

/** Remove o final de CNPJ e o que vem depois de "/" para comparar só nomes. */
function semCnpj(s: string): string {
  return s.replace(/(?<![\d.])\d{1,4}\s*-\s*\d{2}(?!\d)/g, ' ').replace(/\d{2}\.?\d{3}\.?\d{3}\/?/g, ' ');
}

function unico(us: Unidade[]): Unidade | null {
  const ids = new Set(us.map((u) => u.id));
  return ids.size === 1 ? us[0] : null;
}

/** Encontra a unidade de um rótulo; null se não achar ou se for ambíguo. */
export function casarUnidade(rotulo: string, unidades: Unidade[]): Unidade | null {
  const norm = normalizarNome(rotulo ?? '');
  if (!norm || !unidades.length) return null;

  // 1. Idêntico a nome/apelido.
  const identicos = unidades.filter((u) => textosDa(u).some((t) => normalizarNome(t) === norm));
  if (identicos.length) return unico(identicos);

  const suf = sufixoCnpj(rotulo);
  const pr = palavras(semCnpj(rotulo));

  // 2. Pelo final do CNPJ.
  if (suf) {
    const mesmos = unidades.filter((u) => sufixosDa(u).has(suf));
    if (mesmos.length) {
      if (!pr.length) return unico(mesmos);
      const compat = mesmos.filter((u) => textosDa(u).some((t) => primeiraCompativel(pr, palavras(semCnpj(t)))));
      if (compat.length) return unico(compat);
    }
  }

  // 3. Pelo nome (descarta unidades com final de CNPJ conhecido e diferente).
  if (!pr.length) return null;
  let melhor = 0;
  let empatados: Unidade[] = [];
  for (const u of unidades) {
    if (suf) {
      const s = sufixosDa(u);
      if (s.size && !s.has(suf)) continue;
    }
    let nota = 0;
    for (const t of textosDa(u)) {
      const pt = palavras(semCnpj(t));
      if (!primeiraCompativel(pr, pt)) continue;
      nota = Math.max(nota, semelhanca(pr, pt));
    }
    if (nota <= 0) continue;
    if (nota > melhor + 1e-9) {
      melhor = nota;
      empatados = [u];
    } else if (Math.abs(nota - melhor) <= 1e-9) {
      empatados.push(u);
    }
  }
  return empatados.length ? unico(empatados) : null;
}

/** Identificador estável a partir do nome: "Copercampos 89-53" → "u-copercampos-89-53". */
export function idUnidade(nome: string, usados?: Set<string>): string {
  const base = `u-${normalizarNome(nome).toLowerCase().replace(/ /g, '-') || 'sem-nome'}`;
  if (!usados) return base;
  let id = base;
  for (let k = 2; usados.has(id); k++) id = `${base}-${k}`;
  usados.add(id);
  return id;
}

function adicionarApelido(u: Unidade, apelido: string): void {
  const a = apelido.replace(/\s+/g, ' ').trim();
  const n = normalizarNome(a);
  if (!n || normalizarNome(u.nome) === n || u.apelidos.some((x) => normalizarNome(x) === n)) return;
  u.apelidos.push(a);
}

function definirSufixo(u: Unidade, suf: string | undefined): void {
  if (suf && !u.cnpjSufixo) u.cnpjSufixo = suf;
}

/** Existente que corresponde ao marcador do mapa (nome/apelido idêntico, ou mesmo CNPJ e mesma primeira palavra). */
function acharExistente(p: PontoKml, nome: string, suf: string | undefined, livres: Unidade[]): Unidade | null {
  const n = normalizarNome(nome);
  const iguais = livres.filter((u) => textosDa(u).some((t) => normalizarNome(t) === n));
  if (iguais.length === 1) return iguais[0];
  if (iguais.length > 1) {
    const mesmaPasta = iguais.filter((u) => u.distrito === (p.pasta ?? 'Sem distrito'));
    return mesmaPasta.length === 1 ? mesmaPasta[0] : null;
  }
  if (suf) return casarUnidade(nome, livres.filter((u) => sufixosDa(u).has(suf)));
  return null;
}

/**
 * Monta o cadastro de unidades:
 * - uma unidade por marcador do mapa (distrito = pasta ?? "Sem distrito");
 * - unidades `existentes` que casam mantêm id, nome, cidade e apelidos (local e distrito vêm do mapa,
 *   exceto se o mapa não tiver pasta); existentes sem marcador correspondente são mantidas como estão;
 * - filiais da planilha de cargas viram apelidos (e fornecem o final de CNPJ) das unidades que casam;
 * - rótulos da escala viram apelidos; os que não casam viram unidades sem local, listadas em `semLocal`.
 */
export function montarUnidades(p: {
  pontos: PontoKml[];
  rotulosEscala: string[];
  filiais: { nome: string; cnpj: string }[];
  existentes?: Unidade[];
}): { unidades: Unidade[]; semLocal: string[] } {
  const existentes = (p.existentes ?? []).map((u) => ({ ...u, apelidos: [...u.apelidos] }));
  const usados = new Set(existentes.map((u) => u.id));
  const livres = [...existentes];
  const unidades: Unidade[] = [];

  for (const pt of p.pontos) {
    const nome = pt.nome.replace(/\s+/g, ' ').trim();
    const suf = sufixoCnpj(nome) ?? (pt.descricao ? sufixoCnpj(pt.descricao) : undefined);
    const ex = acharExistente(pt, nome, suf, livres);
    if (ex) {
      livres.splice(livres.indexOf(ex), 1);
      ex.local = { ...pt.local };
      if (pt.pasta) ex.distrito = pt.pasta;
      definirSufixo(ex, suf);
      adicionarApelido(ex, nome);
      unidades.push(ex);
    } else {
      const u: Unidade = { id: idUnidade(nome, usados), nome, distrito: pt.pasta ?? 'Sem distrito', local: { ...pt.local }, apelidos: [] };
      if (suf) u.cnpjSufixo = suf;
      unidades.push(u);
    }
  }
  // Existentes que não estão no mapa continuam no cadastro (não se perde edição do usuário).
  unidades.push(...livres);

  for (const f of p.filiais) {
    const suf = sufixoCnpj(f.cnpj);
    const rotulo = suf ? `${f.nome} ${suf.slice(0, 4)}-${suf.slice(4)}` : f.nome;
    const u = casarUnidade(rotulo, unidades);
    if (!u) continue;
    definirSufixo(u, suf);
    adicionarApelido(u, f.nome);
  }

  const semLocal: string[] = [];
  const vistos = new Set<string>();
  for (const bruto of p.rotulosEscala) {
    const rotulo = bruto.replace(/\s+/g, ' ').trim();
    const n = normalizarNome(rotulo);
    if (!n || vistos.has(n)) continue;
    vistos.add(n);
    let u = casarUnidade(rotulo, unidades);
    if (u) {
      adicionarApelido(u, rotulo);
      definirSufixo(u, sufixoCnpj(rotulo));
    } else {
      u = { id: idUnidade(rotulo, usados), nome: rotulo, distrito: 'Sem distrito', apelidos: [] };
      definirSufixo(u, sufixoCnpj(rotulo));
      unidades.push(u);
    }
    if (!u.local) semLocal.push(rotulo);
  }
  return { unidades, semLocal };
}

/**
 * Procura a MESMA unidade no cadastro, sem semelhança aproximada: nome (ou apelido) idêntico depois de
 * normalizar, ou mesmo final de CNPJ com nome compatível. Usado ao importar a planilha de unidades e ao
 * cadastrar à mão, onde "Unidade 1" e "Unidade 2" são unidades diferentes.
 */
export function acharUnidadeExata(nome: string, cnpj: string | undefined, unidades: Unidade[]): Unidade | null {
  const alvo = normalizarNome(nome);
  const igual = unidades.find(u => [u.nome, ...u.apelidos].some(n => normalizarNome(n) === alvo));
  if (igual) return igual;
  const sufixo = cnpj ? sufixoCnpj(cnpj) : undefined;
  if (!sufixo) return null;
  const mesmoCnpj = unidades.filter(u => u.cnpjSufixo === sufixo);
  return mesmoCnpj.find(u => casarUnidade(`${nome} ${cnpj}`, [u])) ?? null;
}
