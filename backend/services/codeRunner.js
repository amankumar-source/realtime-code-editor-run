import axios from "axios";
import {
  EXECUTION_PROVIDER,
  LANGUAGES,
  LIMITS,
  PAIZA_API_KEY,
  PAIZA_API_URL,
  PISTON_API_KEY,
  PISTON_API_URL,
  WANDBOX_API_URL,
} from "../config.js";

const COMPILER_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

const HTTP_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
  "User-Agent": "CodeJunction/1.0 (+https://github.com/amankumar-source/realtime-code-editor-run)",
};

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
        headers: {
          Accept: "application/json",
          "User-Agent": HTTP_HEADERS["User-Agent"],
        },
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

          nextMap.set(id, matches.length > 0 ? matches[0].name : cfg.wandboxFallback);
        }

        compilerCache = { fetchedAt: now, map: nextMap };
      }
    } catch {
      if (compilerCache.map.size === 0) {
        compilerCache.fetchedAt = now - COMPILER_CACHE_TTL_MS + 60_000;
      }
    }
  }

  return compilerCache.map.get(langConfig.id) || langConfig.wandboxFallback;
}

function formatJavaCodeForWandbox(code) {
  return code.replace(/^(\s*)public(\s+class\s+Main\b)/gm, "$1$2");
}

function shouldRetry(error) {
  if (!error) return false;
  const retryCodes = new Set(["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "ECONNABORTED"]);
  if (retryCodes.has(error.code)) return true;
  const status = error.response?.status;
  return status === 502 || status === 503 || status === 504;
}

function shouldFallback(error) {
  if (!error) return false;
  const status = error.response?.status;
  if (status === 403 || status === 429 || (status >= 500 && status <= 599)) {
    return true;
  }
  const networkCodes = new Set([
    "ECONNRESET",
    "ETIMEDOUT",
    "EAI_AGAIN",
    "ECONNABORTED",
    "ENOTFOUND",
    "ECONNREFUSED",
  ]);
  return networkCodes.has(error.code);
}

/**
 * Primary cloud-friendly execution engine: Paiza.io (no API key required,
 * reliable from datacenter/Render IPs, ~1.2–2.1s execution across all 6 languages).
 */
async function runWithPaiza({ language, code, stdin }) {
  const langConfig = LANGUAGES[language];
  const start = Date.now();

  const createRes = await axios.post(
    `${PAIZA_API_URL}/create`,
    {
      source_code: code,
      language: langConfig.paizaLanguage,
      input: stdin || "",
      longpoll: true,
      longpoll_timeout: 15,
      api_key: PAIZA_API_KEY,
    },
    {
      timeout: LIMITS.COMPILE_TIMEOUT_MS,
      headers: HTTP_HEADERS,
    }
  );

  let details = createRes.data || {};
  if (!details.id) {
    throw new Error("Execution service did not return a runner ID.");
  }

  // Poll briefly if longpoll returned before completion
  const deadline = start + LIMITS.COMPILE_TIMEOUT_MS;
  while (details.status !== "completed" && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 600));
    const pollRes = await axios.get(`${PAIZA_API_URL}/get_details`, {
      params: { id: details.id, api_key: PAIZA_API_KEY },
      timeout: 10_000,
      headers: {
        Accept: "application/json",
        "User-Agent": HTTP_HEADERS["User-Agent"],
      },
    });
    details = pollRes.data || {};
  }

  if (details.status !== "completed") {
    const timeoutErr = new Error("Execution timed out waiting for result.");
    timeoutErr.code = "ECONNABORTED";
    throw timeoutErr;
  }

  const durationMs = Date.now() - start;
  const compilerError = details.build_stderr || "";
  const stdout = details.stdout || "";
  const stderr = details.stderr || "";
  const buildFailed =
    details.build_result === "failure" ||
    (typeof details.build_exit_code === "number" && details.build_exit_code !== 0);

  const exitCode = buildFailed
    ? details.build_exit_code ?? 1
    : typeof details.exit_code === "number"
      ? details.exit_code
      : details.result === "success"
        ? 0
        : null;

  const parts = [];
  if (compilerError) parts.push(compilerError.trimEnd());
  if (stdout) parts.push(stdout.trimEnd());
  if (stderr) parts.push(stderr.trimEnd());

  const combinedOutput =
    parts.join("\n") ||
    (details.result === "timeout"
      ? "Execution timed out."
      : exitCode === 0
        ? ""
        : "Execution failed with no output.");

  const hasError =
    buildFailed ||
    details.result === "failure" ||
    details.result === "timeout" ||
    Boolean(compilerError && details.build_exit_code !== 0) ||
    (exitCode !== null && exitCode !== 0);

  return {
    provider: "paiza",
    compiler: `paiza:${langConfig.paizaLanguage}`,
    language,
    stdout,
    stderr,
    compilerError,
    output: combinedOutput,
    exitCode,
    signal: details.result === "timeout" ? "SIGKILL" : null,
    status: hasError ? "error" : "success",
    durationMs,
    executedAt: new Date().toISOString(),
  };
}

async function runWithWandbox({ language, code, stdin }) {
  const langConfig = LANGUAGES[language];
  const compiler = await resolveWandboxCompiler(langConfig);
  const preparedCode = language === "java" ? formatJavaCodeForWandbox(code) : code;

  const start = Date.now();
  let lastError;

  for (let attempt = 0; attempt <= 1; attempt++) {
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
          headers: HTTP_HEADERS,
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

      const hasError =
        Boolean(compilerError) || Boolean(signal) || (exitCode !== null && exitCode !== 0);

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
      if (attempt === 1 || !shouldRetry(err)) {
        break;
      }
      await new Promise((res) => setTimeout(res, 650));
    }
  }

  throw lastError;
}

async function runWithPiston({ language, code, stdin }) {
  const langConfig = LANGUAGES[language];
  const start = Date.now();
  const headers = { ...HTTP_HEADERS };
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

  const hasError =
    Boolean(compilerError) || Boolean(signal) || (exitCode !== null && exitCode !== 0);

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

  if (EXECUTION_PROVIDER === "paiza") {
    return runWithPaiza({ language, code, stdin });
  }

  if (EXECUTION_PROVIDER === "wandbox") {
    // Even if pinned to wandbox, fall back automatically if blocked (403/429/5xx)
    try {
      return await runWithWandbox({ language, code, stdin });
    } catch (err) {
      if (shouldFallback(err)) {
        return runWithPaiza({ language, code, stdin });
      }
      throw err;
    }
  }

  // Default "auto": Paiza.io first (fast & cloud-friendly), Wandbox fallback
  try {
    return await runWithPaiza({ language, code, stdin });
  } catch (err) {
    if (shouldFallback(err)) {
      return runWithWandbox({ language, code, stdin });
    }
    throw err;
  }
}

export function getProviderInfo() {
  if (EXECUTION_PROVIDER === "piston") {
    return { provider: "piston", endpoint: PISTON_API_URL };
  }
  if (EXECUTION_PROVIDER === "wandbox") {
    return { provider: "wandbox+paiza-fallback", endpoint: WANDBOX_API_URL };
  }
  if (EXECUTION_PROVIDER === "paiza") {
    return { provider: "paiza", endpoint: PAIZA_API_URL };
  }
  return { provider: "auto (paiza -> wandbox)", endpoint: PAIZA_API_URL };
}
