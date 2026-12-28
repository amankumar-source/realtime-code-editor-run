import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import {
  DEFAULT_EDITOR_SETTINGS,
  DEFAULT_LANGUAGE,
  LANGUAGES,
  ROOM_ID_PATTERN,
  STORAGE_KEYS,
  generateRoomId,
} from "./config/constants";
import { copyToClipboard, socket } from "./services/socket";
import { registerMonacoThemes } from "./config/monacoThemes";
import { useMediaQuery } from "./hooks/useMediaQuery";
import JoinScreen from "./components/JoinScreen";
import Sidebar from "./components/Sidebar";
import WorkspaceHeader from "./components/WorkspaceHeader";
import ConsolePanel from "./components/ConsolePanel";
import StatusBar from "./components/StatusBar";
import ToastContainer from "./components/ToastContainer";
import ConfirmModal from "./components/ConfirmModal";
import { FileCodeIcon, SpinnerIcon, TerminalIcon, UsersIcon } from "./components/Icons";
import "./styles/theme.css";
import "./App.css";

const readStoredJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
};

const readInitialRoomFromUrl = () => {
  try {
    const params = new URLSearchParams(window.location.search);
    const param = (params.get("room") || "").trim();
    return ROOM_ID_PATTERN.test(param) ? param : "";
  } catch {
    return "";
  }
};

