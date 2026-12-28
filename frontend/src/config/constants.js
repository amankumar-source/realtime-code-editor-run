const resolveSocketUrl = () => {
  if (import.meta.env.VITE_SOCKET_URL) {
    return import.meta.env.VITE_SOCKET_URL.replace(/\/+$/, "");
  }
  if (import.meta.env.DEV) {
    return "http://localhost:5000";
  }
  // When served directly by the Express backend (e.g. Render), use same origin.
  return window.location.origin;
};

export const SOCKET_URL = resolveSocketUrl();

export const generateRoomId = () => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().split("-").slice(0, 3).join("-");
  }
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
};

export const LANGUAGES = {
  javascript: {
    id: "javascript",
    label: "JavaScript",
    fileName: "main.js",
    extension: "js",
    monacoLanguage: "javascript",
    accent: "#d29922",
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
    accent: "#3b82f6",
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
    accent: "#ea580c",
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
    accent: "#6366f1",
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
    accent: "#8b949e",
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
    accent: "#f97316",
    starterCode: `// CodeJunction — Rust
fn main() {
    println!("Hello, Developer!");
}
`,
  },
};

export const LANGUAGE_LIST = Object.values(LANGUAGES);
export const DEFAULT_LANGUAGE = "javascript";

export const DEFAULT_EDITOR_SETTINGS = {
  fontSize: 14,
  wordWrap: "on",
  minimap: false,
  tabSize: 2,
};

export const STORAGE_KEYS = {
  theme: "cj_theme",
  userName: "cj_username",
  editorSettings: "cj_editor_settings",
};

export const ROOM_ID_PATTERN = /^[a-zA-Z0-9_-]{3,64}$/;
