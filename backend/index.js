import express from "express";
import http from "http";
import fs from "fs";
import path from "path";
import axios from "axios";
import { Server } from "socket.io";
import {
  ALLOWED_ORIGINS,
  FRONTEND_DIST_DIR,
  IS_PROD,
  KEEP_ALIVE_URL,
  LANGUAGE_LIST,
  LANGUAGES,
  LIMITS,
  PORT,
} from "./config.js";
import { executeCode, getProviderInfo } from "./services/codeRunner.js";
import {
  RoomManager,
  isValidLanguage,
  sanitizeRoomId,
  sanitizeUserName,
} from "./services/roomManager.js";
import { SocketRateLimiter } from "./utils/rateLimiter.js";

const app = express();
const server = http.createServer(app);
const roomManager = new RoomManager();
const rateLimiter = new SocketRateLimiter();
const lastCompileFinishedAt = new Map(); // socketId -> timestamp

// ─── CORS Origin Check ────────────────────────────────────────────────────────
function isOriginAllowed(origin) {
  // Allow non-browser / same-origin requests without an Origin header
  if (!origin) return true;

  if (ALLOWED_ORIGINS.length > 0) {
    return ALLOWED_ORIGINS.includes(origin);
  }

  // In development allow localhost / 127.0.0.1 on any port
  if (!IS_PROD) {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  }

  // When no explicit allowlist is configured in production, allow same-host/default origins
  // (Set ALLOWED_ORIGINS in production to lock down cross-origin access.)
  return true;
}

// ─── Express Security & Middleware ────────────────────────────────────────────
app.disable("x-powered-by");

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

app.use(express.json({ limit: "100kb" }));

// CORS for API routes
app.use("/api", (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && isOriginAllowed(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

// ─── REST API Endpoints ───────────────────────────────────────────────────────
app.get("/api/health", (req, res) => {
  const stats = roomManager.getStats();
  res.json({
    status: "ok",
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    ...stats,
    execution: getProviderInfo(),
  });
});

app.get("/api/languages", (req, res) => {
  res.json({
    languages: LANGUAGE_LIST.map(({ id, label, fileName, extension, monacoLanguage }) => ({
      id,
      label,
      fileName,
      extension,
      monacoLanguage,
    })),
  });
});

// ─── Socket.IO Setup ──────────────────────────────────────────────────────────
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Origin not allowed by CORS policy"));
      }
    },
    methods: ["GET", "POST"],
    credentials: true,
  },
  transports: ["websocket", "polling"],
  pingInterval: 25_000,
  pingTimeout: 60_000,
  maxHttpBufferSize: LIMITS.MAX_HTTP_BUFFER_SIZE,
});

