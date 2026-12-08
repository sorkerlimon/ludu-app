"use client";

import { get, ref, runTransaction, set, update } from "firebase/database";
import { getDb, ensureFirebaseAuth } from "./firebase";
import {
  applyMove,
  applyRoll,
  applyTurnTimeout,
  createInitialGame,
  rollDiceValue,
  sanitizeGame,
} from "./ludo/engine";
import { normalizeGame } from "./ludo/normalize";
import { colorsForPlayerCount, remapPlayersToCorners } from "./ludo/seating";
import { buildMatchResult, saveMatchResult } from "./results";
import type { GameState, LocalPlayer, Player, PlayerColor, Room } from "./types";
import {
  MATCH_COUNTDOWN_MS,
  MATCH_GO_MS,
  PLAYER_COLORS,
  TURN_TIME_MS,
} from "./types";

function roomRef(roomId: string) {
  return ref(getDb(), `rooms/${roomId.toUpperCase()}`);
}

function gameRef(roomId: string) {
  return ref(getDb(), `rooms/${roomId.toUpperCase()}/game`);
}

export function activeColorsFromPlayers(
  players: Record<string, Player>,
): PlayerColor[] {
  return PLAYER_COLORS.filter((color) =>
    Object.values(players).some((p) => p.color === color),
  );
}

function buildStartedRoom(
  room: Room,
  starters: Player[],
): Room | undefined {
  if (starters.length < 1) return undefined;

  const remapped = remapPlayersToCorners(starters);
  const playersUpdate: Record<string, Player> = { ...(room.players ?? {}) };
  for (const p of remapped) {
    playersUpdate[p.id] = { ...playersUpdate[p.id], color: p.color };
  }

  const now = Date.now();
  const kickoffAt = now + MATCH_COUNTDOWN_MS;
  // 60s turn clock starts only after the "GO!" beat finishes
  const turnStartedAt = kickoffAt + MATCH_GO_MS;
  const activeColors = colorsForPlayerCount(remapped.length);
  const game = sanitizeGame({
    ...createInitialGame(activeColors),
    startedAt: now,
    kickoffAt,
    turnStartedAt,
  });

  return {
    ...room,
    status: "playing",
    players: playersUpdate,
    game,
  };
}

export async function startGame(
  roomId: string,
  options?: { requireFull?: boolean },
): Promise<void> {
  await ensureFirebaseAuth();
  const id = roomId.toUpperCase();

  const result = await runTransaction(roomRef(id), (raw) => {
    if (!raw || typeof raw !== "object") return;
    const room = raw as Room;
    if (room.status === "playing" || room.status === "finished") return;

    const allPlayers = Object.values(room.players ?? {});
    const onlinePlayers = allPlayers.filter((p) => p.online);
    const starters = onlinePlayers.length > 0 ? onlinePlayers : allPlayers;

    if (options?.requireFull) {
      if (allPlayers.length < room.maxPlayers) return;
      if (onlinePlayers.length < room.maxPlayers) return;
    }
    if (starters.length < 1) return;

    return buildStartedRoom(room, starters);
  });

  if (result.committed) return;

  const snapshot = await get(roomRef(id));
  if (!snapshot.exists()) throw new Error("Room not found.");
  const room = snapshot.val() as Room;
  if (room.status === "playing" || room.status === "finished") {
    throw new Error("Game already started.");
  }
  if (options?.requireFull) {
    throw new Error("Room is not full yet.");
  }
  throw new Error("Need at least 1 player in the room to start.");
}

/**
 * When the lobby is full and everyone is online, start the match.
 * Safe for every client to call — only the first transaction wins.
 */
export async function tryAutoStartWhenFull(roomId: string): Promise<boolean> {
  try {
    await startGame(roomId, { requireFull: true });
    return true;
  } catch {
    return false;
  }
}

export async function rollDice(
  roomId: string,
  localPlayer: LocalPlayer,
): Promise<void> {
  await ensureFirebaseAuth();
  const snapshot = await get(roomRef(roomId));
  if (!snapshot.exists()) throw new Error("Room not found.");
  const room = snapshot.val() as Room;
  const game = normalizeGame(room.game);
  if (room.status !== "playing" || !game) {
    throw new Error("Game has not started.");
  }
  if (game.winner) throw new Error("Game already finished.");

  const me = room.players?.[localPlayer.id];
  if (!me) throw new Error("You are not in this room.");
  if (me.color !== game.turnColor) {
    throw new Error("Wait for your turn.");
  }
  if (game.dice != null) {
    throw new Error("Move a token first.");
  }
  if (beforeKickoff(game)) {
    throw new Error("Match is still counting down.");
  }
  if (turnExpired(game)) {
    throw new Error("Time's up — your turn was skipped.");
  }

  const value = rollDiceValue();
  const next = applyRoll(game, value);

  // Only write the roll — auto-move waits until dice animation finishes in the UI
  await set(gameRef(roomId), sanitizeGame(next));
}

export async function moveToken(
  roomId: string,
  localPlayer: LocalPlayer,
  tokenId: number,
): Promise<void> {
  await ensureFirebaseAuth();
  const snapshot = await get(roomRef(roomId));
  if (!snapshot.exists()) throw new Error("Room not found.");
  const room = snapshot.val() as Room;
  const game = normalizeGame(room.game);
  if (room.status !== "playing" || !game) {
    throw new Error("Game has not started.");
  }
  if (game.winner) throw new Error("Game already finished.");

  const me = room.players?.[localPlayer.id];
  if (!me) throw new Error("You are not in this room.");
  if (me.color !== game.turnColor) {
    throw new Error("Wait for your turn.");
  }
  if (beforeKickoff(game)) {
    throw new Error("Match is still counting down.");
  }
  if (turnExpired(game)) {
    throw new Error("Time's up — your turn was skipped.");
  }

  const next = applyMove(game, Number(tokenId));
  await set(gameRef(roomId), sanitizeGame(next));

  if (next.winner) {
    await finishMatch(roomId, room, next);
  }
}

/** True until the 3-2-1 kickoff finishes. */
function beforeKickoff(game: GameState): boolean {
  return game.kickoffAt != null && Date.now() < game.kickoffAt;
}

/** True when the current turn's 60s window has already elapsed. */
function turnExpired(game: GameState): boolean {
  const startedAt = game.turnStartedAt;
  if (startedAt == null) return false;
  if (beforeKickoff(game)) return false;
  return Date.now() - startedAt >= TURN_TIME_MS;
}

/**
 * Turn timer ran out — pass the dice to the next player.
 * Runs as a Firebase transaction so several clients firing the countdown at
 * the same moment can never double-skip: only the first one wins, the rest
 * abort when they see the fresh turnStartedAt.
 */
export async function passTurnOnTimeout(roomId: string): Promise<void> {
  await ensureFirebaseAuth();
  await runTransaction(gameRef(roomId), (raw) => {
    const game = normalizeGame(raw as GameState | null);
    if (!game || game.winner) return undefined; // nothing to skip
    if (!turnExpired(game)) return undefined; // turn not expired (or legacy game)
    return sanitizeGame(applyTurnTimeout(game));
  });
}

async function finishMatch(
  roomId: string,
  room: Room,
  game: GameState,
): Promise<void> {
  const result = buildMatchResult({ ...room, id: roomId.toUpperCase() }, game);
  await update(roomRef(roomId), {
    status: "finished",
    lastResult: result,
  });
  if (result) {
    await saveMatchResult(result);
  }
}

export type { GameState };
