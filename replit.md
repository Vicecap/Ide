# CodeHub — AI Coding Studio

A VS Code-style advanced coding hub with AI chat (43 models), Monaco editor, file manager, GitHub import, database explorer, SSH terminal, VPS monitor, AI automation, one-click deploy, and user auth. Mobile-only layout.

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
- **Backend**: Express.js, pino logging, WebSocket (ws), ssh2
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
- **URL auto-fetching**: server detects up to 3 URLs in messages, fetches content (7s timeout, 4000 char limit), injects as context before calling AI
- **Clickable links**: URLs in AI responses render as tappable cyan `<a>` links (via `TextWithLinks` component), trailing punctuation stripped
- Model health tracking: green/amber/grey dots in model picker (live, updated per request)
- Error responses detected and shown as amber warning card
- Auto-title sessions on first exchange (≤60 chars); PATCH rename endpoint

### Code Block Actions (in AI chat responses)
- **Copy button** — copies code with 1.5s "Copied" feedback
- **Preview button** (HTML/CSS/JS/TS/JSX/TSX/SVG only) — opens an 88dvh dialog with:
  - **HTML**: rendered directly in sandboxed iframe
  - **CSS**: injected into sample page with headings, paragraphs, buttons
  - **JS/TS/JSX/TSX**: executed in sandboxed iframe; `console.log` output captured and displayed
  - **SVG**: centered on light-grey background
  - **Open** button → `URL.createObjectURL(Blob)` → opens in new tab for full interaction

### Monaco Editor
- Full VS Code-style code editor with syntax highlighting
- Files stored in PostgreSQL `files` table
- AI inline assistant triggered via toolbar or text selection
- Auto-save on change

### Preview & API Tester (editor toolbar eye button)
- **Live Browser tab**: full embedded browser with browser-chrome URL bar, reload, new-tab buttons, quick presets (This App, /api/, localhost:3000/8080/5173). URL persisted to localStorage as `codehub_preview_url`. Uses `<iframe>` with broad sandbox.
- **API Tester tab**: method selector, path, headers (JSON), body, response with status + timing
- **External URL tab**: open any URL in a new tab
- Dialog is `w-[calc(100vw-1rem)] h-[92dvh]` — almost full-screen on mobile and desktop

### GitHub Integration (`/api/github/*`)
- Uses `GITHUB_PERSONAL_ACCESS_TOKEN` secret
- Reads from GitHub API — no OAuth flow needed
- Imports repo files into the virtual filesystem (PostgreSQL)
- Skips binary/lock files, max 60 files per import, max 500KB per file

### VPS Advanced Monitor (`VpsMonitor.tsx`)
- **Terminal | Monitor** tab switcher in the TerminalPanel toolbar (both tabs always available)
- **Monitor tab**: auto-polls `vps_advanced_stats` every 30s when SSH connected; refreshable manually
- **CPU / RAM / Disk gauges**: animated circular gauges with color coding (green/yellow/red thresholds)
- **PM2 Processes table**: tap any row to expand inline action buttons (Restart / Stop or Start / Logs / Flush logs / Delete)
- **Docker Containers table**: tap any row to expand (Start/Stop / Restart / Logs / Remove)
- **Recent Errors list**: journalctl error entries; tap to get systemctl actions (Restart/Status/View logs)
- **Action result toast**: slides up from bottom, shows success/failure + truncated output; auto-dismisses after 8s
- **WS protocol**: `vps_advanced_stats` → `{ cpu, ramUsed, ramTotal, diskUsed, diskTotal, diskPercent, pm2[], docker[], crashes[] }`; `vps_exec_action` `{action, target}` → `vps_action_result` `{success, output}`
- **17 supported actions**: pm2_{restart,stop,start,delete,logs,flush}, docker_{start,stop,restart,remove,logs}, systemctl_{restart,stop,status,start}, journalctl_view, df_h, free_m, uptime

### SSH Terminal (`/api/terminal` WebSocket)
- WebSocket server at `/api/terminal`
- Local bash shell spawned with `script -q -e -c "bash --login" /dev/null` for proper PTY
- SSH to VPS via password or private key (ssh2 package); `tryKeyboard: true`, `hostVerifier: () => true`, `readyTimeout: 25000`
- **VPS file browser**: single-pass `find / ... -maxdepth 8 -printf '%p\t%y\n'` pruning `/proc /sys /dev /run /snap /boot`; results as `{ type: "vps_files", files: VpsFile[] }` via WebSocket
  - Appears in sidebar under **VPS tab** with searchable tree view
  - Click any file → `vps_read_file` → backend `cat`s → `vps_file_content` response
  - File opens in Monaco with server icon; AI gets content as context automatically
  - Save (Ctrl+S) sends `vps_write_file` → backend writes via heredoc SSH exec
- `killedForSsh = true` before SSH handoff prevents WS close being treated as session end

### File System
- Virtual filesystem stored in PostgreSQL `files` table
- Files have `path`, `name`, `type` (file/directory), `content`, timestamps
- Seeded starter files: `main.ts`, `styles.css`, `README.md`, `utils.ts`

## External API

Base URL: `http://145.223.69.146:3016`

| Feature   | Endpoint                  |
|-----------|---------------------------|
| Models    | `GET /models`             |
| Chat      | `POST /chat/completions`  |
| Image Gen | `POST /images/generations`|
| Video Gen | `POST /videos/generations`|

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
- Response TBD; may be slow / timeout

### AI Modes
- `thinking` — deep reasoning (returns `reasoning` field)
- `code` — coding-focused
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

### Mobile Optimizations
- Bottom nav always visible; Android Back button navigates to previous tab via `history.pushState`
- Chat + Terminal panels **always mounted** (CSS `hidden` toggle) so session/scroll state survives tab switches
- SSH dialog: `w-[calc(100vw-2rem)] max-h-[85dvh]`, inputs `h-10 text-sm font-medium fontSize:16px` (prevents iOS zoom), buttons `h-11 text-base`
- GitHub sheet: `w-[min(calc(100vw-3rem),360px)]` — nearly full-width on phones
- Sidebar uses `absolute inset-0` on mobile (fills `relative` parent without CSS % height issues); `md:static md:w-64` on desktop
- All `<input>` and `<textarea>` elements have `style={{ fontSize: "16px" }}` to prevent iOS auto-zoom
- Shadcn `DialogContent` / `AlertDialogContent` base classes changed from `max-w-lg` → `sm:max-w-lg` so mobile dialogs use full-width classes without fighting the base
- File creation dialog: `w-[calc(100vw-2rem)] sm:max-w-sm`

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

## Important Implementation Notes

- The external chat API returns **plain text** (`text/plain`), not JSON
- `db` from `@workspace/db` is the Drizzle instance — not `pool`
- GitHub import backend saves to DB directly; frontend invalidates cache
- WebSocket terminal spawns bash with `--login` for full environment
- ssh2 optional native crypto binding may fail — pure JS fallback works fine
- Chat sessions returned in DESC order (most recent first)
- Persist key: `'codehub-workspace'` in localStorage; `partialize` excludes VPS functions/state
- `livePreviewUrl` persisted to localStorage as `codehub_preview_url`
