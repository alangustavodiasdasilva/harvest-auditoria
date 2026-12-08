import type { ClasseTeste } from './tipos';

const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
export const num = (n: number) => nf.format(n);

/** "12.345 kg" → toneladas quando passa de 10 t, para caber nos números grandes. */
export function massa(kg: number): { valor: string; un: string } {
  if (Math.abs(kg) >= 10_000) {
    return { valor: new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(kg / 1000), un: 't' };
  }
  return { valor: nf.format(kg), un: 'kg' };
}

export const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : 0);

/** Nome curto da filial (sem o CNPJ entre parênteses). */
export const nomeFilial = (unidade: string) => unidade.split(' (')[0];
export const cnpjFilial = (unidade: string) => (unidade.split(' (')[1] ?? '').replace(')', '');

export const ROTULO_CLASSE: Record<ClasseTeste, string> = {
  positiva: 'Positiva',
  negativa: 'Negativa',
  declarada: 'Declarada',
  participante: 'Participante',
  outro: 'Sem teste',
};
