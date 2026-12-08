# Harvest · Auditoria de cargas

Painel web para auditar o relatório de acompanhamento de cargas.

**Publicado em:** GitHub Pages (`/harvest-auditoria/`). O deploy roda a cada push na `main` e também pode ser disparado à mão em *Actions → Deploy to GitHub Pages → Run workflow*.

## O que faz

| Aba | Para quê |
|---|---|
| **Visão Filiais / Visão Produtores** | Volume entregue e auditado, testes (positiva, negativa, declarada, participante), horário de pico e extrato de cargas de cada um |
| **Auditoria de Divergências** | Produtores com carga **Negativa** misturada a **Positiva** ou **Declarada** (testagem contraditória) |
| **Comparativo Acumulado** | Batimento romaneio a romaneio (romaneio + placa) entre o auditado e a planilha do acumulado |

O cabeçalho da planilha é detectado nas 10 primeiras linhas e as colunas são reconhecidas por vários nomes (veja `COL` em `src/lib/planilha.ts`).

## Proteção de dados (LGPD)

A planilha traz nomes e CPF/CNPJ de produtores. Ela é lida **só no navegador**: não é enviada a nenhum servidor e não é gravada. Ao fechar ou recarregar a página, os dados somem.

## Desenvolvimento

```bash
npm ci
npm run dev      # servidor local
npm run lint
npm test         # testes das regras de auditoria (vitest)
npm run build
```

Pull requests rodam lint, testes e build no CI (`.github/workflows/ci.yml`).

## Estrutura

```
src/
  lib/
    planilha.ts   regras de negócio, sem React: leitura do Excel, cargas, agregação,
                  alertas, comparativo e validação do arquivo
    tipos.ts
  App.tsx         telas e estado
  App.css         estilos
```
