import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { io } = require("../../frontend/node_modules/socket.io-client");

const PORT = 5109;
const BASE = `http://127.0.0.1:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const emitAck = (socket, event, payload) =>
  new Promise((resolve) => socket.emit(event, payload, resolve));

const onceEvent = (socket, event, timeoutMs = 5000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timeout waiting for event "${event}"`)),
      timeoutMs
    );
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

const serverProc = spawn("node", ["backend/index.js"], {
  env: { ...process.env, PORT: String(PORT), NODE_ENV: "production" },
  stdio: ["ignore", "pipe", "pipe"],
});

let ready = false;
serverProc.stdout.on("data", (chunk) => {
  if (chunk.toString().includes("listening on port")) ready = true;
});
serverProc.stderr.on("data", (chunk) => {
  process.stderr.write(chunk.toString());
});

for (let i = 0; i < 40 && !ready; i++) await wait(100);
assert.ok(ready, "Backend server failed to start");

const sockets = [];
const connect = () => {
  const s = io(BASE, { transports: ["websocket"] });
  sockets.push(s);
  return new Promise((resolve, reject) => {
    s.once("connect", () => resolve(s));
    s.once("connect_error", reject);
  });
};

let passed = 0;
const test = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
};

try {
  console.log("Running CodeJunction integration tests...");

  await test("GET /api/health returns status and security headers", async () => {
    const res = await fetch(`${BASE}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-powered-by"), null);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN");
    const body = await res.json();
    assert.equal(body.status, "ok");
    assert.equal(body.activeRooms, 0);
  });

  await test("GET /api/languages returns verified languages", async () => {
    const res = await fetch(`${BASE}/api/languages`);
    assert.equal(res.status, 200);
    const body = await res.json();
    const ids = body.languages.map((l) => l.id);
    for (const reqLang of ["javascript", "python", "java", "cpp", "c", "rust"]) {
      assert.ok(ids.includes(reqLang), `Missing language ${reqLang}`);
    }
  });

  const c1 = await connect();
  const c2 = await connect();
  const outsider = await connect();

  await test("Invalid room ID and blank display name are rejected", async () => {
    const badRoom = await emitAck(c1, "join", { roomId: "bad room!", userName: "Alice" });
    assert.equal(badRoom.ok, false);
    const badName = await emitAck(c1, "join", { roomId: "valid-room", userName: "   " });
    assert.equal(badName.ok, false);
  });

  await test("Duplicate display names are tracked independently by socket ID", async () => {
    const s1P = onceEvent(c1, "roomState");
    const j1 = await emitAck(c1, "join", { roomId: "test-room-1", userName: "Alex" });
    assert.equal(j1.ok, true);
    assert.equal(j1.isNewRoom, true);
    const s1 = await s1P;
    assert.equal(s1.version, 0);

    const s2P = onceEvent(c2, "roomState");
    const j2 = await emitAck(c2, "join", { roomId: "test-room-1", userName: "Alex" });
    assert.equal(j2.ok, true);
    assert.equal(j2.isNewRoom, false);
    const s2 = await s2P;
    assert.equal(s2.users.length, 2);
    assert.notEqual(s2.users[0].id, s2.users[1].id);
  });

  await test("Outsider cannot modify or inject events into an unjoined room", async () => {
    let leaked = false;
    const onUpdate = (p) => {
      if (p.code === "UNAUTHORIZED") leaked = true;
    };
    c1.on("codeUpdate", onUpdate);
    outsider.emit("codeChange", { roomId: "test-room-1", code: "UNAUTHORIZED" });
    await wait(150);
    c1.off("codeUpdate", onUpdate);
    assert.equal(leaked, false);
  });

  await test("Versioned code, stdin, and language sync propagate cleanly", async () => {
    const ackP = onceEvent(c1, "codeAck");
    const updP = onceEvent(c2, "codeUpdate");
    c1.emit("codeChange", { roomId: "test-room-1", code: "console.log(1)" });
    const [ack, upd] = await Promise.all([ackP, updP]);
    assert.equal(ack.version, 1);
    assert.equal(upd.version, 1);
    assert.equal(upd.code, "console.log(1)");

    const stdinP = onceEvent(c2, "stdinUpdate");
    c1.emit("stdinChange", { roomId: "test-room-1", stdin: "42\n" });
    assert.equal((await stdinP).stdin, "42\n");

    const langP = onceEvent(c2, "languageUpdate");
    c1.emit("languageChange", { roomId: "test-room-1", language: "python", applyTemplate: false });
    assert.equal((await langP).language, "python");
  });

  await test("Typing event and disconnect cleanup keep second duplicate user intact", async () => {
    const typingP = onceEvent(c2, "userTyping");
    c1.emit("typing", { roomId: "test-room-1" });
    const tp = await typingP;
    assert.equal(tp.userName, "Alex");

    const usersP = onceEvent(c2, "userJoined");
    const stopP = onceEvent(c2, "userTypingStop");
    c1.disconnect();
    const [remaining, stopped] = await Promise.all([usersP, stopP]);
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].name, "Alex");
    assert.equal(stopped.userId, tp.userId);
  });

  await test("Last user leaving releases room memory completely", async () => {
    const ack = await emitAck(c2, "leaveRoom");
    assert.equal(ack.ok, true);
    await wait(150);
    const body = await (await fetch(`${BASE}/api/health`)).json();
    assert.equal(body.activeRooms, 0);
    assert.equal(body.activeUsers, 0);
  });

  console.log(`\nAll ${passed} integration tests passed.`);
} finally {
  for (const s of sockets) s.close();
  serverProc.kill("SIGTERM");
}
