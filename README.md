# CodeJunction — Real-Time Collaborative Code Editor

CodeJunction is a production-grade, real-time collaborative code editor built with React, Monaco Editor, Express, and Socket.IO. Create or share a room link, code together with live presence and typing indicators, pass custom `stdin`, and execute programs across **6 live-verified languages** directly in the browser — with zero account setup.

---

## Features

- **Real-Time Collaborative Editing** — Instant multi-user room synchronization over Socket.IO with monotonic server versioning (prevents out-of-order overwrites), cursor-preserving remote updates (`pushEditOperations`), debounced edits, and automatic rejoin with local buffer recovery if the server restarts.
- **Monaco Editor Workspace** — Full VS Code-grade editing experience with syntax highlighting, bracket pair colorization, cursor position tracking, word wrap, tab size, font size controls, optional minimap, copy code, and file download.
- **6 Verified Languages** — JavaScript, Python, Java, C++, C, and Rust with starter templates and dynamic compiler discovery.
- **Live Execution & Custom Input (`stdin`)** — Synced `stdin` panel, flushed edit broadcast on run, separated execution status badges (`Success` / `Error`), exit code, duration timing, compiler version metadata, copy/clear controls, and live running indicators across the room.
- **Smart Multi-Provider Execution** — Uses [Paiza.io](https://paiza.io/) as the primary cloud-friendly runner (~1.2–2.1s across all 6 languages) with automatic fallback to [Wandbox](https://wandbox.org/) on `403`/`429`/`5xx`/network errors, plus optional self-hosted/whitelisted Piston support via environment variables.
  > *Note: As of February 2026, the public Piston API (`emkc.org`) requires whitelisting/authentication (`401 Unauthorized`).*
- **Room Management & Sharing** — Generate unique room IDs, copy room IDs, or share one-click invite links (`?room=<id>`). Duplicate display names are safely supported via unique socket identities and distinct collaborator colors.
- **Modern UI & Themes** — Token-driven Dark and Light themes, resizable console panel, keyboard shortcuts (`Ctrl/Cmd+Enter` to run, `Ctrl/Cmd+S` to download), confirmation modals, stacked toast notifications, error boundary, and responsive desktop/tablet/mobile layouts.
- **Security & Reliability** — Strict room ID & payload validation, room membership verification on every socket event, per-socket sliding-window rate limiting, configurable CORS allowlist, security HTTP headers, payload/room/user caps, automatic idle room pruning, and graceful shutdown.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 7, Monaco Editor (`@monaco-editor/react`), Socket.IO Client |
| **Backend** | Node.js (ESM), Express 5, Socket.IO 4, Axios |
| **Code Execution** | Wandbox API (default, dynamic compiler discovery) or optional Piston API |
| **Deployment** | Render (`render.yaml`) & Vercel (`frontend/vercel.json`) |

---

## Architecture

```text
code_editor/
├── backend/
│   ├── config.js                # Environment config, limits, language catalog
│   ├── index.js                 # Express server, security headers, API & Socket.IO handlers
│   ├── services/
│   │   ├── codeRunner.js        # Wandbox & optional Piston execution engine
│   │   └── roomManager.js       # In-memory room/user state, validation, idle cleanup
│   └── utils/
│       └── rateLimiter.js       # Per-socket sliding-window rate limiter
├── frontend/
│   ├── index.html               # SEO meta, Inter & JetBrains Mono fonts
│   ├── vercel.json              # Vercel SPA routing & asset caching
│   ├── vite.config.js           # Optimized vendor chunking & build config
│   └── src/
│       ├── App.jsx              # Workspace state, Socket.IO sync, shortcuts, layout
│       ├── App.css              # Component & responsive layout styles
│       ├── styles/theme.css     # Dark/light design system tokens
│       ├── config/constants.js  # Socket URL, language metadata, defaults
│       ├── services/socket.js   # Singleton Socket.IO client & clipboard helper
│       ├── hooks/useMediaQuery.js
│       └── components/          # JoinScreen, Sidebar, WorkspaceHeader, ConsolePanel,
│                                # StatusBar, ConfirmModal, ToastContainer, ErrorBoundary, Icons
├── .env.example                 # Backend environment variable template
├── frontend/.env.example        # Frontend environment variable template
└── render.yaml                  # Render Blueprint deployment config
```

---

## API Endpoints

- `GET /api/health` — Service health, uptime, active room/user counts, and execution provider info.
- `GET /api/languages` — List of supported languages with file names and Monaco identifiers.

---

## Local Development

### Prerequisites
- Node.js 18+ (tested on Node.js 24)
- npm 9+

### 1. Clone the repository
```bash
git clone https://github.com/amankumar-source/realtime-code-editor-run.git
cd realtime-code-editor-run
```

### 2. Install dependencies
```bash
# Backend dependencies (root)
npm install

# Frontend dependencies
cd frontend
npm install
cd ..
```

### 3. Configure environment variables (optional for local dev)
```bash
cp .env.example .env
cp frontend/.env.example frontend/.env
```

### 4. Run in development mode
Start the backend (port `5000`):
```bash
npm run dev
```

In a separate terminal, start the frontend (port `5173`):
```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in two browser tabs to test real-time collaboration.

---

## Testing

Run the automated backend & Socket.IO integration test suite:
```bash
npm test
```

Run frontend linting and production build:
```bash
npm run lint
npm run build
```

---

## Production Build & Startup

```bash
npm run build
npm start
```

This builds `frontend/dist` and serves both the SPA and Socket.IO server from Express on `PORT` (default `5000`).

---

## Deployment

### Render (Full-Stack — Recommended)
1. Push your repository to GitHub.
2. Create a new **Blueprint** or **Web Service** on Render using [`render.yaml`](render.yaml).
3. Build command: `npm run build` | Start command: `npm start` | Health check: `/api/health`.
4. Optionally set `ALLOWED_ORIGINS` if serving a separate frontend origin.

### Vercel (Frontend Only) + Render (Backend)
1. Deploy the backend on Render and copy its URL (e.g., `https://your-backend.onrender.com`).
2. Import the repository into Vercel with **Root Directory** set to `frontend`.
3. Set environment variable `VITE_SOCKET_URL=https://your-backend.onrender.com`.
4. Set `ALLOWED_ORIGINS=https://your-frontend.vercel.app` on Render.

---

## Environment Variables

### Backend (`.env`)
| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `5000` | HTTP & WebSocket server port |
| `NODE_ENV` | `development` | Environment mode (`development` / `production`) |
| `ALLOWED_ORIGINS` | *(localhost in dev)* | Comma-separated CORS origin allowlist |
| `EXECUTION_PROVIDER` | `auto` | `auto` (Paiza.io → Wandbox fallback), `paiza`, `wandbox`, or `piston` |
| `PAIZA_API_URL` | `https://api.paiza.io/runners` | Paiza.io runner API base URL |
| `PAIZA_API_KEY` | `guest` | Paiza.io API key |
| `WANDBOX_API_URL` | `https://wandbox.org/api` | Wandbox fallback API base URL |
| `PISTON_API_URL` | — | Self-hosted/whitelisted Piston API base URL |
| `PISTON_API_KEY` | — | Optional Bearer token for Piston API |
| `KEEP_ALIVE_URL` | — | Optional Render health ping URL |
| `MAX_ROOMS` | `1000` | Maximum concurrent active rooms |
| `MAX_USERS_PER_ROOM` | `25` | Maximum collaborators per room |

### Frontend (`frontend/.env`)
| Variable | Default | Description |
| --- | --- | --- |
| `VITE_SOCKET_URL` | `http://localhost:5000` (dev) / same-origin (prod) | Backend Socket.IO server URL |

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl / Cmd + Enter` | Run code |
| `Ctrl / Cmd + S` | Download active file |
| `Esc` | Close open modal dialog |

---

## License

ISC
