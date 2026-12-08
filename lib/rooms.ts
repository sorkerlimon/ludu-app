"use client";

import {
  get,
  onDisconnect,
  onValue,
  ref,
  remove,
  set,
  update,
  type Unsubscribe,
} from "firebase/database";
import { getDb, ensureFirebaseAuth } from "./firebase";
import { normalizeGame } from "./ludo/normalize";
import { sanitizeGame } from "./ludo/engine";
import { pickJoinColor } from "./ludo/seating";
import { buildForfeitResult, saveMatchResult } from "./results";
import type { LocalPlayer, Player, PlayerColor, Room, RoomStatus } from "./types";
import { PLAYER_COLORS } from "./types";

const ROOM_ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomId(length = 6): string {
  let id = "";
  for (let i = 0; i < length; i += 1) {
    id += ROOM_ID_CHARS[Math.floor(Math.random() * ROOM_ID_CHARS.length)];
  }
  return id;
}

function roomRef(roomId: string) {
  return ref(getDb(), `rooms/${roomId.toUpperCase()}`);
}

function roomsRootRef() {
  return ref(getDb(), "rooms");
}

function playerRef(roomId: string, playerId: string) {
  return ref(getDb(), `rooms/${roomId.toUpperCase()}/players/${playerId}`);
}

function nextColor(players: Record<string, Player> | undefined): PlayerColor {
  const used = new Set(
    Object.values(players ?? {}).map((player) => player.color),
  );
  return pickJoinColor(used, [...PLAYER_COLORS]);
}

export async function createRoom(
  localPlayer: LocalPlayer,
  password: string,
  maxPlayers = 4,
): Promise<Room> {
  await ensureFirebaseAuth();
  const roomId = generateRoomId();
  const now = Date.now();

  const host: Player = {
    id: localPlayer.id,
    name: localPlayer.name,
    color: PLAYER_COLORS[0],
    isHost: true,
    online: true,
    joinedAt: now,
  };

  const room: Room = {
    id: roomId,
    password: password.trim(),
    hostId: localPlayer.id,
    status: "waiting",
    maxPlayers: Math.min(4, Math.max(2, maxPlayers)),
    createdAt: now,
    players: {
      [localPlayer.id]: host,
    },
  };

  await set(roomRef(roomId), room);

  const presence = playerRef(roomId, localPlayer.id);
  await onDisconnect(presence).update({ online: false });

  return room;
}

export type JoinRoomResult = {
  room: Room;
  /** Seat id used in Firebase (may differ from local id after name reclaim) */
  playerId: string;
  resumed: boolean;
};

/**
 * Join a waiting room, or resume a seat in a live/finished match.
 * Closing the browser only marks the player offline — they can come back
 * with the same device id, or reclaim an offline seat by matching name.
 */
export async function joinRoom(
  roomId: string,
  password: string,
  localPlayer: LocalPlayer,
): Promise<JoinRoomResult> {
  await ensureFirebaseAuth();
  const id = roomId.trim().toUpperCase();
  const snapshot = await get(roomRef(id));

  if (!snapshot.exists()) {
    throw new Error("Room not found. Check the room ID.");
  }

  const room = snapshot.val() as Room;

  if (room.password !== password.trim()) {
    throw new Error("Wrong room password.");
  }

  const players = room.players ?? {};
  let seatId = localPlayer.id;
  let existing = players[seatId];
  let resumed = false;

  // Same browser / same player id → always allowed back into a live match
  if (existing && room.status !== "waiting") {
    resumed = true;
  }

  // Different device / cleared storage → reclaim offline seat by name
  if (!existing && room.status !== "waiting") {
    const nameKey = localPlayer.name.trim().toLowerCase();
    const reclaimable = Object.values(players).find(
      (p) =>
        !p.online &&
        p.name.trim().toLowerCase() === nameKey &&
        nameKey.length > 0,
    );
    if (!reclaimable) {
      throw new Error(
        room.status === "finished"
          ? "This match has finished."
          : "This room already started. Use the same name to rejoin your seat.",
      );
    }
    existing = reclaimable;
    seatId = reclaimable.id;
    resumed = true;
  }

  const playerCount = Object.keys(players).length;

  if (!existing && room.status === "waiting" && playerCount >= room.maxPlayers) {
    throw new Error(`Room is full (max ${room.maxPlayers} players).`);
  }

  const isFirst = !existing && playerCount === 0;
  const player: Player = existing
    ? {
        ...existing,
        // Keep seat identity; allow name refresh only in waiting lobby
        name:
          room.status === "waiting"
            ? localPlayer.name
            : existing.name,
        online: true,
      }
    : {
        id: localPlayer.id,
        name: localPlayer.name,
        color: nextColor(players),
        isHost: isFirst || (!room.hostId && playerCount === 0),
        online: true,
        joinedAt: Date.now(),
      };

  seatId = player.id;

  const updates: Record<string, unknown> = {
    [`players/${seatId}`]: player,
  };
  if (isFirst || !room.hostId) {
    updates.hostId = seatId;
    player.isHost = true;
    updates[`players/${seatId}`] = player;
  }

  await update(roomRef(id), updates);

  const presence = playerRef(id, seatId);
  await onDisconnect(presence).update({ online: false });

  return {
    room: {
      ...room,
      id,
      hostId: (updates.hostId as string) ?? room.hostId,
      players: {
        ...players,
        [seatId]: player,
      },
    },
    playerId: seatId,
    resumed,
  };
}

