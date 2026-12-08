import type { Alerta, Carga } from './tipos';
import { cnpjValido, cpfValido, placaValida, situacaoDocumento } from './documento';
import { chaveRomaneio, normalizarTexto } from './planilha';

export { cnpjValido, cpfValido, placaValida, situacaoDocumento };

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
  /** 'indicio' pede investigação; 'planilha' é falha de preenchimento ou algo que atinge quase tudo. */
  grupo: 'indicio' | 'planilha';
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
/** Regras que apontam falha de preenchimento da planilha, não um indício a investigar. */
const PREENCHIMENTO = new Set(['sem-produtor', 'sem-romaneio', 'sem-teste', 'teste-desconhecido', 'data-invalida', 'doc-invalido', 'sem-placa', 'placa-formato', 'sem-doc-produtor', 'sem-horario', 'sem-auditor', 'produtor-docs', 'doc-nomes', 'rateio']);
const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;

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
  /** n = cargas afetadas; todas = a planilha inteira, para dar contexto (ex.: o peso típico). */
  descricao: (n: number, todas: Carga[]) => string;
  recomendacao: string;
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
const chavePlaca = (c: Carga) => normalizarTexto(c.placa).replace(/[^A-Z0-9]/g, '');
const chaveProd = (c: Carga) => normalizarTexto(c.produtor).replace(/\s+/g, ' ');
const temHora = (c: Carga) => c.timestamp > 0 && c.horario.includes(':');
const DIA = 86400000;

/** Grupos de cargas com o mesmo romaneio na mesma filial (só os que têm mais de uma). */
function gruposDeRomaneio(cs: Carga[]): Carga[][] {
  const grupos = new Map<string, Carga[]>();
  for (const c of cs) {
    const k = chaveRomaneio(c.documento);
    if (!k) continue;
    const chave = `${k}|${c.unidade}`;
    const g = grupos.get(chave);
    if (g) g.push(c); else grupos.set(chave, [c]);
  }
  return [...grupos.values()].filter(g => g.length > 1);
}
/** Rateio: mesmo caminhão, mesmo dia, produtores todos diferentes. */
const ehRateio = (g: Carga[]) =>
  new Set(g.map(chavePlaca)).size === 1 && new Set(g.map(c => c.data)).size === 1 && new Set(g.map(chaveProd)).size === g.length;

/** Cargas das filiais em que a taxa de `alvo` (entre as `base`) passa muito da taxa geral. */
function filiaisForaDaCurva(cs: Carga[], base: (c: Carga) => boolean, alvo: (c: Carga) => boolean, minimo: number, pontos: number): Carga[] {
  const todas = cs.filter(base);
  const geral = todas.length ? todas.filter(alvo).length / todas.length : 0;
  const porFilial = new Map<string, Carga[]>();
  for (const c of todas) { const g = porFilial.get(c.unidade); if (g) g.push(c); else porFilial.set(c.unidade, [c]); }
  if (porFilial.size < 2) return [];
  const fora: Carga[] = [];
  for (const g of porFilial.values()) {
    const marcadas = g.filter(alvo), taxa = marcadas.length / g.length;
    if (g.length >= minimo && taxa > geral * 2 && taxa - geral > pontos) fora.push(...marcadas);
  }
  return fora;
}

const hora = (c: Carga) => (c.horario.includes(':') ? parseInt(c.horario, 10) : NaN);

