/**
 * Módulo de operação: unidades no mapa, equipe, escala (módulos de 4h/8h) e rotas de carona.
 * Contrato compartilhado entre importação, geração de escala, planejamento de rotas e interface.
 *
 * Tudo é separado por DISTRITO: cada unidade e cada auditor pertencem a um distrito
 * (ex.: "Nova Prata"). Escala e rotas são montadas sempre para um distrito por vez.
 *
 * Convenções:
 * - Horários são minutos desde 00:00 (ex.: 07:00 = 420, 17:30 = 1050).
 * - Dias da semana: 0 = domingo … 6 = sábado (mesma ordem da planilha de rotas).
 * - Coordenadas em graus decimais (WGS84).
 */

export interface Ponto { lat: number; lng: number }

export type Dia = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const DIAS: readonly string[] = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** Unidade (filial/armazém) onde o auditor trabalha. */
export interface Unidade {
  id: string;
  /** Nome curto exibido, ex.: "Copercampos 89-53". */
  nome: string;
  /** Final do CNPJ normalizado em 6 dígitos sem pontuação quando conhecido, ex.: "008953" (de 0089-53 / 89-53). */
  cnpjSufixo?: string;
  /** Distrito ao qual a unidade pertence (no KML do My Maps costuma ser o nome da camada/pasta). */
  distrito: string;
  cidade?: string;
  local?: Ponto;
  /** Outras grafias encontradas (planilha de rotas, KML, planilha de cargas). */
  apelidos: string[];
}

export type Papel = 'motorista' | 'carona';

export interface Auditor {
  id: string;
  nome: string;
  papel: Papel;
  /** Distrito em que trabalha. */
  distrito: string;
  /** Cidade de onde sai e para onde volta. */
  cidade?: string;
  casa?: Ponto;
  /** Lugares livres no carro (só motoristas). Padrão 4. */
  lugares?: number;
  ativo: boolean;
}

/** Tipos de módulo. */
export type TipoModulo = '8h' | '4h-manha' | '4h-noite';

export interface ConfigModulo {
  tipo: TipoModulo;
  rotulo: string;
  horas: 4 | 8;
  entrada: number;
  saida: number;
  /** Pausa de almoço dentro do módulo (só 8h). Durante a pausa o motorista pode buscar/levar pessoas. */
  almoco?: { inicio: number; fim: number };
}

/** Uma pessoa alocada em uma unidade num dia. */
export interface Turno {
  id: string;
  dia: Dia;
  auditorId: string;
  unidadeId: string;
  horas: 4 | 8;
  entrada: number;
  saida: number;
  almoco?: { inicio: number; fim: number };
}

/** Demanda: quantos módulos de cada tipo uma unidade precisa num dia. */
export interface Demanda {
  dia: Dia;
  unidadeId: string;
  tipo: TipoModulo;
  quantidade: number;
}

export interface Escala {
  distrito: string;
  semana: string;
  turnos: Turno[];
  /** Folgas explícitas (X na planilha). */
  folgas: { dia: Dia; auditorId: string }[];
}

/** Parâmetros de deslocamento. */
export interface ConfigViagem {
  /** Velocidade média em km/h (estrada + cidade). Padrão 60. */
  velocidadeKmh: number;
  /** Fator sobre a distância em linha reta para aproximar a estrada. Padrão 1.3. */
  fatorEstrada: number;
  /** Tempo parado em cada embarque/desembarque, em minutos. Padrão 3. */
  paradaMin: number;
  /** Antecedência para chegar antes da entrada, em minutos. Padrão 10. */
  folgaChegadaMin: number;
}

export type TipoParada = 'saida-casa' | 'embarque' | 'desembarque' | 'chegada-unidade' | 'saida-unidade' | 'chegada-casa';

export interface Parada {
  tipo: TipoParada;
  local: Ponto;
  /** Rótulo legível do lugar ("Casa — Erechim", "Bocchi 13-07"). */
  lugar: string;
  /** Horário estimado, em minutos. */
  hora: number;
  /** Quem embarca/desembarca (ids de auditores); vazio para paradas do próprio motorista. */
  pessoas: string[];
  unidadeId?: string;
}

/** Período do dia de um trecho, para filtrar no mapa. */
export type Periodo = 'manha' | 'almoco' | 'noite';

export interface Trecho {
  periodo: Periodo;
  paradas: Parada[];
  /** km estimados do trecho. */
  km: number;
}

/** Itinerário de um motorista num dia. */
export interface Itinerario {
  dia: Dia;
  motoristaId: string;
  trechos: Trecho[];
  kmTotal: number;
}

/** Necessidade de deslocamento de uma pessoa sem carro (ou de motorista sem turno). */
export interface Pendencia {
  dia: Dia;
  auditorId: string;
  periodo: Periodo;
  de: string;
  para: string;
  motivo: string;
}

export interface PlanoDia {
  distrito: string;
  dia: Dia;
  itinerarios: Itinerario[];
  /** Deslocamentos que nenhum motorista conseguiu cobrir. */
  pendencias: Pendencia[];
  /** Quem leva quem: auditorId (carona) → motoristaId, por período. */
  caronas: { auditorId: string; motoristaId: string; periodo: Periodo; de: string; para: string; hora: number }[];
}
