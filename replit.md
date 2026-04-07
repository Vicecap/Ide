# CodeHub — AI Coding Studio

A VS Code-style advanced coding hub with AI chat, Monaco editor, file manager, database explorer, SSH terminal, and deploy panel. Optimized for both desktop and mobile.

## Architecture

### Monorepo Structure (pnpm workspaces)

```
artifacts/
  codehub/          → React + Vite frontend (port from $PORT env)
  api-server/       → Express + WebSocket backend (port 8080)
  mockup-sandbox/   → Vite component preview server
lib/
  api-client-react/ → React Query hooks auto-generated from OpenAPI
  api-zod/          → Zod validation schemas auto-generated from OpenAPI
  db/               → Drizzle ORM + PostgreSQL schema
scripts/            → Post-merge setup scripts
```

### Tech Stack
- **Frontend**: React 18, Vite, TailwindCSS, shadcn/ui, Zustand, Monaco Editor, xterm.js
- **Backend**: Express.js, Fastify-style logging (pino), WebSocket (ws), ssh2
- **Database**: PostgreSQL via Drizzle ORM
- **AI**: External API at `http://145.223.69.146:3016` — 43 models across groq/cerebras/qwen providers
- **State**: Zustand store at `artifacts/codehub/src/store/workspace.ts`

## Key Features

### AI Chat (`/api/chat`)
- 43 AI models selectable per conversation, grouped by provider (groq / cerebras / qwen)
- **Modes**: Normal / Think (🧠 deep reasoning) / Code (💻) / Search (🔍) — buttons in model bar
- **Thinking mode**: shows collapsible `Reasoning` block in purple above the answer
- File context: open file is automatically attached to messages (toggleable)
- **Image/video upload**: paperclip button → FileReader → base64 → sent to AI
- **Image generation**: wand button (🪄) → POST `/api/generate/image` → shows CDN image in chat input area
- Session history stored in PostgreSQL; `[REASONING]...[/REASONING]` prefix stores thinking content
- Code blocks in AI responses rendered with syntax highlighting
- Model health tracking: green/amber/grey dots in model picker (live, updated per request)
- Error responses detected and shown as amber warning card instead of confusing generic text

### Monaco Editor
- Full VS Code-style code editor with syntax highlighting
- Files stored in PostgreSQL `files` table
- AI inline assistant triggered via toolbar or text selection
- Auto-save on change

### GitHub Integration (`/api/github/*`)
- Uses `GITHUB_PERSONAL_ACCESS_TOKEN` secret
- Reads from GitHub API — no OAuth flow needed
- Imports repo files into the virtual filesystem (PostgreSQL)
- Skips binary/lock files, max 60 files per import, max 500KB per file

### SSH Terminal (`/api/terminal` WebSocket)
- WebSocket server at `/api/terminal`
- Local bash shell spawned on connect with `--login` for full environment
- SSH to VPS via password or private key (ssh2 package)
- **VPS file browser**: after SSH, backend runs `find` on common dirs (`/root`, `/home`, `/var/www`, `/opt`, `/srv`)
  - Results sent as `{ type: "vps_files", files: VpsFile[] }` over WebSocket
  - Appears in sidebar under the **VPS tab** with a searchable tree view
  - Click any file → WebSocket message `vps_read_file` → backend `cat`s file → `vps_file_content` response
  - File opens in Monaco with a server icon on the tab; AI immediately gets the content as context
  - Save (Ctrl+S) sends `vps_write_file` → backend writes via heredoc SSH exec
- VPS state stored in Zustand: `vpsConnected`, `vpsHost`, `vpsFiles`, `vpsFileContents`, `vpsSendMessage`
- FolderTree button in terminal toolbar switches sidebar to VPS tab

### File System
- Virtual filesystem stored in PostgreSQL `files` table
- Files have `path`, `name`, `type` (file/directory), `content`, timestamps
- Seeded starter files: `main.ts`, `styles.css`, `README.md`, `utils.ts`

## External API

Base URL: `http://145.223.69.146:3016`

| Feature | Endpoint |
|---------|----------|
| Models | `GET /models` |
| Chat | `POST /chat/completions` |
| Image Gen | `POST /images/generations` |
| Video Gen | `POST /videos/generations` |

### Chat (`/chat/completions`)
- Body: `{ model, messages, mode? }` — `mode` is one of `thinking`, `code`, `search`
- Response: `{ provider, model, reply, reasoning }` — custom format (NOT OpenAI choices)
- 43 models: groq (18), qwen (20+), cerebras (2+)
- All models return empty `reply` or error strings when unavailable — server detects and wraps as `[MODEL_ERROR]`

### Image Generation (`/images/generations`)
- Body: `{ prompt, model="qwen-image", n=1, size? }`
- Response: `{ created, data: [{ url, revised_prompt }] }` — CDN URL to generated image

### Video Generation (`/videos/generations`)
- Body: `{ prompt, model="qwen-video" }`
- Slow / may timeout; response TBD

### AI Modes
- `thinking` — deep reasoning (returns `reasoning` field)
- `code` — coding-focused tools
- `search` — web search augmented

## Database Schema

Located in `lib/db/src/schema.ts`:
- `files` — virtual file system
- `chat_sessions` — AI chat conversation metadata
- `chat_messages` — individual messages per session
- `deploys` — deployment history

## Environment Variables / Secrets
- `DATABASE_URL` — PostgreSQL connection string (auto-provided)
- `GITHUB_PERSONAL_ACCESS_TOKEN` — GitHub PAT for @Vicecap's account
- `SESSION_SECRET` — Express session secret
- `PORT` — auto-assigned by Replit per artifact

## Routing

Replit uses path-based routing (`router = "application"`):
- `/` → codehub frontend (Vite dev server)
- `/api/*` → api-server (Express on port 8080)

WebSocket connections: `wss://<domain>/api/terminal` — routes to api-server via Replit proxy.

## Mobile Layout

Mobile uses a bottom navigation bar with 6 tabs:
1. **Files** — file explorer + GitHub tab
2. **Editor** — full-screen Monaco editor
3. **AI** — full-screen AI chat panel
4. **Terminal** — full-screen xterm.js terminal with SSH
5. **DB** — database explorer
6. **Deploy** — deployment panel

Desktop uses a split layout: sidebar (left) + editor (center) + collapsible bottom panel (AI/Terminal/DB/Deploy).

## State Management (Zustand)

`artifacts/codehub/src/store/workspace.ts` manages:
- Open files and active file tab
- Bottom panel tab and open/close state
- Selected AI model
- Active chat session ID
- GitHub connection status
- AI file context (content passed to AI)
- Inline AI popup state
- Sidebar tab (explorer/github/vps)
- VPS connection state and file tree

## Important Notes

- The external chat API returns **plain text** (`text/plain` content type), not JSON
- The `db` object from `@workspace/db` is the Drizzle instance — not `pool`
- GitHub import backend saves to DB directly; frontend just invalidates cache
- WebSocket terminal spawns bash with `--login` flag for full environment
- ssh2 optional native crypto binding may fail — pure JS fallback works fine
