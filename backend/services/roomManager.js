import { DEFAULT_LANGUAGE, LANGUAGES, LIMITS, USER_COLORS } from "../config.js";

const ROOM_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function sanitizeRoomId(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < LIMITS.MIN_ROOM_ID_LENGTH || trimmed.length > LIMITS.MAX_ROOM_ID_LENGTH) {
    return null;
  }
  if (!ROOM_ID_PATTERN.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function sanitizeUserName(raw) {
  if (typeof raw !== "string") return null;
  // Strip control characters and collapse excessive whitespace
  const cleaned = raw
    .replace(/[\x00-\x1F\x7F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (
    cleaned.length < LIMITS.MIN_USERNAME_LENGTH ||
    cleaned.length > LIMITS.MAX_USERNAME_LENGTH
  ) {
    return null;
  }
  return cleaned;
}

export function isValidLanguage(language) {
  return typeof language === "string" && Object.prototype.hasOwnProperty.call(LANGUAGES, language);
}

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.cleanupTimer = setInterval(() => this.pruneIdleRooms(), LIMITS.CLEANUP_INTERVAL_MS);
    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref();
    }
  }

  getRoom(roomId) {
    return this.rooms.get(roomId) || null;
  }

  getOrCreateRoom(roomId) {
    let room = this.rooms.get(roomId);
    let isNewRoom = false;
    if (!room) {
      if (this.rooms.size >= LIMITS.MAX_ROOMS) {
        return { room: null, isNewRoom: false };
      }
      isNewRoom = true;
      room = {
        id: roomId,
        users: new Map(), // socketId -> { id, name, color, joinedAt }
        code: LANGUAGES[DEFAULT_LANGUAGE].starterCode,
        version: 0,
        language: DEFAULT_LANGUAGE,
        stdin: "",
        lastOutput: null,
        isCompiling: false,
        compilingBy: null,
        createdAt: Date.now(),
        lastActivity: Date.now(),
        colorCursor: 0,
      };
      this.rooms.set(roomId, room);
    }
    return { room, isNewRoom };
  }

  addUser(roomId, socketId, userName) {
    const { room, isNewRoom } = this.getOrCreateRoom(roomId);
    if (!room) {
      return { error: "Server room capacity reached. Please try again shortly." };
    }

    if (!room.users.has(socketId) && room.users.size >= LIMITS.MAX_USERS_PER_ROOM) {
      return { error: `This room is full (max ${LIMITS.MAX_USERS_PER_ROOM} collaborators).` };
    }

    const existing = room.users.get(socketId);
    const color =
      existing?.color || USER_COLORS[room.colorCursor++ % USER_COLORS.length];

    const user = {
      id: socketId,
      name: userName,
      color,
      joinedAt: existing?.joinedAt || Date.now(),
    };

    room.users.set(socketId, user);
    room.lastActivity = Date.now();

    return { room, user, isNewRoom };
  }

  removeUser(roomId, socketId) {
    const room = this.rooms.get(roomId);
    if (!room) return null;

    const user = room.users.get(socketId) || null;
    if (user) {
      room.users.delete(socketId);
      room.lastActivity = Date.now();
    }

    const isEmpty = room.users.size === 0;
    if (isEmpty) {
      this.rooms.delete(roomId);
    }

    return { user, room: isEmpty ? null : room, isEmpty };
  }

  getUsers(roomId) {
    const room = this.rooms.get(roomId);
    if (!room) return [];
    return Array.from(room.users.values());
  }

  touch(roomId) {
    const room = this.rooms.get(roomId);
    if (room) room.lastActivity = Date.now();
  }

  pruneIdleRooms() {
    const now = Date.now();
    for (const [roomId, room] of this.rooms.entries()) {
      if (room.users.size === 0 && now - room.lastActivity > LIMITS.ROOM_IDLE_TTL_MS) {
        this.rooms.delete(roomId);
      }
    }
  }

  getStats() {
    let activeUsers = 0;
    for (const room of this.rooms.values()) {
      activeUsers += room.users.size;
    }
    return {
      activeRooms: this.rooms.size,
      activeUsers,
    };
  }

  destroy() {
    clearInterval(this.cleanupTimer);
    this.rooms.clear();
  }
}
