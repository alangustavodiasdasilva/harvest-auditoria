import type { Entidade } from './tipos';

export function temContradicao(e: Entidade) {
  return e.testadasNegativas > 0 && (e.testadasPositivas > 0 || e.declaradas > 0);
}

export interface Totais {
  cargas: number; peso: number; pesoAuditado: number;
  declaradas: number; positivas: number; negativas: number; participantes: number; outros: number;
  pesoDeclaradas: number; pesoPositivas: number; pesoNegativas: number;
}

export function somarTotais(lista: Entidade[]): Totais {
  const t: Totais = { cargas: 0, peso: 0, pesoAuditado: 0, declaradas: 0, positivas: 0, negativas: 0, participantes: 0, outros: 0, pesoDeclaradas: 0, pesoPositivas: 0, pesoNegativas: 0 };
  for (const e of lista) {
    t.cargas += e.totalCargas; t.peso += e.pesoTotalEntregue; t.pesoAuditado += e.pesoAuditadoTotal;
    t.declaradas += e.declaradas; t.positivas += e.testadasPositivas; t.negativas += e.testadasNegativas;
    t.participantes += e.participantes; t.outros += e.outros;
    t.pesoDeclaradas += e.pesoDeclaradas; t.pesoPositivas += e.pesoPositivas; t.pesoNegativas += e.pesoNegativas;
  }
  return t;
}
