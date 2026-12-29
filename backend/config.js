import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, "..");
export const FRONTEND_DIST_DIR = path.join(ROOT_DIR, "frontend", "dist");

export const PORT = Number(process.env.PORT) || 5000;
export const NODE_ENV = process.env.NODE_ENV || "development";
export const IS_PROD = NODE_ENV === "production";

// Comma-separated origins allowed for CORS (e.g. "https://myapp.vercel.app,http://localhost:5173")
const rawOrigins = process.env.ALLOWED_ORIGINS || "";
export const ALLOWED_ORIGINS = rawOrigins
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

// Execution provider: "auto" (default: Paiza.io -> Wandbox fallback), "paiza", "wandbox", or "piston"
export const EXECUTION_PROVIDER = (process.env.EXECUTION_PROVIDER || "auto").toLowerCase();
export const PAIZA_API_URL = (process.env.PAIZA_API_URL || "https://api.paiza.io/runners").replace(/\/+$/, "");
export const PAIZA_API_KEY = process.env.PAIZA_API_KEY || "guest";
export const PISTON_API_URL = (process.env.PISTON_API_URL || "https://emkc.org/api/v2/piston").replace(/\/+$/, "");
export const PISTON_API_KEY = process.env.PISTON_API_KEY || "";
export const WANDBOX_API_URL = (process.env.WANDBOX_API_URL || "https://wandbox.org/api").replace(/\/+$/, "");

// Optional keep-alive URL (only runs when explicitly configured or on Render in production)
export const KEEP_ALIVE_URL =
  process.env.KEEP_ALIVE_URL ||
  (IS_PROD && process.env.RENDER_EXTERNAL_URL ? process.env.RENDER_EXTERNAL_URL : "");

// Resource & validation limits
export const LIMITS = {
  MAX_ROOMS: Number(process.env.MAX_ROOMS) || 1000,
  MAX_USERS_PER_ROOM: Number(process.env.MAX_USERS_PER_ROOM) || 25,
  MAX_ROOM_ID_LENGTH: 64,
  MIN_ROOM_ID_LENGTH: 3,
  MAX_USERNAME_LENGTH: 32,
  MIN_USERNAME_LENGTH: 1,
  MAX_CODE_LENGTH: 200_000, // ~200 KB
  MAX_STDIN_LENGTH: 50_000, // ~50 KB
  MAX_HTTP_BUFFER_SIZE: 512_000, // 500 KB per Socket.IO packet
  COMPILE_TIMEOUT_MS: 25_000,
  COMPILE_COOLDOWN_MS: 1_500,
  ROOM_IDLE_TTL_MS: 30 * 60 * 1000, // 30 minutes for empty/abandoned rooms
  CLEANUP_INTERVAL_MS: 5 * 60 * 1000, // every 5 minutes
};

export const USER_COLORS = [
  "#60A5FA", // blue
  "#34D399", // emerald
  "#F472B6", // pink
  "#A78BFA", // violet
  "#FBBF24", // amber
  "#38BDF8", // sky
  "#FB7185", // rose
  "#4ADE80", // green
  "#C084FC", // purple
  "#2DD4BF", // teal
];

export const LANGUAGES = {
  javascript: {
    id: "javascript",
    label: "JavaScript",
    fileName: "main.js",
    extension: "js",
    monacoLanguage: "javascript",
    paizaLanguage: "javascript",
    wandboxMatch: /^nodejs-(\d+\.\d+\.\d+)$/,
    wandboxFallback: "nodejs-20.17.0",
    pistonLanguage: "javascript",
    starterCode: `// CodeJunction — JavaScript
function greet(name) {
  return \`Hello, \${name}!\`;
}

console.log(greet("Developer"));
`,
  },
  python: {
    id: "python",
    label: "Python",
    fileName: "main.py",
    extension: "py",
    monacoLanguage: "python",
    paizaLanguage: "python3",
    wandboxMatch: /^cpython-(3\.\d+\.\d+)$/,
    wandboxFallback: "cpython-3.12.16",
    pistonLanguage: "python",
    starterCode: `# CodeJunction — Python
def greet(name: str) -> str:
    return f"Hello, {name}!"

if __name__ == "__main__":
    print(greet("Developer"))
`,
  },
  java: {
    id: "java",
    label: "Java",
    fileName: "Main.java",
    extension: "java",
    monacoLanguage: "java",
    paizaLanguage: "java",
    wandboxMatch: /^openjdk-jdk-(\d+\+\d+)$/,
    wandboxFallback: "openjdk-jdk-22+36",
    pistonLanguage: "java",
    starterCode: `// CodeJunction — Java
public class Main {
    public static void main(String[] args) {
        System.out.println("Hello, Developer!");
    }
}
`,
  },
  cpp: {
    id: "cpp",
    label: "C++",
    fileName: "main.cpp",
    extension: "cpp",
    monacoLanguage: "cpp",
    paizaLanguage: "cpp",
    wandboxMatch: /^gcc-(\d+\.\d+\.\d+)$/,
    wandboxFallback: "gcc-13.2.0",
    pistonLanguage: "cpp",
    starterCode: `// CodeJunction — C++
#include <iostream>
#include <string>

int main() {
    std::string name = "Developer";
    std::cout << "Hello, " << name << "!" << std::endl;
    return 0;
}
`,
  },
  c: {
    id: "c",
    label: "C",
    fileName: "main.c",
    extension: "c",
    monacoLanguage: "c",
    paizaLanguage: "c",
    wandboxMatch: /^gcc-(\d+\.\d+\.\d+)-c$/,
    wandboxFallback: "gcc-13.2.0-c",
    pistonLanguage: "c",
    starterCode: `// CodeJunction — C
#include <stdio.h>

int main(void) {
    printf("Hello, Developer!\\n");
    return 0;
}
`,
  },
  rust: {
    id: "rust",
    label: "Rust",
    fileName: "main.rs",
    extension: "rs",
    monacoLanguage: "rust",
    paizaLanguage: "rust",
    wandboxMatch: /^rust-(\d+\.\d+\.\d+)$/,
    wandboxFallback: "rust-1.85.1",
    pistonLanguage: "rust",
    starterCode: `// CodeJunction — Rust
fn main() {
    println!("Hello, Developer!");
}
`,
  },
};

export const DEFAULT_LANGUAGE = "javascript";
export const LANGUAGE_LIST = Object.values(LANGUAGES);