// ─── Socket.IO Event Handlers ─────────────────────────────────────────────────
io.on("connection", (socket) => {
  let currentRoomId = null;
  let currentUser = null;

  const leaveCurrentRoom = (reason = "left") => {
    if (!currentRoomId) return;

    const roomId = currentRoomId;
    const result = roomManager.removeUser(roomId, socket.id);
    socket.leave(roomId);

    if (result?.user) {
      socket.to(roomId).emit("userTypingStop", { userId: socket.id });
      if (!result.isEmpty) {
        const users = roomManager.getUsers(roomId);
        io.to(roomId).emit("userJoined", users);
        io.to(roomId).emit("toast", {
          type: reason === "disconnected" ? "warning" : "info",
          message:
            reason === "disconnected"
              ? `${result.user.name} disconnected`
              : `${result.user.name} left the room`,
        });
      }
    }

    currentRoomId = null;
    currentUser = null;
  };

  // ── join ────────────────────────────────────────────────────────────────────
  socket.on("join", (payload = {}, ack) => {
    const respond = (data) => {
      if (typeof ack === "function") ack(data);
    };

    const rl = rateLimiter.check(socket.id, "join", 10, 15_000);
    if (!rl.allowed) {
      const message = "Too many join attempts. Please wait a moment.";
      socket.emit("errorMessage", message);
      return respond({ ok: false, error: message });
    }

    const roomId = sanitizeRoomId(payload?.roomId);
    const userName = sanitizeUserName(payload?.userName);

    if (!roomId) {
      const message = `Invalid room ID. Use ${LIMITS.MIN_ROOM_ID_LENGTH}-${LIMITS.MAX_ROOM_ID_LENGTH} letters, numbers, hyphens, or underscores.`;
      socket.emit("errorMessage", message);
      return respond({ ok: false, error: message });
    }

    if (!userName) {
      const message = `Invalid display name. Use ${LIMITS.MIN_USERNAME_LENGTH}-${LIMITS.MAX_USERNAME_LENGTH} characters.`;
      socket.emit("errorMessage", message);
      return respond({ ok: false, error: message });
    }

    // Leave any previous room cleanly before switching
    if (currentRoomId && currentRoomId !== roomId) {
      leaveCurrentRoom("left");
    }

    const result = roomManager.addUser(roomId, socket.id, userName);
    if (result.error) {
      socket.emit("errorMessage", result.error);
      return respond({ ok: false, error: result.error });
    }

    const { room, user, isNewRoom } = result;
    const isRejoin = currentRoomId === roomId;
    currentRoomId = roomId;
    currentUser = user;

    socket.join(roomId);

    const users = roomManager.getUsers(roomId);

    // Sync full room state to the joining socket
    socket.emit("roomState", {
      roomId,
      selfId: socket.id,
      isNewRoom,
      code: room.code,
      version: room.version,
      language: room.language,
      stdin: room.stdin,
      users,
      lastOutput: room.lastOutput,
      isCompiling: room.isCompiling,
      compilingBy: room.compilingBy,
    });

    // Notify everyone else of updated presence
    socket.to(roomId).emit("userJoined", users);
    if (!isRejoin) {
      socket.to(roomId).emit("toast", {
        type: "success",
        message: `${user.name} joined the room`,
      });
    }

    respond({ ok: true, roomId, selfId: socket.id, isNewRoom });
  });

  // ── codeChange ──────────────────────────────────────────────────────────────
  socket.on("codeChange", (payload = {}) => {
    const roomId = sanitizeRoomId(payload?.roomId);
    if (!roomId || roomId !== currentRoomId) return;

    const rl = rateLimiter.check(socket.id, "codeChange", 60, 2_000);
    if (!rl.allowed) return;

    if (typeof payload.code !== "string") return;
    if (payload.code.length > LIMITS.MAX_CODE_LENGTH) {
      socket.emit("toast", {
        type: "warning",
        message: `Code exceeds maximum allowed size (${Math.floor(LIMITS.MAX_CODE_LENGTH / 1000)} KB).`,
      });
      return;
    }

    const room = roomManager.getRoom(roomId);
    if (!room) return;

    room.code = payload.code;
    room.version += 1;
    room.lastActivity = Date.now();
    socket.to(roomId).emit("codeUpdate", {
      code: payload.code,
      version: room.version,
      senderId: socket.id,
    });
    // Acknowledge latest server version to the sender so clients stay aligned
    socket.emit("codeAck", { version: room.version });
  });

  // ── stdinChange ─────────────────────────────────────────────────────────────
  socket.on("stdinChange", (payload = {}) => {
    const roomId = sanitizeRoomId(payload?.roomId);
    if (!roomId || roomId !== currentRoomId) return;

    const rl = rateLimiter.check(socket.id, "stdinChange", 40, 2_000);
    if (!rl.allowed) return;

    if (typeof payload.stdin !== "string") return;
    if (payload.stdin.length > LIMITS.MAX_STDIN_LENGTH) return;

    const room = roomManager.getRoom(roomId);
    if (!room) return;

    room.stdin = payload.stdin;
    room.lastActivity = Date.now();
    socket.to(roomId).emit("stdinUpdate", {
      stdin: payload.stdin,
      senderId: socket.id,
    });
  });

  // ── typing ──────────────────────────────────────────────────────────────────
  socket.on("typing", (payload = {}) => {
    const roomId = sanitizeRoomId(payload?.roomId);
    if (!roomId || roomId !== currentRoomId || !currentUser) return;

    const rl = rateLimiter.check(socket.id, "typing", 20, 2_000);
    if (!rl.allowed) return;

    socket.to(roomId).emit("userTyping", {
      userId: socket.id,
      userName: currentUser.name,
    });
  });

  // ── languageChange ──────────────────────────────────────────────────────────
  socket.on("languageChange", (payload = {}) => {
    const roomId = sanitizeRoomId(payload?.roomId);
    if (!roomId || roomId !== currentRoomId) return;

    const rl = rateLimiter.check(socket.id, "languageChange", 15, 5_000);
    if (!rl.allowed) return;

    if (!isValidLanguage(payload.language)) return;

    const room = roomManager.getRoom(roomId);
    if (!room) return;

    room.language = payload.language;
    room.lastActivity = Date.now();

    if (payload.applyTemplate) {
      room.code = LANGUAGES[payload.language].starterCode;
      room.version += 1;
      io.to(roomId).emit("codeUpdate", {
        code: room.code,
        version: room.version,
        senderId: socket.id,
        force: true,
      });
    }

    io.to(roomId).emit("languageUpdate", {
      language: payload.language,
      changedBy: currentUser?.name || "Someone",
    });
  });

  // ── compileCode ─────────────────────────────────────────────────────────────
  socket.on("compileCode", async (payload = {}) => {
    const roomId = sanitizeRoomId(payload?.roomId);
    if (!roomId || roomId !== currentRoomId) {
      socket.emit("toast", {
        type: "error",
        message: "Join a room before running code.",
      });
      return;
    }

    const room = roomManager.getRoom(roomId);
    if (!room) return;

    if (room.isCompiling) {
      socket.emit("toast", {
        type: "info",
        message: `${room.compilingBy || "Someone"} is already running code. Please wait.`,
      });
      return;
    }

    const lastDone = lastCompileFinishedAt.get(socket.id) || 0;
    const elapsed = Date.now() - lastDone;
    if (elapsed < LIMITS.COMPILE_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((LIMITS.COMPILE_COOLDOWN_MS - elapsed) / 1000));
      socket.emit("toast", {
        type: "warning",
        message: `Please wait ${waitSec}s before running code again.`,
      });
      return;
    }

    const language = isValidLanguage(payload.language) ? payload.language : room.language;
    const code = typeof payload.code === "string" ? payload.code : room.code;
    const stdin = typeof payload.stdin === "string" ? payload.stdin : room.stdin;

    if (code.length > LIMITS.MAX_CODE_LENGTH) {
      socket.emit("toast", {
        type: "error",
        message: "Code is too large to execute.",
      });
      return;
    }

    if (stdin.length > LIMITS.MAX_STDIN_LENGTH) {
      socket.emit("toast", {
        type: "error",
        message: "Input (stdin) is too large.",
      });
      return;
    }

    // If the runner flushed unsynced edits, persist & broadcast so all users see what ran
    if (code !== room.code) {
      room.code = code;
      room.version += 1;
      socket.to(roomId).emit("codeUpdate", {
        code: room.code,
        version: room.version,
        senderId: socket.id,
      });
      socket.emit("codeAck", { version: room.version });
    }
    if (stdin !== room.stdin) {
      room.stdin = stdin;
      socket.to(roomId).emit("stdinUpdate", {
        stdin: room.stdin,
        senderId: socket.id,
      });
    }
    room.language = language;
    room.isCompiling = true;
    room.compilingBy = currentUser?.name || "Collaborator";
    room.lastActivity = Date.now();

    io.to(roomId).emit("compileStatus", {
      isCompiling: true,
      compilingBy: room.compilingBy,
    });

    try {
      const result = await executeCode({ language, code, stdin });
      const activeRoom = roomManager.getRoom(roomId);
      if (!activeRoom) return;

      activeRoom.lastOutput = result;
      activeRoom.isCompiling = false;
      activeRoom.compilingBy = null;
      lastCompileFinishedAt.set(socket.id, Date.now());

      io.to(roomId).emit("codeResponse", result);
    } catch (error) {
      // Allow immediate retry after a hard network/API failure
      lastCompileFinishedAt.delete(socket.id);

      const activeRoom = roomManager.getRoom(roomId);
      if (activeRoom) {
        activeRoom.isCompiling = false;
        activeRoom.compilingBy = null;
      }

      const isTimeout = error?.code === "ECONNABORTED" || /timeout/i.test(error?.message || "");
      const detail = isTimeout
        ? `Execution timed out after ${Math.round(LIMITS.COMPILE_TIMEOUT_MS / 1000)}s.`
        : error?.response?.data?.message ||
          error?.message ||
          "Code execution service is temporarily unavailable.";

      const failureResult = {
        provider: getProviderInfo().provider,
        compiler: "",
        language,
        stdout: "",
        stderr: detail,
        compilerError: "",
        output: `Execution Error: ${detail}`,
        exitCode: null,
        signal: null,
        status: "error",
        durationMs: 0,
        executedAt: new Date().toISOString(),
      };

      if (activeRoom) {
        activeRoom.lastOutput = failureResult;
      }

      io.to(roomId).emit("codeResponse", failureResult);
    } finally {
      const activeRoom = roomManager.getRoom(roomId);
      if (activeRoom && activeRoom.isCompiling) {
        activeRoom.isCompiling = false;
        activeRoom.compilingBy = null;
      }
      io.to(roomId).emit("compileStatus", {
        isCompiling: false,
        compilingBy: null,
      });
    }
  });

  // ── clearOutput ─────────────────────────────────────────────────────────────
  socket.on("clearOutput", (payload = {}) => {
    const roomId = sanitizeRoomId(payload?.roomId);
    if (!roomId || roomId !== currentRoomId) return;
    const room = roomManager.getRoom(roomId);
    if (!room) return;
    room.lastOutput = null;
    io.to(roomId).emit("outputCleared");
  });

  // ── leaveRoom ───────────────────────────────────────────────────────────────
  socket.on("leaveRoom", (payloadOrAck, maybeAck) => {
    leaveCurrentRoom("left");
    const ack = typeof payloadOrAck === "function" ? payloadOrAck : maybeAck;
    if (typeof ack === "function") ack({ ok: true });
  });

  // ── disconnect ──────────────────────────────────────────────────────────────
  socket.on("disconnect", () => {
    leaveCurrentRoom("disconnected");
    rateLimiter.clearSocket(socket.id);
    lastCompileFinishedAt.delete(socket.id);
  });
});

