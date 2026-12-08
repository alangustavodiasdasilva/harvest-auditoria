/** Busca tolerante: ignora acento, caixa, espaços sobrando e pontuação de placa e documento. */

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const texto = (s: string) => semAcento(s).replace(/\s+/g, ' ').trim();
const soAlfanum = (s: string) => semAcento(s).replace(/[^A-Z0-9]/g, '');

/**
 * Diz se o termo aparece em algum dos campos.
 * - "joao" acha "JOÃO"; "abc1234" acha "ABC-1234"; "#20000" acha o romaneio 20000.
 * - CPF/CNPJ só é comparado por dígitos quando o termo é só número e pontuação
 *   (assim a placa "IAB1234" não casa com um CPF que contém 1234).
 */
export function casa(termo: string, campos: (string | undefined | null)[], documentos: (string | undefined | null)[] = []): boolean {
  const t = texto(termo.replace(/^#/, ''));
  if (!t) return true;
  const compacto = soAlfanum(t);
  for (const c of campos) {
    if (!c) continue;
    if (texto(c).includes(t)) return true;
    if (compacto.length >= 3 && soAlfanum(c).includes(compacto)) return true;
  }
  if (/^[\d.\-/\s]+$/.test(termo.trim())) {
    const digitos = termo.replace(/\D/g, '');
    if (digitos) for (const d of documentos) if (d && d.replace(/\D/g, '').includes(digitos)) return true;
  } else {
    for (const d of documentos) if (d && texto(d).includes(t)) return true;
  }
  return false;
}
