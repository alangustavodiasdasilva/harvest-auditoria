export type Linha = Record<string, unknown>;

export type ClasseTeste = 'positiva' | 'negativa' | 'declarada' | 'participante' | 'outro';

export interface Carga {
  id: string;
  data: string;
  horario: string;
  timestamp: number;
  /** Nome + CNPJ entre parênteses (rótulo único da filial). */
  unidade: string;
  filialNome: string;
  filialCnpj: string;
  resultadoTeste: string;
  classe: ClasseTeste;
  documento: string;
  numeroDocumento: number | null;
  auditor: string;
  placa: string;
  produtor: string;
  cnpj: string;
  naoAcompanhada: boolean;
  peso: number;
  pesoAuditado: number;
}

export type TipoEntidade = 'produtor' | 'filial';

export interface Entidade {
  tipo: TipoEntidade;
  nome: string;
  cnpj: string;
  subitems: string[];
  /** O outro lado: produtores de uma filial, ou filiais de um produtor (sem repetição). */
  ligados: Entidade[];
  totalCargas: number;
  pesoTotalEntregue: number;
  declaradas: number;
  testadasPositivas: number;
  testadasNegativas: number;
  pesoDeclaradas: number;
  pesoPositivas: number;
  pesoNegativas: number;
  participantes: number;
  outros: number;
  pesoAuditadoTotal: number;
  detalhesCargas: Carga[];
  horasCount: Record<number, number>;
  horarioPico: string;
}

export interface Alerta {
  tipo: 'TESTAGEM_CONTRADITORIA';
  nivel: 'CRITICO' | 'ALTO' | 'MEDIO';
  produtor: string;
  documentoFinal: string;
  titulo: string;
  descricao: string;
  /** Força do indício e o motivo em uma frase. */
  forca: 'forte' | 'media' | 'fraca';
  motivo: string;
  timestamp: number;
  cargasEnvolvidas: Carga[];
}

export interface Analise {
  arquivo: string;
  produtores: Entidade[];
  filiais: Entidade[];
  cargas: Carga[];
  alertas: Alerta[];
}

export type StatusComparativo =
  | 'OK' | 'DIVERGENTE' | 'POSSÍVEL RATEIO' | 'NÃO ENCONTRADO NA AUDITORIA'
  /** Carga que o auditor viu e que não aparece no acumulado. */
  | 'AUDITADA FORA DO ACUMULADO'
  /** Linha repetida no acumulado, sem carga auditada sobrando para ela. */
  | 'DUPLICADO NO ACUMULADO';

export interface LadoComparativo {
  produtor: string;
  placa: string;
  peso: number;
  teste: string;
  documento: string;
  cnpj?: string;
}

export interface ResultadoComparativo {
  /** Número do romaneio como está na planilha (pode ter letras, barra ou zeros à esquerda). */
  romaneio: string;
  status: StatusComparativo;
  original: LadoComparativo | null;
  acumulado: LadoComparativo;
  divergencias: { produtor: boolean; placa: boolean; peso: boolean; teste: boolean };
  /** Carga auditada que casou com a linha (para abrir o extrato do produtor). */
  carga?: Carga;
  /** Explicação curta quando o status precisa de contexto (rateio, duplicata). */
  observacao?: string;
}

/** O que foi entendido da planilha ao importar. */
export interface Leitura {
  linhas: number;
  cargas: number;
  /** Cada dado esperado e o nome da coluna em que foi achado (null = não encontrado). */
  colunas: { dado: string; coluna: string | null; essencial: boolean }[];
}
