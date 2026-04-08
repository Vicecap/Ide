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
- **Auth**: Clerk (JWT + Google OAuth) — `@clerk/express` + `@clerk/react`
- **Database**: PostgreSQL via Drizzle ORM
- **AI**: External API at `http://145.223.69.146:3016` — 43 models across groq/cerebras/qwen providers
- **State**: Zustand store at `artifacts/codehub/src/store/workspace.ts`

## Key Features

### Authentication (Clerk)
- `ClerkProvider` wraps entire app in `App.tsx`
- `/sign-in` and `/sign-up` pages with `routing="path"`, `afterSignInUrl="/workspace"`, `afterSignUpUrl="/workspace"`
- Forgot/reset password available on sign-in page (Clerk built-in)
- `WorkspaceRoute` guards `/workspace` — redirects signed-out users to `/`
- `UserSyncer` component: on first sign-in, calls `POST /api/users/sync` → stores real plan in Zustand store; also fetches VPS count
- **Browser-persistent sessions**: Clerk stores session token in localStorage/cookie — survives refresh
- `requireAuth` middleware in `artifacts/api-server/src/middlewares/requireAuth.ts` — attaches `req.userId` and `req.userPlan`

### User Profile Sheet (TopBar)
- Avatar button opens a full profile card (fixed overlay, 72px wide)
- Shows: name, email, plan badge (Free/Pro — reads from `userPlan` in Zustand store, updated by `UserSyncer`)
- **Usage stats**: VPS connections used vs limit (progress bar + counter), AI models count
- **Free plan**: progress bar turns red at 2/2 VPS; shows "Upgrade to Pro — $9/mo" button
- **Pro plan**: shows "Manage subscription" link, unlimited VPS indicator
- Sign out button
- `userPlan` and `userVpsCount` in Zustand store (set by `UserSyncer` after sync API call)

### Per-User VPS Connections (DB-backed)
- `users` table: `id` (Clerk user ID), `email`, `name`, `plan` (free/pro), stripe fields, timestamps
- `vps_connections` table: `id`, `userId`, `name`, `host`, `port`, `username`, `password`, `privateKey`, deploy fields, timestamps
- API routes in `artifacts/api-server/src/routes/vps.ts`:
  - `POST /api/users/sync` — upserts user, returns user with real plan (preserves plan on conflict)
  - `GET /api/vps/connections` — lists user's VPS connections (password/privateKey masked)
  - `POST /api/vps/connections` — creates new connection (enforces 2 limit on free plan)
  - `PUT /api/vps/connections/:id` — updates connection
  - `DELETE /api/vps/connections/:id` — deletes connection
  - `GET /api/vps/connections/:id/credentials` — returns unmasked credentials for SSH

### Admin Dashboard
- URL: `/admin?key=ADMIN_SECRET`
- `ADMIN_SECRET` stored as shared env var (48-char hex, generated at setup)
- Backend: `artifacts/api-server/src/routes/admin.ts` — `GET /api/admin/users`, `PATCH /api/admin/users/:id/plan`, `DELETE /api/admin/users/:id`
- Frontend: `artifacts/codehub/src/pages/admin.tsx` — lists all users with VPS count, plan badge, upgrade/downgrade buttons, delete, search, stats bar
- Key-based auth — 403 on wrong key, no Clerk dependency

### VPS Advanced Monitor (`VpsMonitor.tsx`)
- **Terminal | Monitor | ⚡ Auto** tab switcher in TerminalPanel toolbar
- **Monitor tab**: auto-polls `vps_advanced_stats` every 30s when SSH connected; refreshable manually
- **CPU / RAM / Disk gauges**: animated circular gauges with color coding (green/yellow/red thresholds)
- **PM2 Processes table**: tap any row to expand inline action buttons (Restart / Stop or Start / Logs / Flush logs / Delete)
- **Docker Containers table**: tap any row to expand (Start/Stop / Restart / Logs / Remove)
- **Recent Errors list**: journalctl error entries; tap to get systemctl actions (Restart/Status/View logs)
- **Action result toast**: slides up from bottom, shows success/failure + truncated output; auto-dismisses after 8s
- **WS protocol**: `vps_advanced_stats` → `{ cpu, ramUsed, ramTotal, diskUsed, diskTotal, diskPercent, pm2[], docker[], crashes[] }`; `vps_exec_action` `{action, target}` → `vps_action_result` `{success, output}`
- **17 supported actions**: pm2_{restart,stop,start,delete,logs,flush}, docker_{start,stop,restart,remove,logs}, systemctl_{restart,stop,status,start}, journalctl_view, df_h, free_m, uptime

### AI VPS Automation (`AiAutoPanel.tsx` — ⚡ Auto tab)
- Type any goal in natural language → AI generates a step-by-step bash plan
- Steps execute sequentially via SSH with live per-step status (pending → running → done/error)
- Tap any done step to expand its output
- **Deploy recipe**: configure git dir, build command, restart command → one-tap deploy via `git pull` → build → restart
- Uses `vps_exec_action` WS message with `action: "exec"`, `target: cmd`

