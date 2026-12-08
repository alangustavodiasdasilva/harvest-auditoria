# Harvest · Auditoria de cargas

Painel web para auditar o relatório de acompanhamento de cargas. Tudo roda no navegador: a planilha não sai do computador.

**Publicado em:** GitHub Pages (`/harvest-auditoria/`), com deploy automático a cada push na `main`. Pull requests rodam lint, testes e build no CI.

## O que faz

| Seção | Para quê |
|---|---|
| **Filiais / Produtores** | Volume entregue e auditado, testes (positiva, negativa, declarada, participante), horário de pico e extrato completo de cada um |
| **Divergências** | Produtores com carga **Negativa** misturada a **Positiva** ou **Declarada** (testagem contraditória) |
| **Comparativo** | Batimento romaneio a romaneio (romaneio + placa) entre o auditado e a planilha do acumulado |

O extrato de cada filial ou produtor, a lista de divergências e o resultado do comparativo podem ser exportados para `.xlsx`.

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
    planilha.ts   leitura do Excel, análise, alertas, comparativo, exportação
    indicadores.ts totais e regras de alerta usadas pela interface
    tipos.ts / formato.ts
  components/     interface (cartões, tabelas, extrato, comparativo…)
  App.tsx         estado e navegação
  index.css       sistema visual (mesma linguagem do ARGOS)
```

## Visual

Segue a cara nova do ARGOS: fundo escuro, cartões de vidro desfocado, Urbanist fina, rótulos HUD monoespaçados e paleta quase monocromática. Só alerta (vermelho), achado (âmbar) e ok (verde) têm cor, e cada situação tem também uma forma própria (círculo, quadrado, anel, triângulo), para não depender só da cor.