export function subscribeToRoom(
  roomId: string,
  onRoom: (room: Room | null) => void,
): Unsubscribe {
  let unsub: Unsubscribe | null = null;
  let cancelled = false;

  void ensureFirebaseAuth()
    .then(() => {
      if (cancelled) return;
      unsub = onValue(roomRef(roomId), (snapshot) => {
        if (!snapshot.exists()) {
          onRoom(null);
          return;
        }
        const data = snapshot.val() as Room;
        onRoom({
          ...data,
          id: roomId.toUpperCase(),
          game: normalizeGame(data.game),
          lastResult: data.lastResult
            ? {
                ...data.lastResult,
                players: Array.isArray(data.lastResult.players)
                  ? data.lastResult.players
                  : Object.values(data.lastResult.players ?? {}),
              }
            : undefined,
        });
      });
    })
    .catch((err) => {
      onRoom(null);
      console.error(err);
    });

  return () => {
    cancelled = true;
    unsub?.();
  };
}

export async function setPlayerOnline(
  roomId: string,
  playerId: string,
  online: boolean,
): Promise<void> {
  await ensureFirebaseAuth();
  await update(playerRef(roomId, playerId), { online });
  if (online) {
    await onDisconnect(playerRef(roomId, playerId)).update({ online: false });
  }
}

export async function leaveRoom(
  roomId: string,
  playerId: string,
): Promise<void> {
  await ensureFirebaseAuth();
  const id = roomId.toUpperCase();
  const snapshot = await get(roomRef(id));
  if (!snapshot.exists()) return;

  const room = snapshot.val() as Room;
  const players = { ...(room.players ?? {}) };
  const leaver = players[playerId];
  if (!leaver) return;

  delete players[playerId];

  if (Object.keys(players).length === 0) {
    await remove(roomRef(id));
    return;
  }

  let hostId = room.hostId;
  if (room.hostId === playerId) {
    const nextHost = Object.values(players).sort(
      (a, b) => a.joinedAt - b.joinedAt,
    )[0];
    hostId = nextHost.id;
    players[nextHost.id] = { ...nextHost, isHost: true };
  }

  const remaining = Object.values(players);
  const game = normalizeGame(room.game);
  const matchLive =
    room.status === "playing" && game && !game.winner;

  // Mid-match leave with one player left → forfeit win
  if (matchLive && remaining.length === 1) {
    const winner = remaining[0];
    const updatedGame = sanitizeGame({
      ...game,
      winner: winner.color,
      dice: null,
      consecutiveSixes: 0,
      selectableTokenIds: [],
      message: `${leaver.name} left the match. ${winner.name} wins!`,
    });

    const result = buildForfeitResult({
      roomId: id,
      startedAt: game.startedAt ?? null,
      winner,
      leaver,
      remainingPlayers: remaining,
      game: updatedGame,
    });

    await update(roomRef(id), {
      players,
      hostId,
      status: "finished",
      game: updatedGame,
      lastResult: result,
    });
    await saveMatchResult(result);
    return;
  }

  // Mid-match leave with 2+ still playing → drop leaver color, continue
  if (matchLive && remaining.length > 1) {
    const activeColors = game.activeColors.filter((c) => c !== leaver.color);
    let turnColor = game.turnColor;
    if (turnColor === leaver.color) {
      turnColor = activeColors[0];
    }
    const updatedGame = sanitizeGame({
      ...game,
      activeColors,
      turnColor,
      dice: null,
      selectableTokenIds: [],
      consecutiveSixes: 0,
      turnStartedAt: turnColor === game.turnColor ? game.turnStartedAt : Date.now(),
      message: `${leaver.name} left. ${turnColor}'s turn.`,
    });

    await update(roomRef(id), {
      players,
      hostId,
      game: updatedGame,
    });
    return;
  }

  await update(roomRef(id), {
    players,
    hostId,
  });
}

