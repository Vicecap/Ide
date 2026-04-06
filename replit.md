# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Artifacts

### CodeHub (react-vite, `artifacts/codehub`, previewPath: `/`)
A VS Code-style advanced coding hub with:
- **AI Chat** — powered by external API at `http://145.223.69.146:3016` with 185+ models
- **Monaco Code Editor** — tabbed editor with syntax highlighting, multi-language support
- **File Manager** — sidebar file tree, create/edit files stored in DB
- **Database Explorer** — browse tables, run SQL queries against the PostgreSQL DB
- **Deploy Panel** — view deployment status and history
- Optimized for mobile with bottom navigation and sliding panels
- Dark theme (deep charcoal) with electric indigo accent color

### API Server (express, `artifacts/api-server`, previewPath: `/api`)
- `/api/models` — proxies external AI models API (clean usable list)
- `/api/models/latest` — full 185+ model list
- `/api/models/provider` — filter by provider
- `/api/chat` — send prompts to AI, stores sessions and messages in DB
- `/api/chat/sessions` — CRUD for chat sessions
- `/api/files` — file CRUD stored in PostgreSQL
- `/api/database/*` — database explorer (tables, queries, schema)
- `/api/deploy/*` — deployment status and history

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

## DB Schema

- `chat_sessions` — AI chat sessions (title, model, message count)
- `chat_messages` — chat messages (session_id, role, content)
- `files` — virtual filesystem (path, content, type, extension)
- `deploys` — deployment history (status, url, duration)

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
