# GEMINI.md — Instruções do Projeto Clouds Community

> **Fonte canônica:** este arquivo espelha e referencia integralmente [`AGENTS.md`](./AGENTS.md). Mantenha ambos os arquivos sincronizados ao atualizar qualquer regra do projeto.

Instruções obrigatórias para o Gemini e demais assistentes de IA ao trabalhar neste repositório.

---

## 1. Ambiente e Versões

- **Node.js:** utilizar obrigatoriamente a versão definida em `.nvmrc` (`24`, alinhada com `node:24-alpine` nos Dockerfiles e `engines` em `backend/package.json` e `frontend/package.json`).
- **Auditoria de dependências:** **nunca** executar `npm audit fix --force` (isso provoca downgrades incompatíveis como `socket.io-client@4.2.0` ou `jest@29`). Para corrigir vulnerabilidades transitivas, usar `npm audit fix` (sem `--force`) ou `overrides` pontuais no `package.json`.
- **Sincronização de lockfiles:** sempre manter `package.json` e `package-lock.json` 100% sincronizados para `npm ci` em ambiente Linux/Docker.
- **Checklist obrigatório antes de qualquer commit ou merge na `main`** (executar em `backend/` e `frontend/`):
  - `npm audit --audit-level=high`
  - `npm audit --omit=dev`
  - `npm run build`
  - `npm test` (suíte de testes existente)

---

## 2. Docker Compose e CI/CD

- **Não remover `initial_sync`** de `docker-compose.override.yml`.
- **Validar os arquivos do Compose** antes de subir alterações de infraestrutura:
  ```bash
  docker compose -f docker-compose.yml --env-file .env.example config --quiet
  docker compose --env-file /dev/null -f docker-compose.prod.yml config --quiet
  ```
- **Boot resiliente no backend:** variáveis de integrações externas (ex.: `R2_MEDIA_*`, `GOOGLE_OAUTH_*`, `RESEND_API_KEY`, `VAPID_*`) devem ser opcionais na inicialização da aplicação para não quebrar o smoke test do CI (`.github/workflows/publish.yml` executa com `--env-file /dev/null`).
- **Variáveis públicas do frontend:** não adicionar variáveis `NEXT_PUBLIC_*` sem atualizar simultaneamente:
  - `frontend/Dockerfile.prod`
  - `.github/workflows/publish.yml`
  - `frontend/tools/validate-production-env.mjs`

---

## 3. Arquitetura, Performance e Infraestrutura (VM Oracle ~1 GB RAM)

- **Limites estritos de memória em produção:** frontend limitado a **256 MiB** e backend limitado a **320 MiB**.
- **Sem processamento pesado de mídia no servidor:** nunca processar ou transcodificar vídeos/imagens pesadas no backend ou na VM (sem FFmpeg no servidor).
- **Upload direto para Cloudflare R2:** mídias de Clouds e Sparks devem usar upload direto do browser para o Cloudflare R2 via URL assinada, utilizando um bucket de mídia isolado do bucket de backups (`cloudscommunity-postgres-backups`).
- **Renderização de imagens no frontend:** renderizar imagens de usuários e Clouds com `<img>` nativo (`loading="lazy"`, `decoding="async"`), **nunca** com o otimizador `next/image` (`sharp`), para evitar estouro de memória (OOM).

---

## 4. Regras de Produto e Preservação

- **Evolução incremental:** preservar integralmente as funcionalidades existentes:
  - Talk e Read
  - Hypes e Trending (exibindo apenas Clouds que possuem Hypes)
  - Conheça estável
  - DM em tempo real
  - MiniCloud
  - PWA sem splash global
  - URLs individuais sem troca automática durante o scroll
  - Vinculação automática de Google OAuth com e-mail verificado
- **Sem dados mockados em produção/funcionalidades reais:** nunca utilizar dados mockados para simular funcionalidades reais da aplicação.
- **Segurança de segredos:** nunca commitar arquivos `.env`, tokens, chaves privadas ou credenciais.
- **Isolamento de mudanças visuais:** ao realizar ajustes visuais, não alterar regras de negócio.
- **Revisão final obrigatória:** ao concluir cada tarefa, revisar `git diff` e listar todos os arquivos modificados.
