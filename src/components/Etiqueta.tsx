import type { ClasseTeste, StatusComparativo } from '../lib/tipos';
import { ROTULO_CLASSE } from '../lib/formato';

/** Etiqueta de resultado de teste: cor + forma própria (não depende só da cor). */
export function EtiquetaTeste({ classe, texto }: { classe: ClasseTeste; texto?: string }) {
  return (
    <span className={`etq c-${classe}`} title={texto}>
      <i className={`forma f-${classe}`} aria-hidden="true" />
      <span className="etq-txt">{texto && classe === 'outro' ? texto : ROTULO_CLASSE[classe]}</span>
    </span>
  );
}

const STATUS: Record<StatusComparativo, { cls: string; rotulo: string }> = {
  OK: { cls: 'c-positiva', rotulo: 'Conforme' },
  DIVERGENTE: { cls: 'c-negativa', rotulo: 'Divergente' },
  'POSSÍVEL RATEIO': { cls: 'c-rateio', rotulo: 'Possível rateio' },
  'NÃO ENCONTRADO NA AUDITORIA': { cls: 'c-inconsistente', rotulo: 'Não encontrado' },
};

export function EtiquetaStatus({ status }: { status: StatusComparativo }) {
  const s = STATUS[status];
  return (
    <span className={`etq ${s.cls}`} title={status}>
      <i className="forma" aria-hidden="true" />
      <span className="etq-txt">{s.rotulo}</span>
    </span>
  );
}
