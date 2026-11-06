---
title: "Segurança, Sessões & Permissões"
aliases:
  - Segurança
  - RBAC
  - Permissões
tags:
  - arquitetura
  - seguranca
  - autenticacao
versao: "1.2.5"
atualizado_em: "2026-11-05"
---

# Segurança, Sessões & Permissões

[[00 - Home & Mapa do Projeto|← Voltar ao Índice Mestre]] • [[Arquitetura Electron & IPC]] • [[Auditorias & Verificações de Integridade]]

---

## 1. Autenticação e Validação de Sessão Vigente (`SessionService`)

O sistema combina tokens JWT assinados (`AuthService`) com verificação ativa de estado no banco de dados a cada operação IPC (`src/services/sessionService.js`):
- **Rejeição de Tokens Inválidos ou Expirados**: Nenhum handler IPC faz fallback para uma sessão antiga se o token enviado for inválido.
- **Conferência em Tempo Real no Banco**: Mesmo com um token JWT válido, o processo principal consulta a tabela `usuarios` para confirmar que:
  1. O usuário continua com `ativo = 1` (bloquear um usuário encerra imediatamente seus privilégios).
  2. O `cargo` considerado é o cargo **vigente no banco** (`ADMIN` ou `CAIXA`), não apenas o que constava no payload no momento do login.
  3. Mudanças de senha invalidam sessões anteriores emitidas antes da troca.

---

## 2. Isolamento de Dados Financeiros (Proteção contra `CAIXA`)

O perfil `CAIXA` não deve ter acesso aos custos de aquisição nem às margens de lucro da loja. Essa restrição é aplicada **no backend (serviços e handlers IPC)**, não apenas ocultando elementos no HTML:
- **`ProductService`**: Quando `cargo !== 'ADMIN'`, remove `preco_custo` de `getProductById()`, `listProducts()` e `getStockOverview()`, além de omitir `metricas_estoque` e `totais.custo_total`.
- **`ReportService` e `main.js`**: Os canais `relatorios:movimentacoesEstoque`, `relatorios:detalheMovimentacaoEstoque` e `relatorios:exportarMovimentacoesCsv` exigem autorização administrativa (`requireAdmin`).

---

## 3. Prevenção contra XSS e Interpolação em Eventos

Todas as strings cadastradas por usuários (nomes de clientes, nomes de produtos, SKUs, categorias, motivos de movimentação e URLs de imagem) recebem escape HTML completo (`escapeHtml`) antes de serem inseridas no DOM:
- **Zero JavaScript Interpolado em Atributos HTML**: Botões de ação em tabelas utilizam atributos de dados serializados (`data-ui-action="..."` e `data-ui-args="..."`) ou *closures* via `addEventListener`, impedindo que nomes contendo aspas ou tags HTML quebrem botões ou executem scripts no contexto do operador.

---

## 4. Contenção do Protocolo de Mídia (`media://`)

O protocolo customizado `media://` (implementado em `main.js` e `src/utils/media.js`):
- Decodifica e normaliza o caminho solicitado.
- Verifica que o arquivo final resolvido (`fs.realpathSync`) está estritamente contido dentro das pastas autorizadas (`uploads/` ou `public/`).
- Bloqueia qualquer tentativa de travessia de diretório (`..`), leitura de bancos `.db`/`.sqlite` ou acesso a arquivos de código-fonte.