const App = () => {
  const initialUrlRoom = useMemo(() => readInitialRoomFromUrl(), []);

  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.theme);
      return saved === "light" || saved === "dark" ? saved : "dark";
    } catch {
      return "dark";
    }
  });

  const [joined, setJoined] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [roomId, setRoomId] = useState(initialUrlRoom);
  const [userName, setUserName] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.userName) || "";
    } catch {
      return "";
    }
  });
  const [selfId, setSelfId] = useState("");
  const [language, setLanguage] = useState(DEFAULT_LANGUAGE);
  const [code, setCode] = useState(LANGUAGES[DEFAULT_LANGUAGE].starterCode);
  const [stdin, setStdin] = useState("");
  const [users, setUsers] = useState([]);
  const [typingMap, setTypingMap] = useState({});
  const [executionResult, setExecutionResult] = useState(null);
  const [isCompiling, setIsCompiling] = useState(false);
  const [compilingBy, setCompilingBy] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState(
    socket.connected ? "Connected" : "Connecting..."
  );
  const [toasts, setToasts] = useState([]);
  const [editorSettings, setEditorSettings] = useState(() =>
    readStoredJson(STORAGE_KEYS.editorSettings, DEFAULT_EDITOR_SETTINGS)
  );
  const [cursorPosition, setCursorPosition] = useState({ line: 1, column: 1 });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [consoleHeight, setConsoleHeight] = useState(210);
  const [consoleCollapsed, setConsoleCollapsed] = useState(false);
  const [consoleTab, setConsoleTab] = useState("output");
  const [mobileView, setMobileView] = useState("code");
  const [confirmModal, setConfirmModal] = useState(null);

  const isMobile = useMediaQuery("(max-width: 768px)");

  // Stable refs prevent stale closures & avoid tearing down Socket.IO listeners on resize
  const joinedRef = useRef(joined);
  const roomIdRef = useRef(roomId);
  const userNameRef = useRef(userName);
  const codeRef = useRef(code);
  const stdinRef = useRef(stdin);
  const languageRef = useRef(language);
  const isMobileRef = useRef(isMobile);
  const serverVersionRef = useRef(0);
  const lastAppliedCodeRef = useRef(LANGUAGES[DEFAULT_LANGUAGE].starterCode);
  const hadConnectedOnceRef = useRef(false);
  const codeEmitTimerRef = useRef(null);
  const stdinEmitTimerRef = useRef(null);
  const lastTypingEmitRef = useRef(0);
  const typingTimersRef = useRef(new Map());
  const toastTimersRef = useRef(new Map());
  const editorInstanceRef = useRef(null);
  const isResizingRef = useRef(false);

  useEffect(() => {
    joinedRef.current = joined;
    roomIdRef.current = roomId;
    userNameRef.current = userName;
    codeRef.current = code;
    stdinRef.current = stdin;
    languageRef.current = language;
    isMobileRef.current = isMobile;
  }, [joined, roomId, userName, code, stdin, language, isMobile]);

  // ── Toast helpers ──────────────────────────────────────────────────────────
  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
  }, []);

  const addToast = useCallback(
    (message, type = "info", duration = 3000) => {
      if (!message) return;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      const timer = setTimeout(() => dismissToast(id), duration);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  // ── Apply remote code cleanly while preserving cursor position ─────────────
  const applyRemoteCode = useCallback((nextCode, nextVersion, force = false) => {
    if (typeof nextCode !== "string") return;
    if (!force && typeof nextVersion === "number" && nextVersion < serverVersionRef.current) {
      return;
    }
    if (typeof nextVersion === "number") {
      serverVersionRef.current = nextVersion;
    }

    lastAppliedCodeRef.current = nextCode;
    codeRef.current = nextCode;

    const editor = editorInstanceRef.current;
    const model = editor?.getModel?.();
    if (editor && model) {
      if (model.getValue() === nextCode) return;
      const prevSelection = editor.getSelection();
      const prevScrollTop = editor.getScrollTop();

      model.pushEditOperations(
        [],
        [
          {
            range: model.getFullModelRange(),
            text: nextCode,
          },
        ],
        () => (prevSelection ? [prevSelection] : null)
      );

      if (prevSelection) {
        editor.setSelection(prevSelection);
      }
      editor.setScrollTop(prevScrollTop);
    }

    setCode(nextCode);
  }, []);

  // ── Persist theme & editor settings ────────────────────────────────────────
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.editorSettings,
        JSON.stringify(editorSettings)
      );
    } catch {
      // ignore storage errors
    }
  }, [editorSettings]);

  // ── Typing helper ──────────────────────────────────────────────────────────
  const clearTypingUser = useCallback((userId) => {
    const existing = typingTimersRef.current.get(userId);
    if (existing) {
      clearTimeout(existing);
      typingTimersRef.current.delete(userId);
    }
    setTypingMap((prev) => {
      if (!(userId in prev)) return prev;
      const next = { ...prev };
      delete next[userId];
      return next;
    });
  }, []);

  // ── Socket lifecycle & room synchronization (never re-binds on resize) ─────
  useEffect(() => {
    const handleConnect = () => {
      setConnectionStatus("Connected");
      const isReconnect = hadConnectedOnceRef.current;
      hadConnectedOnceRef.current = true;

      if (isReconnect && joinedRef.current && roomIdRef.current && userNameRef.current) {
        socket.emit(
          "join",
          { roomId: roomIdRef.current, userName: userNameRef.current },
          (res) => {
            if (res?.ok) {
              setSelfId(res.selfId);
              addToast("Reconnected to room", "success", 2200);
            } else if (res?.error) {
              addToast(res.error, "error");
            }
          }
        );
      }
    };

    const handleDisconnect = (reason) => {
      setConnectionStatus(
        reason === "io client disconnect" ? "Disconnected" : "Reconnecting..."
      );
    };

    const handleConnectError = () => {
      setConnectionStatus("Connection Failed");
    };

    const handleRoomState = (state) => {
      if (!state) return;
      if (state.selfId) setSelfId(state.selfId);
      if (Array.isArray(state.users)) setUsers(state.users);

      // If the server restarted while this user was already editing inside the room,
      // preserve their local buffer instead of wiping it with default starter code.
      const shouldPreserveLocal =
        joinedRef.current &&
        state.isNewRoom &&
        Array.isArray(state.users) &&
        state.users.length === 1 &&
        codeRef.current &&
        codeRef.current.trim().length > 0 &&
        codeRef.current !== state.code;

      if (shouldPreserveLocal) {
        serverVersionRef.current = state.version || 0;
        socket.emit("codeChange", {
          roomId: state.roomId,
          code: codeRef.current,
        });
        if (languageRef.current && languageRef.current !== state.language) {
          socket.emit("languageChange", {
            roomId: state.roomId,
            language: languageRef.current,
            applyTemplate: false,
          });
        }
        if (stdinRef.current) {
          socket.emit("stdinChange", {
            roomId: state.roomId,
            stdin: stdinRef.current,
          });
        }
        return;
      }

      if (state.language && LANGUAGES[state.language]) {
        setLanguage(state.language);
      }
      if (typeof state.code === "string") {
        applyRemoteCode(state.code, state.version ?? 0, true);
      }
      if (typeof state.stdin === "string") {
        setStdin(state.stdin);
      }
      setExecutionResult(state.lastOutput || null);
      setIsCompiling(Boolean(state.isCompiling));
      setCompilingBy(state.compilingBy || null);
    };

    const handleUserJoined = (nextUsers) => {
      if (Array.isArray(nextUsers)) setUsers(nextUsers);
    };

    const handleCodeAck = (ack) => {
      if (typeof ack?.version === "number" && ack.version > serverVersionRef.current) {
        serverVersionRef.current = ack.version;
      }
    };

    const handleCodeUpdate = (payload) => {
      const nextCode = typeof payload === "string" ? payload : payload?.code;
      const nextVersion = typeof payload === "object" ? payload?.version : undefined;
      const force = Boolean(payload?.force);
      applyRemoteCode(nextCode, nextVersion, force);
    };

    const handleStdinUpdate = (payload) => {
      if (typeof payload?.stdin === "string") {
        setStdin(payload.stdin);
      }
    };

    const handleLanguageUpdate = (payload) => {
      const nextLang = typeof payload === "string" ? payload : payload?.language;
      if (!nextLang || !LANGUAGES[nextLang]) return;
      setLanguage(nextLang);
      if (payload?.changedBy) {
        addToast(
          `${payload.changedBy} switched to ${LANGUAGES[nextLang].label}`,
          "info",
          2200
        );
      }
    };

    const handleUserTyping = ({ userId, userName: typingName } = {}) => {
      if (!userId) return;
      setTypingMap((prev) => ({ ...prev, [userId]: typingName || "Someone" }));
      const prevTimer = typingTimersRef.current.get(userId);
      if (prevTimer) clearTimeout(prevTimer);
      typingTimersRef.current.set(
        userId,
        setTimeout(() => clearTypingUser(userId), 1800)
      );
    };

    const handleUserTypingStop = ({ userId } = {}) => {
      if (userId) clearTypingUser(userId);
    };

    const handleCompileStatus = ({ isCompiling: running, compilingBy: by } = {}) => {
      setIsCompiling(Boolean(running));
      setCompilingBy(by || null);
      if (running) {
        setConsoleCollapsed(false);
        setConsoleTab("output");
      }
    };

    const handleCodeResponse = (response) => {
      if (!response) return;
      setExecutionResult(response);
      setIsCompiling(false);
      setCompilingBy(null);
      setConsoleCollapsed(false);
      setConsoleTab("output");
      if (isMobileRef.current) {
        setMobileView("console");
      }
    };

    const handleOutputCleared = () => setExecutionResult(null);

    const handleToast = (payload) => {
      if (typeof payload === "string") {
        addToast(payload, "info");
      } else if (payload?.message) {
        addToast(payload.message, payload.type || "info");
      }
    };

    const handleErrorMessage = (msg) => {
      if (msg) addToast(msg, "error", 4000);
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("roomState", handleRoomState);
    socket.on("userJoined", handleUserJoined);
    socket.on("codeAck", handleCodeAck);
    socket.on("codeUpdate", handleCodeUpdate);
    socket.on("stdinUpdate", handleStdinUpdate);
    socket.on("languageUpdate", handleLanguageUpdate);
    socket.on("userTyping", handleUserTyping);
    socket.on("userTypingStop", handleUserTypingStop);
    socket.on("compileStatus", handleCompileStatus);
    socket.on("codeResponse", handleCodeResponse);
    socket.on("outputCleared", handleOutputCleared);
    socket.on("toast", handleToast);
    socket.on("errorMessage", handleErrorMessage);

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);
      socket.off("roomState", handleRoomState);
      socket.off("userJoined", handleUserJoined);
      socket.off("codeAck", handleCodeAck);
      socket.off("codeUpdate", handleCodeUpdate);
      socket.off("stdinUpdate", handleStdinUpdate);
      socket.off("languageUpdate", handleLanguageUpdate);
      socket.off("userTyping", handleUserTyping);
      socket.off("userTypingStop", handleUserTypingStop);
      socket.off("compileStatus", handleCompileStatus);
      socket.off("codeResponse", handleCodeResponse);
      socket.off("outputCleared", handleOutputCleared);
      socket.off("toast", handleToast);
      socket.off("errorMessage", handleErrorMessage);
    };
  }, [addToast, applyRemoteCode, clearTypingUser]);

  // Flush pending edit & notify server on tab close
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (joinedRef.current && roomIdRef.current) {
        if (codeEmitTimerRef.current) {
          clearTimeout(codeEmitTimerRef.current);
          socket.emit("codeChange", {
            roomId: roomIdRef.current,
            code: codeRef.current,
          });
        }
        socket.emit("leaveRoom");
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  // Cleanup all timers on unmount
  useEffect(() => {
    const typingTimers = typingTimersRef.current;
    const toastTimers = toastTimersRef.current;
    return () => {
      clearTimeout(codeEmitTimerRef.current);
      clearTimeout(stdinEmitTimerRef.current);
      typingTimers.forEach((t) => clearTimeout(t));
      typingTimers.clear();
      toastTimers.forEach((t) => clearTimeout(t));
      toastTimers.clear();
    };
  }, []);

  // ── Room Actions ───────────────────────────────────────────────────────────
  const handleGenerateRoomId = useCallback(() => {
    setRoomId(generateRoomId());
  }, []);

  const joinRoom = useCallback(
    (targetRoomId, targetUserName) => {
      setIsJoining(true);
      try {
        localStorage.setItem(STORAGE_KEYS.userName, targetUserName);
      } catch {
        // ignore
      }

      if (!socket.connected) {
        socket.connect();
      }

      let settled = false;
      const fallbackTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          setIsJoining(false);
          addToast(
            "Unable to reach the server. Verify the backend is running.",
            "error",
            4500
          );
        }
      }, 8000);

      socket.emit(
        "join",
        { roomId: targetRoomId, userName: targetUserName },
        (res) => {
          if (settled) return;
          settled = true;
          clearTimeout(fallbackTimer);
          setIsJoining(false);

          if (!res?.ok) {
            addToast(res?.error || "Could not join room.", "error", 4000);
            return;
          }

          setRoomId(res.roomId);
          setUserName(targetUserName);
          setSelfId(res.selfId);
          setJoined(true);
          setMobileView("code");

          try {
            const url = new URL(window.location.href);
            url.searchParams.set("room", res.roomId);
            window.history.replaceState({}, "", url.toString());
          } catch {
            // ignore
          }
        }
      );
    },
    [addToast]
  );

  const performLeaveRoom = useCallback(() => {
    clearTimeout(codeEmitTimerRef.current);
    clearTimeout(stdinEmitTimerRef.current);
    typingTimersRef.current.forEach((t) => clearTimeout(t));
    typingTimersRef.current.clear();

    socket.emit("leaveRoom");
    serverVersionRef.current = 0;
    lastAppliedCodeRef.current = LANGUAGES[DEFAULT_LANGUAGE].starterCode;
    setJoined(false);
    setRoomId("");
    setSelfId("");
    setUsers([]);
    setTypingMap({});
    setExecutionResult(null);
    setIsCompiling(false);
    setCompilingBy(null);
    setStdin("");
    setLanguage(DEFAULT_LANGUAGE);
    setCode(LANGUAGES[DEFAULT_LANGUAGE].starterCode);
    setConfirmModal(null);

    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("room");
      window.history.replaceState({}, "", url.toString());
    } catch {
      // ignore
    }
  }, []);

  const requestLeaveRoom = useCallback(() => {
    setConfirmModal({
      title: "Leave room?",
      description:
        "You can rejoin with the same Room ID while other collaborators are connected.",
      confirmLabel: "Leave",
      variant: "danger",
      onConfirm: performLeaveRoom,
    });
  }, [performLeaveRoom]);

  const copyRoomId = useCallback(async () => {
    try {
      await copyToClipboard(roomId);
      addToast("Room ID copied", "success", 1800);
      return true;
    } catch {
      addToast("Failed to copy Room ID", "error", 2400);
      return false;
    }
  }, [roomId, addToast]);

  const shareInviteLink = useCallback(async () => {
    try {
      const url = new URL(window.location.origin + window.location.pathname);
      url.searchParams.set("room", roomId);
      await copyToClipboard(url.toString());
      addToast("Invite link copied", "success", 2000);
      return true;
    } catch {
      addToast("Failed to copy invite link", "error", 2400);
      return false;
    }
  }, [roomId, addToast]);

  const copyCode = useCallback(async () => {
    try {
      await copyToClipboard(codeRef.current);
      addToast("Code copied to clipboard", "success", 1800);
      return true;
    } catch {
      addToast("Failed to copy code", "error", 2400);
      return false;
    }
  }, [addToast]);

  // ── Code / Stdin / Language Sync ───────────────────────────────────────────
  const handleCodeChange = useCallback((newCode = "") => {
    // Ignore echoes of remote edits applied via pushEditOperations or state sync
    if (newCode === lastAppliedCodeRef.current) return;

    lastAppliedCodeRef.current = newCode;
    codeRef.current = newCode;
    setCode(newCode);

    if (!joinedRef.current || !roomIdRef.current) return;

    clearTimeout(codeEmitTimerRef.current);
    codeEmitTimerRef.current = setTimeout(() => {
      codeEmitTimerRef.current = null;
      socket.emit("codeChange", {
        roomId: roomIdRef.current,
        code: newCode,
      });
    }, 60);

    const now = Date.now();
    if (now - lastTypingEmitRef.current > 600) {
      lastTypingEmitRef.current = now;
      socket.emit("typing", { roomId: roomIdRef.current });
    }
  }, []);

  const handleStdinChange = useCallback((nextStdin) => {
    setStdin(nextStdin);
    if (!joinedRef.current || !roomIdRef.current) return;

    clearTimeout(stdinEmitTimerRef.current);
    stdinEmitTimerRef.current = setTimeout(() => {
      stdinEmitTimerRef.current = null;
      socket.emit("stdinChange", {
        roomId: roomIdRef.current,
        stdin: nextStdin,
      });
    }, 100);
  }, []);

  const handleLanguageChange = useCallback((nextLang) => {
    if (!LANGUAGES[nextLang]) return;

    // Flush any pending edit before switching language
    if (codeEmitTimerRef.current) {
      clearTimeout(codeEmitTimerRef.current);
      codeEmitTimerRef.current = null;
      socket.emit("codeChange", {
        roomId: roomIdRef.current,
        code: codeRef.current,
      });
    }

    const currentStarter = LANGUAGES[languageRef.current]?.starterCode?.trim();
    const isUnmodified =
      !codeRef.current.trim() || codeRef.current.trim() === currentStarter;

    setLanguage(nextLang);
    socket.emit("languageChange", {
      roomId: roomIdRef.current,
      language: nextLang,
      applyTemplate: isUnmodified,
    });
  }, []);

  const handleLoadTemplate = useCallback(() => {
    const targetLang = LANGUAGES[languageRef.current] || LANGUAGES.javascript;
    setConfirmModal({
      title: `Reset to ${targetLang.label} starter?`,
      description:
        "This replaces the current code in the shared room with the default starter template.",
      confirmLabel: "Reset code",
      variant: "primary",
      onConfirm: () => {
        setConfirmModal(null);
        socket.emit("languageChange", {
          roomId: roomIdRef.current,
          language: languageRef.current,
          applyTemplate: true,
        });
      },
    });
  }, []);

  const runCode = useCallback(() => {
    if (!joinedRef.current || !roomIdRef.current || isCompiling) return;
    if (!socket.connected) {
      addToast("Disconnected from server. Reconnecting...", "error");
      return;
    }

    clearTimeout(codeEmitTimerRef.current);
    codeEmitTimerRef.current = null;
    clearTimeout(stdinEmitTimerRef.current);
    stdinEmitTimerRef.current = null;

    socket.emit("compileCode", {
      roomId: roomIdRef.current,
      language: languageRef.current,
      code: codeRef.current,
      stdin: stdinRef.current,
    });
  }, [isCompiling, addToast]);

  const clearOutput = useCallback(() => {
    setExecutionResult(null);
    if (joinedRef.current && roomIdRef.current) {
      socket.emit("clearOutput", { roomId: roomIdRef.current });
    }
  }, []);

  const downloadCode = useCallback(() => {
    const lang = LANGUAGES[languageRef.current] || LANGUAGES.javascript;
    const blob = new Blob([codeRef.current], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = lang.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    addToast(`Downloaded ${lang.fileName}`, "success", 1800);
  }, [addToast]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const updateEditorSettings = useCallback((patch) => {
    setEditorSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // ── Keyboard Shortcuts ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!joined) return;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        runCode();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        downloadCode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [joined, runCode, downloadCode]);

  // ── Console Drag Resize ────────────────────────────────────────────────────
  const handleResizeStart = useCallback(
    (e) => {
      e.preventDefault();
      isResizingRef.current = true;
      const startY = "touches" in e ? e.touches[0].clientY : e.clientY;
      const startHeight = consoleCollapsed ? 40 : consoleHeight;

      const onMove = (moveEvent) => {
        if (!isResizingRef.current) return;
        const clientY =
          "touches" in moveEvent ? moveEvent.touches[0].clientY : moveEvent.clientY;
        const delta = startY - clientY;
        const nextHeight = Math.max(
          110,
          Math.min(Math.floor(window.innerHeight * 0.6), startHeight + delta)
        );
        setConsoleCollapsed(false);
        setConsoleHeight(nextHeight);
      };

      const onEnd = () => {
        isResizingRef.current = false;
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onEnd);
        window.removeEventListener("touchmove", onMove);
        window.removeEventListener("touchend", onEnd);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onEnd);
      window.addEventListener("touchmove", onMove, { passive: true });
      window.addEventListener("touchend", onEnd);
    },
    [consoleCollapsed, consoleHeight]
  );

  // ── Monaco Setup ───────────────────────────────────────────────────────────
  const handleEditorMount = useCallback((editor) => {
    editorInstanceRef.current = editor;
    editor.onDidChangeCursorPosition((e) => {
      setCursorPosition({
        line: e.position.lineNumber,
        column: e.position.column,
      });
    });
  }, []);

  const editorOptions = useMemo(
    () => ({
      minimap: { enabled: editorSettings.minimap },
      fontSize: isMobile ? Math.min(editorSettings.fontSize, 14) : editorSettings.fontSize,
      fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
      fontLigatures: false,
      wordWrap: editorSettings.wordWrap,
      tabSize: editorSettings.tabSize,
      scrollBeyondLastLine: false,
      automaticLayout: true,
      padding: { top: 12, bottom: 12 },
      renderLineHighlight: "line",
      bracketPairColorization: { enabled: true },
      guides: { indentation: true, bracketPairs: false },
      mouseWheelZoom: true,
      lineNumbersMinChars: isMobile ? 3 : 4,
      scrollbar: {
        useShadows: false,
        verticalScrollbarSize: 10,
        horizontalScrollbarSize: 10,
      },
    }),
    [editorSettings, isMobile]
  );

  const monacoTheme = theme === "dark" ? "codejunction-dark" : "codejunction-light";
  const currentLang = LANGUAGES[language] || LANGUAGES.javascript;
  const typingUserIds = useMemo(() => Object.keys(typingMap), [typingMap]);
  const typingNames = useMemo(() => Object.values(typingMap), [typingMap]);

  if (!joined) {
    return (
      <>
        <JoinScreen
          roomId={roomId}
          userName={userName}
          onRoomIdChange={setRoomId}
          onUserNameChange={setUserName}
          onGenerateRoomId={handleGenerateRoomId}
          onJoin={joinRoom}
          isJoining={isJoining}
          connectionStatus={connectionStatus}
          theme={theme}
          onToggleTheme={toggleTheme}
          invitedFromUrl={Boolean(initialUrlRoom)}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="workspace">
      <WorkspaceHeader
        language={language}
        users={users}
        theme={theme}
        onToggleTheme={toggleTheme}
        onRunCode={runCode}
        isCompiling={isCompiling}
        isConnected={connectionStatus === "Connected"}
        onCopyCode={copyCode}
        onDownload={downloadCode}
        onShareLink={shareInviteLink}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        isMobile={isMobile}
      />

      {isMobile && (
        <nav className="mobile-tabs" aria-label="Workspace views">
          <button
            type="button"
            className={`mobile-tab ${mobileView === "code" ? "is-active" : ""}`}
            onClick={() => setMobileView("code")}
          >
            <FileCodeIcon size={13} />
            <span>Code</span>
          </button>
          <button
            type="button"
            className={`mobile-tab ${mobileView === "console" ? "is-active" : ""}`}
            onClick={() => setMobileView("console")}
          >
            <TerminalIcon size={13} />
            <span>Console</span>
            {isCompiling && <SpinnerIcon size={11} />}
          </button>
          <button
            type="button"
            className={`mobile-tab ${mobileView === "room" ? "is-active" : ""}`}
            onClick={() => setMobileView("room")}
          >
            <UsersIcon size={13} />
            <span>Room ({users.length})</span>
          </button>
        </nav>
      )}

      <div className="workspace-body">
        {((!isMobile && sidebarOpen) || (isMobile && mobileView === "room")) && (
          <Sidebar
            roomId={roomId}
            users={users}
            selfId={selfId}
            typingUserIds={typingUserIds}
            language={language}
            onLanguageChange={handleLanguageChange}
            onCopyRoomId={copyRoomId}
            onShareLink={shareInviteLink}
            onRequestLeave={requestLeaveRoom}
            editorSettings={editorSettings}
            onUpdateEditorSettings={updateEditorSettings}
            onLoadTemplate={handleLoadTemplate}
          />
        )}

        {(!isMobile || mobileView !== "room") && (
          <main className="workspace-main">
            {(!isMobile || mobileView === "code") && (
              <div className="editor-pane">
                {!isMobile && (
                  <div className="editor-tabbar" role="tablist" aria-label="Open files">
                    <div className="editor-tab is-active" role="tab" aria-selected="true">
                      <span
                        className="lang-dot"
                        style={{ backgroundColor: currentLang.accent }}
                        aria-hidden="true"
                      />
                      <span>{currentLang.fileName}</span>
                    </div>
                    <div className="editor-tabbar-meta">
                      <span>{currentLang.label}</span>
                      <span className="meta-dot" aria-hidden="true" />
                      <span>{connectionStatus === "Connected" ? "Synced" : connectionStatus}</span>
                    </div>
                  </div>
                )}
                <div className="editor-canvas">
                  <Editor
                    height="100%"
                    language={currentLang.monacoLanguage}
                    value={code}
                    beforeMount={registerMonacoThemes}
                    onChange={handleCodeChange}
                    onMount={handleEditorMount}
                    theme={monacoTheme}
                    options={editorOptions}
                    loading={
                      <div className="editor-loading">
                        <SpinnerIcon size={16} />
                        <span>Loading editor...</span>
                      </div>
                    }
                  />
                </div>
              </div>
            )}

            {(!isMobile || mobileView === "console") && (
              <ConsolePanel
                result={executionResult}
                isCompiling={isCompiling}
                compilingBy={compilingBy}
                stdin={stdin}
                onStdinChange={handleStdinChange}
                onClearOutput={clearOutput}
                height={consoleHeight}
                collapsed={consoleCollapsed}
                onToggleCollapse={() => setConsoleCollapsed((prev) => !prev)}
                onResizeStart={handleResizeStart}
                isMobile={isMobile}
                activeTab={consoleTab}
                onTabChange={setConsoleTab}
              />
            )}
          </main>
        )}
      </div>

      <StatusBar
        connectionStatus={connectionStatus}
        language={language}
        cursorPosition={cursorPosition}
        tabSize={editorSettings.tabSize}
        typingNames={typingNames}
        roomId={roomId}
      />

      <ConfirmModal
        open={Boolean(confirmModal)}
        title={confirmModal?.title || ""}
        description={confirmModal?.description || ""}
        confirmLabel={confirmModal?.confirmLabel}
        variant={confirmModal?.variant}
        onConfirm={() => confirmModal?.onConfirm?.()}
        onCancel={() => setConfirmModal(null)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export default App;