// ─── Static File Serving (Frontend Production Build) ──────────────────────────
const hasDist = fs.existsSync(path.join(FRONTEND_DIST_DIR, "index.html"));

if (hasDist) {
  app.use(
    "/assets",
    express.static(path.join(FRONTEND_DIST_DIR, "assets"), {
      maxAge: "1y",
      immutable: true,
      etag: false,
      lastModified: false,
    })
  );

  app.use(
    express.static(FRONTEND_DIST_DIR, {
      maxAge: "1h",
      etag: true,
    })
  );

  app.get("/{*splat}", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    res.set("Cache-Control", "public, max-age=60");
    res.sendFile(path.join(FRONTEND_DIST_DIR, "index.html"));
  });
} else {
  app.get("/", (req, res) => {
    res.json({
      service: "CodeJunction Backend",
      status: "ok",
      note: "Frontend production build not found. Run `npm run build` or start the Vite dev server.",
    });
  });
}

// 404 handler for unknown API routes
app.use("/api", (req, res) => {
  res.status(404).json({ error: "API endpoint not found" });
});

// ─── Optional Keep-Alive Ping (Render free tier only) ─────────────────────────
let keepAliveTimer = null;
if (KEEP_ALIVE_URL) {
  const pingTarget = `${KEEP_ALIVE_URL.replace(/\/+$/, "")}/api/health`;
  keepAliveTimer = setInterval(() => {
    axios.get(pingTarget, { timeout: 10_000 }).catch(() => {});
  }, 14 * 60 * 1000);
  if (keepAliveTimer.unref) keepAliveTimer.unref();
}

// ─── Graceful Shutdown ────────────────────────────────────────────────────────
function shutdown(signal) {
  console.log(`\n${signal} received. Shutting down gracefully...`);
  if (keepAliveTimer) clearInterval(keepAliveTimer);
  roomManager.destroy();
  io.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

server.listen(PORT, () => {
  console.log(
    `CodeJunction server listening on port ${PORT} (${process.env.NODE_ENV || "development"}) | Execution provider: ${getProviderInfo().provider}`
  );
});