function regras(agora: number): Regra[] {
  return [
    {
      id: 'resultado-diferente-mesma-carga', titulo: 'Mesma carga com resultados de teste opostos', severidade: 'critica',
      achar: cs => gruposDeRomaneio(cs).filter(g => {
        const porPlaca = new Map<string, Set<string>>();
        for (const c of g) {
          const lado = c.classe === 'negativa' ? 'neg' : c.classe === 'positiva' || c.classe === 'declarada' ? 'pos' : '';
          if (!lado) continue;
          const k = chavePlaca(c);
          if (!porPlaca.has(k)) porPlaca.set(k, new Set());
          porPlaca.get(k)!.add(lado);
        }
        return [...porPlaca.values()].some(s => s.size > 1);
      }).flat(),
      descricao: n => `${plural(n, 'carga pertence', 'cargas pertencem')} a romaneios em que o mesmo caminhão aparece como Negativa para um lançamento e Positiva ou Declarada para outro. Um caminhão tem uma amostra só.`,
      recomendacao: 'Confira o laudo do teste desse romaneio: um dos lançamentos está com o resultado errado.',
    },
    {
      id: 'romaneio-repetido', titulo: 'Romaneio repetido na mesma filial', severidade: 'critica',
      achar: cs => gruposDeRomaneio(cs).filter(g => !ehRateio(g)).flat(),
      descricao: n => `${plural(n, 'carga usa', 'cargas usam')} um número de romaneio que aparece mais de uma vez na mesma filial, com o mesmo produtor ou com placa ou data diferentes. Parece lançamento em dobro.`,
      recomendacao: 'Confira os romaneios repetidos: se for lançamento em dobro, o volume está inflado.',
    },
    {
      id: 'placa-peso-repetidos', titulo: 'Mesma placa e mesmo peso em romaneios diferentes', severidade: 'alta',
      achar: cs => {
        const grupos = new Map<string, Carga[]>();
        for (const c of cs) {
          if (semPlaca(c) || !(c.peso > 0) || semDoc(c)) continue;
          const k = `${chavePlaca(c)}|${c.peso}`;
          const g = grupos.get(k);
          if (g) g.push(c); else grupos.set(k, [c]);
        }
        return [...grupos.values()].filter(g => new Set(g.map(c => chaveRomaneio(c.documento))).size > 1).flat();
      },
      descricao: n => `${plural(n, 'carga repete', 'cargas repetem')} exatamente o mesmo peso, na mesma placa, com outro número de romaneio. Peso de balança dificilmente se repete ao quilo.`,
      recomendacao: 'Verifique se a mesma carga foi lançada duas vezes com romaneios diferentes.',
    },
    {
      id: 'negativa-nao-acompanhada', titulo: 'Carga Negativa não acompanhada', severidade: 'alta',
      achar: cs => cs.filter(c => c.naoAcompanhada && c.classe === 'negativa'),
      descricao: n => `${plural(n, 'carga Negativa está marcada', 'cargas Negativas estão marcadas')} como não acompanhada. É o resultado que mais pesa na auditoria, lançado sem acompanhamento.`,
      recomendacao: 'Confirme com a filial como o resultado Negativa foi obtido sem acompanhamento.',
    },
    {
      id: 'placa-simultanea', titulo: 'Mesma placa em filiais diferentes em menos de 30 minutos', severidade: 'alta',
      achar: cs => {
        const porPlaca = new Map<string, Carga[]>();
        for (const c of cs) {
          // sem horário não dá para afirmar que foi em menos de 30 minutos
          if (semPlaca(c) || !temHora(c)) continue;
          const k = chavePlaca(c);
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
      achar: cs => cs.filter(c => c.naoAcompanhada && c.classe === 'positiva'),
      descricao: n => `${plural(n, 'carga marcada', 'cargas marcadas')} como não acompanhada ${n === 1 ? 'tem' : 'têm'} resultado Positiva. O resultado deveria vir de um teste acompanhado.`,
      recomendacao: 'Confirme se a carga foi mesmo acompanhada ou se o resultado foi lançado sem acompanhamento.',
    },
    {
      id: 'peso-atipico', titulo: 'Peso muito fora do padrão', severidade: 'media',
      achar: cs => {
        const pesos = cs.filter(c => c.peso > 0).map(c => c.peso);
        if (pesos.length < 10) return [];
        const m = mediana(pesos);
        // limites largos para não acusar frota mista (toco e bitrem na mesma planilha)
        return cs.filter(c => c.peso > 0 && (c.peso > Math.max(m * 3, 65000) || c.peso < Math.min(m / 10, 500)));
      },
      descricao: (n, todas) => {
        const kg = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(v);
        const tipico = mediana(todas.filter(c => c.peso > 0).map(c => c.peso));
        return `${plural(n, 'carga tem', 'cargas têm')} peso muito diferente do normal desta planilha, que fica em torno de ${kg(tipico)} kg por carga. Entra aqui quem passa de ${kg(Math.max(tipico * 3, 65000))} kg ou fica abaixo de ${kg(Math.min(tipico / 10, 500))} kg. Costuma ser erro de digitação (vírgula ou zero a mais).`;
      },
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
      id: 'data-fora-do-periodo', titulo: 'Data muito fora do período da planilha', severidade: 'media',
      achar: cs => {
        const ts = cs.filter(c => c.timestamp > 0).map(c => c.timestamp);
        if (ts.length < 10) return [];
        const m = mediana(ts);
        return cs.filter(c => c.timestamp > 0 && c.timestamp <= agora + DIA && Math.abs(c.timestamp - m) > 180 * DIA);
      },
      descricao: n => `${plural(n, 'carga tem', 'cargas têm')} data a mais de 6 meses do restante da planilha. Costuma ser ano digitado errado.`,
      recomendacao: 'Confira o ano dessas datas.',
    },
    {
      id: 'placa-rapida', titulo: 'Mesma placa na mesma filial em menos de 20 minutos', severidade: 'media',
      achar: cs => {
        const grupos = new Map<string, Carga[]>();
        for (const c of cs) {
          if (semPlaca(c) || !temHora(c)) continue;
          const k = `${c.unidade}|${chavePlaca(c)}`;
          const g = grupos.get(k);
          if (g) g.push(c); else grupos.set(k, [c]);
        }
        const fora = new Set<Carga>();
        for (const g of grupos.values()) {
          g.sort((a, b) => a.timestamp - b.timestamp);
          for (let i = 1; i < g.length; i++) {
            const a = g[i - 1], b = g[i];
            // romaneio igual é rateio da mesma carga; aqui interessa romaneio diferente
            if (chaveRomaneio(a.documento) !== chaveRomaneio(b.documento) && b.timestamp - a.timestamp < 20 * 60000) { fora.add(a); fora.add(b); }
          }
        }
        return [...fora];
      },
      descricao: n => `${plural(n, 'carga envolve', 'cargas envolvem')} o mesmo caminhão com dois romaneios na mesma filial em menos de 20 minutos. Não dá tempo de descarregar e voltar carregado.`,
      recomendacao: 'Verifique o horário e a placa: pode ser placa trocada ou carga lançada duas vezes.',
    },
    {
      id: 'filial-nao-acompanhadas', titulo: 'Filial com muitas cargas não acompanhadas', severidade: 'media',
      achar: cs => filiaisForaDaCurva(cs, () => true, c => c.naoAcompanhada, 20, 0.3),
      descricao: n => `${plural(n, 'carga não acompanhada está', 'cargas não acompanhadas estão')} em filiais onde a taxa de não acompanhamento passa de 30 pontos acima e do dobro da média das filiais.`,
      recomendacao: 'Veja por que a auditoria não está acompanhando as cargas nessas filiais.',
    },
    {
      id: 'filial-negativas', titulo: 'Filial com taxa de Negativas muito acima das outras', severidade: 'media',
      achar: cs => filiaisForaDaCurva(cs, c => c.classe === 'positiva' || c.classe === 'negativa', c => c.classe === 'negativa', 30, 0.2),
      descricao: n => `${plural(n, 'carga Negativa está', 'cargas Negativas estão')} em filiais com taxa de Negativas mais de 20 pontos acima e mais que o dobro da média. É um indício para investigar; diferença regional é possível.`,
      recomendacao: 'Compare o procedimento de teste dessas filiais com o das demais.',
    },
    {
      id: 'data-futura', titulo: 'Data no futuro', severidade: 'media',
      achar: cs => cs.filter(c => c.timestamp > agora + 86400000),
      descricao: n => `${plural(n, 'carga tem', 'cargas têm')} data posterior a hoje.`,
      recomendacao: 'Confira o ano e a ordem dia/mês dessas datas.',
    },
    {
      id: 'produtor-docs', titulo: 'Mesmo produtor com CPF/CNPJ diferentes', severidade: 'media',
      // documento mascarado não entra, e zero à esquerda cortado pelo Excel não conta como diferença
      achar: cs => gruposDivergentes(cs.filter(c => c.produtor !== 'NÃO INFORMADO'), chaveProd, c => (situacaoDocumento(c.cnpj) === 'mascarado' ? '' : soDigitos(c.cnpj).replace(/^0+/, ''))),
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
      id: 'rateio', titulo: 'Romaneio dividido entre produtores (rateio)', severidade: 'baixa',
      achar: cs => gruposDeRomaneio(cs).filter(ehRateio).flat(),
      descricao: n => `${plural(n, 'carga divide', 'cargas dividem')} o mesmo romaneio, placa e data entre produtores diferentes. É o padrão de rateio; fica aqui só para conferência.`,
      recomendacao: 'Confirme que a soma dos pesos fecha com o tíquete de balança.',
    },
    {
      id: 'peso-redondo', titulo: 'Muitos pesos redondos na mesma filial', severidade: 'baixa',
      achar: cs => {
        const porFilial = new Map<string, Carga[]>();
        for (const c of cs) { if (!(c.peso > 0)) continue; const g = porFilial.get(c.unidade); if (g) g.push(c); else porFilial.set(c.unidade, [c]); }
        const fora: Carga[] = [];
        for (const g of porFilial.values()) {
          const redondos = g.filter(c => c.peso % 1000 === 0);
          if (g.length >= 20 && redondos.length >= 5 && redondos.length / g.length > 0.1) fora.push(...redondos);
        }
        return fora;
      },
      descricao: n => `${plural(n, 'carga tem', 'cargas têm')} peso em milhar exato (ex.: 30.000 kg) em filiais onde isso passa de 10% das cargas. Balança raramente dá peso redondo; pode ser estimativa ou digitação.`,
      recomendacao: 'Confira esses pesos com o tíquete de balança.',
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
      cargas: contraditorias, grupo: 'indicio',
    });
  }

  for (const r of total ? regras(agora) : []) {
    const afetadas = r.achar(cargas);
    verificacoes.push({ id: r.id, titulo: r.titulo, ok: afetadas.length === 0, qtd: afetadas.length });
    if (!afetadas.length) continue;
    if (r.coluna && afetadas.length === total) {
      achados.push({
        // peso, teste, produtor e romaneio são essenciais: sem eles a planilha não é confiável
        id: r.id, severidade: ['sem-peso', 'sem-teste', 'sem-produtor', 'sem-romaneio'].includes(r.id) ? r.severidade : 'baixa', titulo: `Coluna não encontrada: ${r.coluna}`,
        descricao: `Nenhuma carga tem esse dado. A coluna provavelmente não existe na planilha ou está com um nome que o sistema não reconhece.`,
        recomendacao: `Confira o cabeçalho da planilha. Sem essa coluna, a conferência "${r.titulo}" não tem como ser feita.`,
        cargas: [], grupo: 'planilha',
      });
      continue;
    }
    // falha de preenchimento, ou algo que pega mais da metade das cargas, não é indício de uma carga específica
    const grupo = PREENCHIMENTO.has(r.id) || afetadas.length > total / 2 ? 'planilha' : 'indicio';
    achados.push({ id: r.id, severidade: r.severidade, titulo: r.titulo, descricao: r.descricao(afetadas.length, cargas), recomendacao: r.recomendacao, cargas: afetadas, grupo });
  }

  achados.sort((a, b) => ORDEM[a.severidade] - ORDEM[b.severidade] || b.cargas.length - a.cargas.length);

  // nota: cada achado desconta conforme a gravidade e a fatia de cargas atingida
  let desconto = 0;
  for (const a of achados) {
    const fatia = a.cargas.length ? Math.sqrt(Math.min(1, a.cargas.length / total)) : 1;
    desconto += PESO[a.severidade] * fatia;
  }
  // com achado crítico a planilha nunca sai como "Confiável"; com achado alto, no máximo 84
  const teto = achados.some(a => a.severidade === 'critica') ? 59 : achados.some(a => a.severidade === 'alta') ? 84 : 100;
  const nota = total ? Math.min(teto, Math.max(0, Math.round(100 - desconto))) : 0;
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
