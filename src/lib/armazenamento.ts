import type { Carga } from './tipos';

/** Guarda a última planilha analisada no IndexedDB do navegador (fica só neste computador). */
const BANCO = 'harvest-auditoria';
const TABELA = 'sessao';
const CHAVE = 'ultima';

export interface SessaoSalva {
  arquivo: string;
  importadoEm: number;
  cargas: Carga[];
}

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const req = indexedDB.open(BANCO, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(TABELA);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => erro(req.error);
  });
}

async function operar<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((ok, erro) => {
      const req = fn(db.transaction(TABELA, modo).objectStore(TABELA));
      req.onsuccess = () => ok(req.result as T);
      req.onerror = () => erro(req.error);
    });
  } finally {
    db.close();
  }
}

export const salvarSessao = (s: SessaoSalva) => operar<void>('readwrite', st => st.put(s, CHAVE)).catch(() => undefined);
export const carregarSessao = () => operar<SessaoSalva | undefined>('readonly', st => st.get(CHAVE)).catch(() => undefined);
export const apagarSessao = () => operar<void>('readwrite', st => st.delete(CHAVE)).catch(() => undefined);
