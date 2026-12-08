/** Conferência de CPF, CNPJ e placa (sem dependências, usada na leitura e no agente). */

/** Confere os dígitos verificadores de um CPF (11 dígitos). */
export function cpfValido(d: string): boolean {
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/** Confere os dígitos verificadores de um CNPJ (14 dígitos). */
export function cnpjValido(d: string): boolean {
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number) => {
    let soma = 0, peso = n - 7;
    for (let i = 0; i < n; i++) { soma += Number(d[i]) * peso; peso = peso === 2 ? 9 : peso - 1; }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

/**
 * Documento do produtor: 'ok', 'ausente', 'mascarado' (tem * ou x, não dá para conferir) ou 'invalido'.
 * O Excel costuma cortar zeros à esquerda, então completa até 11 (CPF) ou 14 (CNPJ) dígitos.
 * Textos sem nenhum número ("-", "ISENTO", "Não informado") contam como ausente.
 */
export function situacaoDocumento(doc: string): 'ok' | 'ausente' | 'mascarado' | 'invalido' {
  const bruto = doc.trim();
  if (!bruto) return 'ausente';
  if (/\d/.test(bruto) && /[*xX]/.test(bruto)) return 'mascarado';
  const d = bruto.replace(/\D/g, '');
  if (!d) return 'ausente';
  if (d.length > 14) return 'invalido';
  if (d.length <= 11 && cpfValido(d.padStart(11, '0'))) return 'ok';
  if (cnpjValido(d.padStart(14, '0'))) return 'ok';
  return 'invalido';
}

/** Placa brasileira: antiga (ABC1234) ou Mercosul (ABC1D23), com hífen ou espaço. */
export const placaValida = (p: string) => /^[A-Z]{3}[- ]?\d[A-Z0-9]\d{2}$/.test(p.trim().toUpperCase());
