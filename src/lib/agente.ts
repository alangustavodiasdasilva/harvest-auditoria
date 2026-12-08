import type { Alerta, Carga } from './tipos';
import { normalizarTexto } from './planilha';

/**
 * Agente verificador: passa todas as cargas por uma bateria de conferências
 * e devolve os achados. Roda inteiro no navegador — nada é enviado nem salvo.
 */

export type Severidade = 'critica' | 'alta' | 'media' | 'baixa';

export interface Achado {
  id: string;
  severidade: Severidade;
  titulo: string;
  descricao: string;
  recomendacao: string;
  /** Cargas afetadas (vazio quando o problema é da planilha inteira, ex.: coluna ausente). */
  cargas: Carga[];
}

export interface Verificacao {
  id: string;
  titulo: string;
  ok: boolean;
  qtd: number;
}

export interface RelatorioAgente {
  nota: number;
  situacao: 'Confiável' | 'Atenção' | 'Crítica';
  cargasAnalisadas: number;
  cargasComProblema: number;
  verificacoes: Verificacao[];
  achados: Achado[];
}

const ORDEM: Record<Severidade, number> = { critica: 0, alta: 1, media: 2, baixa: 3 };
const PESO: Record<Severidade, number> = { critica: 34, alta: 20, media: 10, baixa: 3 };

const soDigitos = (s: string) => s.replace(/\D/g, '');
const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;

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
 */
export function situacaoDocumento(doc: string): 'ok' | 'ausente' | 'mascarado' | 'invalido' {
  const bruto = doc.trim();
  if (!bruto) return 'ausente';
  if (/[*xX]/.test(bruto)) return 'mascarado';
  const d = soDigitos(bruto);
  if (!d || d.length > 14) return 'invalido';
  if (d.length <= 11 && cpfValido(d.padStart(11, '0'))) return 'ok';
  if (cnpjValido(d.padStart(14, '0'))) return 'ok';
  return 'invalido';
}

/** Placa brasileira: antiga (ABC1234) ou Mercosul (ABC1D23), com ou sem hífen. */
export const placaValida = (p: string) => /^[A-Z]{3}-?\d[A-Z0-9]\d{2}$/.test(p.trim().toUpperCase());

