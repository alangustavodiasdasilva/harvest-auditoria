# Harvest · Auditoria de cargas

Painel web para auditar o relatório de acompanhamento de cargas. Tudo roda no navegador: a planilha não sai do computador.

**Publicado em:** GitHub Pages (`/harvest-auditoria/`), com deploy automático a cada push na `main`. Pull requests rodam lint, testes e build no CI.

## O que faz

| Tela | Para quê |
|---|---|
| **Visão geral** | Indicadores do período, volume por dia por resultado de teste, filiais com mais negativas, produtores em alerta e horário das cargas. Tem relatório para imprimir/salvar em PDF |
| **Filiais / Produtores** | Tabela com colunas ordenáveis (ou cartões) e extrato completo de cada um, com filtros e exportação |
| **Divergências** | Produtores com carga **Negativa** misturada a **Positiva** ou **Declarada** (testagem contraditória) |
| **Comparativo** | Batimento romaneio a romaneio (romaneio + placa) entre o auditado e a planilha do acumulado |
| **My Maps** | Mapas do Google My Maps salvos pelo usuário e exibidos dentro do sistema |

### Operação (por distrito)

| Tela | Para quê |
|---|---|
| **Unidades e mapa** | Mapa interativo (OpenStreetMap) com as unidades do distrito, coloridas pela % de negativas da auditoria de cargas. As unidades vêm do KML/KMZ exportado do Google My Maps: cada camada vira um distrito |
| **Equipe** | Quem é motorista ou carona, cidade de saída (localizada no mapa) e lugares no carro |
| **Escala** | Semana por pessoa com módulos de 8h (07–17), 4h manhã (08–12) e 4h noite (17–21). Importa a planilha de rotas (papel no nome: `NOME (MOTORISTA)` / `NOME (CARONA)`), edita na grade ou gera a partir da demanda de módulos por unidade e dia |
| **Rotas** | Para cada dia: quem leva quem na ida, nas trocas de unidade no almoço e na volta, com horários, km e o desenho no mapa. Mostra quem ficou sem carona e por quê. Exporta para `.xlsx` |

Os dados da operação (unidades, equipe, escala) ficam salvos no navegador (localStorage) e podem ser copiados para outro computador em **Operação → Início → Cópia dos dados**.

- **Filtros globais** de período e filial valem para todas as telas de análise.
- **LGPD:** a planilha de cargas (nomes e CPF/CNPJ de produtores) é lida só no navegador, não é enviada a nenhum servidor e **não é gravada**: some ao fechar ou recarregar a página.
- Extrato, divergências e comparativo podem ser **exportados para `.xlsx`**.

O cabeçalho da planilha é detectado sozinho nas 10 primeiras linhas, e as colunas são reconhecidas por vários nomes (veja `COL` em `src/lib/planilha.ts`).

## Desenvolvimento

```bash
npm ci
npm run dev      # servidor local
npm run lint
npm test         # testes das regras de auditoria (vitest)
npm run build
```

## Estrutura

```
src/
  lib/            regras de negócio, sem React
    planilha.ts   leitura do Excel, cargas, agregação, alertas, comparativo, exportação
    filtros.ts    filtros de período/filial e agrupamento por dia
    mapas.ts      links do Google My Maps (conversão para incorporar) e armazenamento
    armazenamento.ts  apaga a cópia da planilha que versões antigas gravavam no navegador
    indicadores.ts / tipos.ts / formato.ts
    operacao/     distritos, unidades (KML), equipe, escala e planejador de rotas de carona
  components/     interface (cartões, tabelas, extrato, comparativo…)
  App.tsx         estado e navegação
  index.css       sistema visual (tema claro)
```

## Visual

Tema claro: superfícies brancas, verde como cor da marca e cor apenas onde há significado (negativa em vermelho, positiva em verde, rateio em âmbar). Cada resultado de teste tem também uma forma própria (círculo, quadrado, anel, triângulo), para não depender só da cor.
