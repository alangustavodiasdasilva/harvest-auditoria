/**
 * LGPD: a planilha de cargas traz dados de produtores (nome, CPF/CNPJ) e NÃO é gravada em lugar nenhum.
 * Ela existe só na memória da aba e some ao fechar ou recarregar a página.
 *
 * Versões anteriores guardavam a última planilha no IndexedDB do navegador; esta função apaga esse banco
 * em quem já usou o sistema.
 */
const BANCO_ANTIGO = 'harvest-auditoria';

export function apagarDadosAntigos(): void {
  try { indexedDB.deleteDatabase(BANCO_ANTIGO); } catch { /* navegador sem IndexedDB */ }
}