const mediana = (v: number[]) => {
  if (!v.length) return 0;
  const o = [...v].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

interface Regra {
  id: string;
  titulo: string;
  severidade: Severidade;
  /** Quando todas as cargas caem na regra, o problema é a coluna que falta, não cada carga. */
  coluna?: string;
  achar: (cargas: Carga[]) => Carga[];
  descricao: (n: number) => string;
  recomendacao: string;
}

function repetidos<T>(itens: T[], chave: (t: T) => string | null): T[] {
  const grupos = new Map<string, T[]>();
  for (const t of itens) {
    const k = chave(t);
    if (k === null) continue;
    const g = grupos.get(k);
    if (g) g.push(t); else grupos.set(k, [t]);
  }
  return [...grupos.values()].filter(g => g.length > 1).flat();
}

/** Cargas cujo grupo (por `chave`) tem mais de um valor distinto de `valor`. */
function gruposDivergentes(cargas: Carga[], chave: (c: Carga) => string, valor: (c: Carga) => string): Carga[] {
  const grupos = new Map<string, Carga[]>();
  for (const c of cargas) {
    const k = chave(c), v = valor(c);
    if (!k || !v) continue;
    const g = grupos.get(k);
    if (g) g.push(c); else grupos.set(k, [c]);
  }
  return [...grupos.values()].filter(g => new Set(g.map(valor)).size > 1).flat();
}

const semPlaca = (c: Carga) => !c.placa.trim() || c.placa.trim() === '-';
const semDoc = (c: Carga) => !c.documento.trim() || c.documento.trim() === '-';
const hora = (c: Carga) => (c.horario.includes(':') ? parseInt(c.horario, 10) : NaN);

function regras(agora: number): Regra[] {
  return [
    {
      id: 'romaneio-repetido', titulo: 'Romaneio repetido na mesma filial', severidade: 'critica',
      achar: cs => repetidos(cs.filter(c => !semDoc(c)), c => `${c.documento.trim()}|${c.unidade}`),
      descricao: n => `${plural(n, 'carga usa', 'cargas usam')} um número de romaneio que aparece mais de uma vez na mesma filial. Pode ser lançamento em dobro ou rateio sem identificação.`,
      recomendacao: 'Confira os romaneios repetidos: se for lançamento em dobro, o volume está inflado; se for rateio, registre com identificação própria.',
    },
    {
      id: 'placa-simultanea', titulo: 'Mesma placa em filiais diferentes em menos de 30 minutos', severidade: 'alta',
      achar: cs => {
        const porPlaca = new Map<string, Carga[]>();
        for (const c of cs) {
          if (semPlaca(c) || !c.timestamp) continue;
          const k = normalizarTexto(c.placa).replace(/-/g, '');
          const g = porPlaca.get(k);
          if (g) g.push(c); else porPlaca.set(k, [c]);
        }
        const fora = new Set<Carga>();
        for (const g of porPlaca.values()) {
          g.sort((a, b) => a.timestamp - b.timestamp);
          for (let i = 1; i < g.length; i++) {
            if (g[i].unidade !== g[i - 1].unidade && g[i].timestamp - g[i - 1].timestamp < 30 * 60000) { fora.add(g[i - 1]); fora.add(g[i]); }
          }
        }
        return [...fora];
      },
      descricao: n => `${plural(n, 'carga envolve', 'cargas envolvem')} um caminhão registrado em duas filiais com menos de 30 minutos de intervalo, o que dificilmente acontece na prática.`,
      recomendacao: 'Verifique placa, data e horário dessas cargas: uma delas deve estar digitada errada ou atribuída à filial errada.',
    },
    {
      id: 'sem-produtor', titulo: 'Carga sem produtor informado', severidade: 'alta', coluna: 'Produtor',
      achar: cs => cs.filter(c => c.produtor === 'NÃO INFORMADO'),
      descricao: n => `${plural(n, 'carga está', 'cargas estão')} sem o nome do produtor. Elas ficam fora da conferência de testagem contraditória.`,
      recomendacao: 'Preencha o produtor na planilha de origem e importe de novo.',
    },
    {
      id: 'sem-peso', titulo: 'Carga sem peso', severidade: 'alta', coluna: 'Peso líquido',
      achar: cs => cs.filter(c => !(c.peso > 0)),
      descricao: n => `${plural(n, 'carga está', 'cargas estão')} com peso zerado, vazio ou negativo. O volume total fica abaixo do real.`,
      recomendacao: 'Confira o peso líquido dessas cargas no romaneio.',
    },
    {
      id: 'sem-romaneio', titulo: 'Carga sem número de romaneio', severidade: 'alta', coluna: 'Número do documento (romaneio)',
      achar: cs => cs.filter(semDoc),
      descricao: n => `${plural(n, 'carga está', 'cargas estão')} sem número de romaneio. Sem ele a carga não entra no comparativo com o acumulado.`,
      recomendacao: 'Preencha o número do documento na planilha de origem.',
    },
    {
      id: 'teste-nao-acompanhado', titulo: 'Resultado de teste em carga não acompanhada', severidade: 'media',
      achar: cs => cs.filter(c => c.naoAcompanhada && (c.classe === 'positiva' || c.classe === 'negativa')),
      descricao: n => `${plural(n, 'carga marcada', 'cargas marcadas')} como não acompanhada ${n === 1 ? 'tem' : 'têm'} resultado Positiva ou Negativa. O resultado deveria vir de um teste acompanhado.`,
      recomendacao: 'Confirme se a carga foi mesmo acompanhada ou se o resultado foi lançado sem acompanhamento.',
    },
    {
      id: 'peso-atipico', titulo: 'Peso muito fora do padrão', severidade: 'media',
      achar: cs => {
        const pesos = cs.filter(c => c.peso > 0).map(c => c.peso);
        if (pesos.length < 10) return [];
        const m = mediana(pesos);
        return cs.filter(c => c.peso > 0 && (c.peso > m * 3 || c.peso < m / 10));
      },
      descricao: n => `${plural(n, 'carga tem', 'cargas têm')} peso acima de 3 vezes ou abaixo de um décimo do peso típico desta planilha. Costuma ser erro de digitação (vírgula ou zero a mais).`,
      recomendacao: 'Compare o peso dessas cargas com o tíquete de balança.',
    },
    {
      id: 'auditado-maior', titulo: 'Peso auditado maior que o peso da carga', severidade: 'media',
      achar: cs => cs.filter(c => c.peso > 0 && c.pesoAuditado > c.peso + 1),
      descricao: n => `${plural(n, 'carga tem', 'cargas têm')} peso auditado maior que o peso líquido entregue.`,
      recomendacao: 'Confira qual dos dois pesos está errado.',
    },
    {
      id: 'sem-teste', titulo: 'Carga sem resultado de teste', severidade: 'media', coluna: 'Resultado do teste',
      achar: cs => cs.filter(c => c.resultadoTeste === 'Sem Teste'),
      descricao: n => `${plural(n, 'carga está', 'cargas estão')} sem resultado de teste.`,
      recomendacao: 'Verifique se o teste não foi feito ou se só faltou lançar.',
    },
    {
      id: 'teste-desconhecido', titulo: 'Resultado de teste não reconhecido', severidade: 'media',
      achar: cs => cs.filter(c => c.classe === 'outro' && c.resultadoTeste !== 'Sem Teste'),
      descricao: n => `${plural(n, 'carga tem', 'cargas têm')} um resultado que não é Positiva, Negativa, Declarada nem Participante. Elas ficam fora das contagens.`,
      recomendacao: 'Padronize o texto do resultado na planilha de origem.',
    },
    {
      id: 'data-invalida', titulo: 'Data ausente ou inválida', severidade: 'media', coluna: 'Data',
      achar: cs => cs.filter(c => !c.timestamp),
      descricao: n => `${plural(n, 'carga está', 'cargas estão')} sem data legível (esperado dia/mês/ano). Elas não entram na ordem cronológica dos alertas.`,
      recomendacao: 'Corrija o formato da data na planilha de origem.',
    },
    {
      id: 'data-futura', titulo: 'Data no futuro', severidade: 'media',
      achar: cs => cs.filter(c => c.timestamp > agora + 86400000),
      descricao: n => `${plural(n, 'carga tem', 'cargas têm')} data posterior a hoje.`,
      recomendacao: 'Confira o ano e a ordem dia/mês dessas datas.',
    },
    {
      id: 'produtor-docs', titulo: 'Mesmo produtor com CPF/CNPJ diferentes', severidade: 'media',
      achar: cs => gruposDivergentes(cs.filter(c => c.produtor !== 'NÃO INFORMADO'), c => normalizarTexto(c.produtor), c => soDigitos(c.cnpj)),
      descricao: n => `${plural(n, 'carga é', 'cargas são')} de produtores que aparecem com mais de um CPF/CNPJ. Podem ser homônimos ou documento digitado errado.`,
      recomendacao: 'Confirme o documento correto de cada produtor.',
    },
    {
      id: 'doc-nomes', titulo: 'Mesmo CPF/CNPJ com nomes diferentes', severidade: 'media',
      achar: cs => gruposDivergentes(cs.filter(c => situacaoDocumento(c.cnpj) === 'ok'), c => soDigitos(c.cnpj).replace(/^0+/, ''), c => normalizarTexto(c.produtor)),
      descricao: n => `${plural(n, 'carga usa', 'cargas usam')} um CPF/CNPJ que aparece com nomes de produtor diferentes. As cargas do mesmo produtor ficam divididas e a testagem contraditória pode passar despercebida.`,
      recomendacao: 'Padronize o nome do produtor (grafia, abreviações) na planilha de origem.',
    },
    {
      id: 'doc-invalido', titulo: 'CPF/CNPJ do produtor inválido', severidade: 'media',
      achar: cs => cs.filter(c => situacaoDocumento(c.cnpj) === 'invalido'),
      descricao: n => `${plural(n, 'carga tem', 'cargas têm')} CPF/CNPJ que não passa na conferência dos dígitos verificadores.`,
      recomendacao: 'Confira o documento do produtor no cadastro.',
    },
    {
      id: 'sem-placa', titulo: 'Carga sem placa', severidade: 'media', coluna: 'Placa do caminhão',
      achar: cs => cs.filter(semPlaca),
      descricao: n => `${plural(n, 'carga está', 'cargas estão')} sem placa. No comparativo, carga sem placa casa só pelo romaneio.`,
      recomendacao: 'Preencha a placa na planilha de origem.',
    },
    {
      id: 'placa-formato', titulo: 'Placa fora do padrão', severidade: 'baixa',
      achar: cs => cs.filter(c => !semPlaca(c) && !placaValida(c.placa)),
      descricao: n => `${plural(n, 'placa não segue', 'placas não seguem')} o padrão brasileiro (ABC1234 ou ABC1D23).`,
      recomendacao: 'Verifique se houve erro de digitação na placa.',
    },
    {
      id: 'sem-doc-produtor', titulo: 'Produtor sem CPF/CNPJ', severidade: 'baixa', coluna: 'CPF/CNPJ do produtor',
      achar: cs => cs.filter(c => situacaoDocumento(c.cnpj) === 'ausente'),
      descricao: n => `${plural(n, 'carga está', 'cargas estão')} sem CPF/CNPJ do produtor.`,
      recomendacao: 'Inclua o documento para diferenciar produtores com o mesmo nome.',
    },
    {
      id: 'sem-horario', titulo: 'Carga sem horário', severidade: 'baixa', coluna: 'Horário',
      achar: cs => cs.filter(c => !c.horario.includes(':')),
      descricao: n => `${plural(n, 'carga está', 'cargas estão')} sem horário. Elas ficam fora do gráfico por hora e do horário de pico.`,
      recomendacao: 'Preencha o horário no formato HH:MM.',
    },
    {
      id: 'madrugada', titulo: 'Carga registrada de madrugada', severidade: 'baixa',
      achar: cs => cs.filter(c => hora(c) >= 0 && hora(c) < 5),
      descricao: n => `${plural(n, 'carga foi registrada', 'cargas foram registradas')} entre 00h e 05h.`,
      recomendacao: 'Confirme se o recebimento funcionou nesse horário ou se a hora foi lançada errada.',
    },
    {
      id: 'sem-auditor', titulo: 'Carga sem auditor ou código de visita', severidade: 'baixa', coluna: 'Código da visita / auditor',
      achar: cs => cs.filter(c => !c.auditor.trim() || c.auditor === 'Indisponível'),
      descricao: n => `${plural(n, 'carga está', 'cargas estão')} sem identificação de quem auditou.`,
      recomendacao: 'Preencha o código da visita ou o auditor.',
    },
  ];
}

/** Roda todas as conferências e monta o relatório. `agora` existe para os testes. */
export function verificarCargas(cargas: Carga[], alertas: Alerta[] = [], agora = Date.now()): RelatorioAgente {
  const total = cargas.length;
  const achados: Achado[] = [];
  const verificacoes: Verificacao[] = [];

  const contraditorias = [...new Set(alertas.flatMap(a => a.cargasEnvolvidas))];
  verificacoes.push({ id: 'testagem-contraditoria', titulo: 'Testagem contraditória por produtor', ok: alertas.length === 0, qtd: alertas.length });
  if (alertas.length) {
    achados.push({
      id: 'testagem-contraditoria', severidade: 'critica', titulo: 'Testagem contraditória',
      descricao: `${plural(alertas.length, 'produtor tem', 'produtores têm')} carga Negativa junto com Positiva ou Declarada. O detalhe de cada um está na aba Auditoria de Divergências.`,
      recomendacao: 'Abra a aba Auditoria de Divergências e investigue cada produtor.',
      cargas: contraditorias,
    });
  }

  for (const r of total ? regras(agora) : []) {
    const afetadas = r.achar(cargas);
    verificacoes.push({ id: r.id, titulo: r.titulo, ok: afetadas.length === 0, qtd: afetadas.length });
    if (!afetadas.length) continue;
    if (r.coluna && afetadas.length === total) {
      achados.push({
        id: r.id, severidade: 'baixa', titulo: `Coluna não encontrada: ${r.coluna}`,
        descricao: `Nenhuma carga tem esse dado. A coluna provavelmente não existe na planilha ou está com um nome que o sistema não reconhece.`,
        recomendacao: `Confira o cabeçalho da planilha. Sem essa coluna, a conferência "${r.titulo}" não tem como ser feita.`,
        cargas: [],
      });
      continue;
    }
    achados.push({ id: r.id, severidade: r.severidade, titulo: r.titulo, descricao: r.descricao(afetadas.length), recomendacao: r.recomendacao, cargas: afetadas });
  }

  achados.sort((a, b) => ORDEM[a.severidade] - ORDEM[b.severidade] || b.cargas.length - a.cargas.length);

  // nota: cada achado desconta conforme a gravidade e a fatia de cargas atingida
  let desconto = 0;
  for (const a of achados) {
    const fatia = a.cargas.length ? Math.sqrt(Math.min(1, a.cargas.length / total)) : 1;
    desconto += PESO[a.severidade] * fatia;
  }
  const nota = total ? Math.max(0, Math.round(100 - desconto)) : 0;
  const comProblema = new Set(achados.flatMap(a => a.cargas)).size;

  return {
    nota,
    situacao: nota >= 85 ? 'Confiável' : nota >= 60 ? 'Atenção' : 'Crítica',
    cargasAnalisadas: total,
    cargasComProblema: comProblema,
    verificacoes,
    achados,
  };
}

export const ROTULO_SEVERIDADE: Record<Severidade, string> = { critica: 'Crítico', alta: 'Alto', media: 'Médio', baixa: 'Baixo' };