export function subscribeToAllRooms(
  onRooms: (rooms: Room[]) => void,
): Unsubscribe {
  let unsub: Unsubscribe | null = null;
  let cancelled = false;

  void ensureFirebaseAuth()
    .then(() => {
      if (cancelled) return;
      unsub = onValue(roomsRootRef(), (snapshot) => {
        if (!snapshot.exists()) {
          onRooms([]);
          return;
        }
        const raw = snapshot.val() as Record<string, unknown>;
        const rooms: Room[] = [];

        for (const [id, value] of Object.entries(raw)) {
          const room = normalizeRoomEntry(id, value);
          if (room) rooms.push(room);
        }

        rooms.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        onRooms(rooms);
      });
    })
    .catch((err) => {
      onRooms([]);
      console.error(err);
    });

  return () => {
    cancelled = true;
    unsub?.();
  };
}

/** Ignore non-room junk under /rooms and repair missing fields */
function normalizeRoomEntry(id: string, value: unknown): Room | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;

  const hasRoomShape =
    "status" in data ||
    "players" in data ||
    "password" in data ||
    "createdAt" in data ||
    "maxPlayers" in data;
  if (!hasRoomShape) return null;

  if (id.toLowerCase() === "game" || id.toLowerCase() === "results") {
    return null;
  }

  const players =
    data.players && typeof data.players === "object"
      ? (data.players as Room["players"])
      : {};

  let lastResult: Room["lastResult"];
  if (data.lastResult && typeof data.lastResult === "object") {
    const lr = data.lastResult as Record<string, unknown>;
    const lrPlayers = Array.isArray(lr.players)
      ? lr.players
      : Object.values((lr.players as object) ?? {});
    lastResult = {
      ...(lr as unknown as NonNullable<Room["lastResult"]>),
      players: lrPlayers as NonNullable<Room["lastResult"]>["players"],
    };
  }

  return {
    id: id.toUpperCase(),
    password: typeof data.password === "string" ? data.password : "",
    hostId: typeof data.hostId === "string" ? data.hostId : "",
    status:
      data.status === "playing" || data.status === "finished"
        ? data.status
        : "waiting",
    maxPlayers:
      typeof data.maxPlayers === "number" && data.maxPlayers >= 2
        ? data.maxPlayers
        : 4,
    createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
    players,
    game: normalizeGame(data.game as Room["game"]),
    lastResult,
  };
}

export async function adminCreateRoom(input: {
  password: string;
  maxPlayers?: number;
  roomId?: string;
}): Promise<Room> {
  await ensureFirebaseAuth();
  const roomId = (input.roomId?.trim() || generateRoomId()).toUpperCase();
  const existing = await get(roomRef(roomId));
  if (existing.exists()) {
    throw new Error("Room ID already exists.");
  }
  if (!input.password.trim() || input.password.trim().length < 4) {
    throw new Error("Password must be at least 4 characters.");
  }

  const room: Room = {
    id: roomId,
    password: input.password.trim(),
    hostId: "",
    status: "waiting",
    maxPlayers: Math.min(4, Math.max(2, input.maxPlayers ?? 4)),
    createdAt: Date.now(),
    players: {},
  };

  await set(roomRef(roomId), room);
  return room;
}

/** Delete rooms missing createdAt/password (corrupt leftovers) */
export async function adminCleanupBrokenRooms(): Promise<number> {
  await ensureFirebaseAuth();
  const snapshot = await get(roomsRootRef());
  if (!snapshot.exists()) return 0;

  const raw = snapshot.val() as Record<string, Record<string, unknown>>;
  let removed = 0;

  for (const [id, data] of Object.entries(raw)) {
    const broken =
      !data ||
      typeof data !== "object" ||
      typeof data.createdAt !== "number" ||
      typeof data.password !== "string" ||
      data.password.length === 0;

    if (broken) {
      await remove(roomRef(id));
      removed += 1;
    }
  }

  return removed;
}

export async function adminUpdateRoom(
  roomId: string,
  patch: {
    password?: string;
    status?: RoomStatus;
    maxPlayers?: number;
  },
): Promise<void> {
  await ensureFirebaseAuth();
  const id = roomId.toUpperCase();
  const snapshot = await get(roomRef(id));
  if (!snapshot.exists()) throw new Error("Room not found.");

  const updates: Record<string, unknown> = {};
  if (patch.password != null) {
    if (patch.password.trim().length < 4) {
      throw new Error("Password must be at least 4 characters.");
    }
    updates.password = patch.password.trim();
  }
  if (patch.status) updates.status = patch.status;
  if (patch.maxPlayers != null) {
    updates.maxPlayers = Math.min(4, Math.max(2, patch.maxPlayers));
  }
  if (patch.status === "waiting") {
    updates.game = null;
  }

  await update(roomRef(id), updates);
}

export async function adminDeleteRoom(roomId: string): Promise<void> {
  await ensureFirebaseAuth();
  await remove(roomRef(roomId.toUpperCase()));
}

export async function adminResetMatch(roomId: string): Promise<void> {
  await ensureFirebaseAuth();
  const id = roomId.toUpperCase();
  await update(roomRef(id), {
    status: "waiting",
    game: null,
    lastResult: null,
  });
}
