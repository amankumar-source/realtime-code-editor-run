import axios from "axios";
import {
  EXECUTION_PROVIDER,
  LANGUAGES,
  LIMITS,
  PISTON_API_KEY,
  PISTON_API_URL,
  WANDBOX_API_URL,
} from "../config.js";

const COMPILER_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

let compilerCache = {
  fetchedAt: 0,
  map: new Map(),
};

function compareVersionsDesc(a, b) {
  const partsA = a.split(/[.+]/).map((n) => parseInt(n, 10) || 0);
  const partsB = b.split(/[.+]/).map((n) => parseInt(n, 10) || 0);
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const diff = (partsB[i] || 0) - (partsA[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Dynamically discovers the latest stable Wandbox compiler for each configured
 * language so version bumps (like Python 3.12.7 -> 3.12.16) never break execution.
 */
async function resolveWandboxCompiler(langConfig) {
  const now = Date.now();
  const cacheStale = now - compilerCache.fetchedAt > COMPILER_CACHE_TTL_MS;

  if (cacheStale || compilerCache.map.size === 0) {
    try {
      const { data } = await axios.get(`${WANDBOX_API_URL}/list.json`, {
        timeout: 8000,
      });

      if (Array.isArray(data)) {
        const nextMap = new Map();
        const names = data.map((entry) => entry?.name).filter(Boolean);

        for (const [id, cfg] of Object.entries(LANGUAGES)) {
          const matches = names
            .map((name) => {
              const m = name.match(cfg.wandboxMatch);
              return m ? { name, version: m[1] } : null;
            })
            .filter(Boolean)
            .sort((a, b) => compareVersionsDesc(a.version, b.version));

          if (matches.length > 0) {
            nextMap.set(id, matches[0].name);
          } else {
            nextMap.set(id, cfg.wandboxFallback);
          }
        }

        compilerCache = { fetchedAt: now, map: nextMap };
      }
    } catch {
      // Keep previous cache or fall back to static compiler names
      if (compilerCache.map.size === 0) {
        compilerCache.fetchedAt = now - COMPILER_CACHE_TTL_MS + 60_000; // retry in 1 min
      }
    }
  }

  return compilerCache.map.get(langConfig.id) || langConfig.wandboxFallback;
}

function formatJavaCodeForWandbox(code) {
  // Wandbox compiles Java into a single source file (prog.java).
  // Remove `public` only on top-level `class Main` declarations so it compiles
  // without altering string literals or inline comments.
  return code.replace(/^(\s*)public(\s+class\s+Main\b)/gm, "$1$2");
}

function shouldRetry(error) {
  if (!error) return false;
  const retryCodes = new Set(["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "ECONNABORTED"]);
  if (retryCodes.has(error.code)) return true;
  const status = error.response?.status;
  return status === 502 || status === 503 || status === 504;
}

async function runWithWandbox({ language, code, stdin }) {
  const langConfig = LANGUAGES[language];
  const compiler = await resolveWandboxCompiler(langConfig);
  const preparedCode = language === "java" ? formatJavaCodeForWandbox(code) : code;

  const start = Date.now();
  let lastError;

  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      const response = await axios.post(
        `${WANDBOX_API_URL}/compile.json`,
        {
          code: preparedCode,
          compiler,
          stdin: stdin || "",
        },
        {
          timeout: LIMITS.COMPILE_TIMEOUT_MS,
          headers: { "Content-Type": "application/json" },
        }
      );

      const durationMs = Date.now() - start;
      const data = response.data || {};

      const stdout = data.program_output || "";
      const stderr = data.program_error || "";
      const compilerError = data.compiler_error || "";
      const compilerOutput = data.compiler_output || "";
      const exitCode = data.status !== undefined ? Number(data.status) : null;
      const signal = data.signal || null;

      const parts = [];
      if (compilerError) parts.push(compilerError.trimEnd());
      if (stdout) parts.push(stdout.trimEnd());
      if (stderr) parts.push(stderr.trimEnd());
      if (parts.length === 0 && compilerOutput) parts.push(compilerOutput.trimEnd());

      const combinedOutput =
        parts.join("\n") ||
        (signal
          ? `Process terminated by signal: ${signal}`
          : exitCode === 0
            ? ""
            : "Execution failed with no output.");

      const hasError = Boolean(compilerError) || Boolean(signal) || (exitCode !== null && exitCode !== 0);

      return {
        provider: "wandbox",
        compiler,
        language,
        stdout,
        stderr,
        compilerError,
        output: combinedOutput,
        exitCode,
        signal,
        status: hasError ? "error" : "success",
        durationMs,
        executedAt: new Date().toISOString(),
      };
    } catch (err) {
      lastError = err;
      if (attempt === 2 || !shouldRetry(err)) {
        break;
      }
      await new Promise((res) => setTimeout(res, 750 * (attempt + 1)));
    }
  }

  throw lastError;
}

async function runWithPiston({ language, code, stdin }) {
  const langConfig = LANGUAGES[language];
  const start = Date.now();
  const headers = { "Content-Type": "application/json" };
  if (PISTON_API_KEY) {
    headers.Authorization = `Bearer ${PISTON_API_KEY}`;
  }

  const response = await axios.post(
    `${PISTON_API_URL}/execute`,
    {
      language: langConfig.pistonLanguage,
      version: "*",
      files: [{ name: langConfig.fileName, content: code }],
      stdin: stdin || "",
    },
    {
      timeout: LIMITS.COMPILE_TIMEOUT_MS,
      headers,
    }
  );

  const durationMs = Date.now() - start;
  const data = response.data || {};
  const compile = data.compile || {};
  const run = data.run || {};

  const compilerError = compile.stderr || "";
  const stdout = run.stdout || "";
  const stderr = run.stderr || "";
  const exitCode =
    typeof compile.code === "number" && compile.code !== 0
      ? compile.code
      : typeof run.code === "number"
        ? run.code
        : null;
  const signal = run.signal || compile.signal || null;

  const parts = [];
  if (compilerError) parts.push(compilerError.trimEnd());
  if (stdout) parts.push(stdout.trimEnd());
  if (stderr) parts.push(stderr.trimEnd());
  const combinedOutput =
    parts.join("\n") || run.output || (exitCode === 0 ? "" : "Execution failed with no output.");

  const hasError = Boolean(compilerError) || Boolean(signal) || (exitCode !== null && exitCode !== 0);

  return {
    provider: "piston",
    compiler: `${data.language || language} ${data.version || ""}`.trim(),
    language,
    stdout,
    stderr,
    compilerError,
    output: combinedOutput,
    exitCode,
    signal,
    status: hasError ? "error" : "success",
    durationMs,
    executedAt: new Date().toISOString(),
  };
}

export async function executeCode({ language, code, stdin = "" }) {
  if (!LANGUAGES[language]) {
    throw new Error(`Unsupported language: "${language}"`);
  }

  if (EXECUTION_PROVIDER === "piston") {
    return runWithPiston({ language, code, stdin });
  }

  return runWithWandbox({ language, code, stdin });
}

export function getProviderInfo() {
  return {
    provider: EXECUTION_PROVIDER,
    endpoint: EXECUTION_PROVIDER === "piston" ? PISTON_API_URL : WANDBOX_API_URL,
  };
}