### SSH Terminal (`/api/terminal` WebSocket)
- WebSocket server at `/api/terminal`
- Local bash shell spawned with `script -q -e -c "bash --login" /dev/null` for proper PTY
- SSH to VPS via password or private key (ssh2 package); `tryKeyboard: true`, `hostVerifier: () => true`, `readyTimeout: 25000`
- **On SSH connect**: auto-lists VPS filesystem AND auto-switches sidebar to VPS tab (via `setSidebarTab("vps")` + `setSidebarOpen(true)` in TerminalPanel)
- **VPS file browser (sidebar VPS tab)**:
  - Single-pass `find / ... -maxdepth 8 -printf '%p\t%y\n'` pruning `/proc /sys /dev /run /snap /boot`
  - Results via `{ type: "vps_files", files: VpsFile[] }` WebSocket message
  - Searchable tree view in VpsBrowser; Refresh button sends `vps_list_files` to server (re-runs find)
  - Click any file → `vps_read_file` → backend `cat`s → `vps_file_content` response
  - File opens in Monaco with server icon; AI gets content as context automatically
  - Save (Ctrl+S) sends `vps_write_file` → backend writes via heredoc SSH exec
- Client can send `vps_list_files` to refresh file tree at any time
- `killedForSsh = true` before SSH handoff prevents WS close being treated as session end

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

### GitHub Integration (`/api/github/*`)
- Uses `GITHUB_PERSONAL_ACCESS_TOKEN` secret
- Reads from GitHub API — no OAuth flow needed
- Imports repo files into the virtual filesystem (PostgreSQL)
- Skips binary/lock files, max 60 files per import, max 500KB per file

### Landing Page
- Route `/` — shown to signed-out users
- Features grid, pricing (Free $0 / Pro $9/mo), nav with "Log in" + "Sign up free" CTAs
- Signed-in users auto-redirect to `/workspace`

### Billing Page (`/billing`)
- Shows current plan, Free vs Pro feature comparison
- Pro plan card with Stripe "coming soon" notice
- Link to Stripe Dashboard for integration

## External API

Base URL: `http://145.223.69.146:3016`

| Feature   | Endpoint                  |
|-----------|---------------------------|
| Models    | `GET /models`             |
| Chat      | `POST /chat/completions`  |
| Image Gen | `POST /images/generations`|
| Video Gen | `POST /videos/generations`|

## Database Schema

Located in `lib/db/src/schema/`:
- `users` — Clerk user ID, email, name, plan (free/pro), stripe fields
- `vps_connections` — per-user SSH connections with deploy config
- `files` — virtual file system
- `chat_sessions` — AI chat conversation metadata
- `chat_messages` — individual messages per session
- `deploys` — deployment history

## Environment Variables / Secrets
- `DATABASE_URL` — PostgreSQL connection string (auto-provided)
- `GITHUB_PERSONAL_ACCESS_TOKEN` — GitHub PAT
- `SESSION_SECRET` — Express session secret
- `ADMIN_SECRET` — 48-char hex secret for admin dashboard (set as shared env var)
- `VITE_CLERK_PUBLISHABLE_KEY` — Clerk publishable key (auto-set by Clerk integration)
- `PORT` — auto-assigned by Replit per artifact

## Routing

Replit uses path-based routing (`router = "application"`):
- `/` → codehub frontend (landing or workspace)
- `/workspace` → protected workspace (requires Clerk auth)
- `/sign-in`, `/sign-up` → Clerk auth pages
- `/billing` → billing/upgrade page
- `/admin?key=ADMIN_SECRET` → admin user management dashboard
- `/api/*` → api-server (Express on port 8080)

WebSocket connections: `wss://<domain>/api/terminal` — routes to api-server via Replit proxy.

## Mobile Layout

Mobile uses a bottom navigation bar with 6 tabs:
1. **Files** — file explorer (local) + GitHub tab + VPS file browser (VPS tab, auto-switches on SSH connect)
2. **Editor** — full-screen Monaco editor
3. **AI** — full-screen AI chat panel
4. **Terminal** — full-screen xterm.js with Terminal | Monitor | ⚡ Auto sub-tabs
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

## State Management (Zustand)

`artifacts/codehub/src/store/workspace.ts` manages:
- `userPlan` — current user's plan ('free'|'pro'), set by UserSyncer after API call
- `userVpsCount` — how many VPS connections the user has, set by UserSyncer + on SSH connect
- Open files and active file tab
- Bottom panel tab and open/close state
- Selected AI model
- Active chat session ID
- GitHub connection status
- AI file context (content passed to AI)
- Inline AI popup state
- Sidebar tab (explorer/github/vps)
- VPS connection state, file tree, and file contents

## Important Implementation Notes

- `UserSyncer` runs once per page load (guarded by `synced.current`), calls `/api/users/sync` to get real plan, and fetches `/api/vps/connections` for VPS count — both stored in Zustand
- `onConflictDoUpdate` in `/api/users/sync` only updates `email`, `name`, `updatedAt` — never overwrites `plan`
- Admin key checked via `req.query.key` or `x-admin-key` header — no Clerk dependency
- The external chat API returns **plain text** (`text/plain`), not JSON
- `db` from `@workspace/db` is the Drizzle instance — not `pool`
- GitHub import backend saves to DB directly; frontend invalidates cache
- WebSocket terminal spawns bash with `--login` for full environment
- ssh2 optional native crypto binding may fail — pure JS fallback works fine
- Chat sessions returned in DESC order (most recent first)
- Persist key: `'codehub-workspace'` in localStorage; `partialize` excludes VPS functions/state
