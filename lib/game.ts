"use client";

import { get, ref, set, update } from "firebase/database";
import { getDb, ensureFirebaseAuth } from "./firebase";
import {
  applyMove,
  applyRoll,
  createInitialGame,
  rollDiceValue,
  sanitizeGame,
} from "./ludo/engine";
import { normalizeGame } from "./ludo/normalize";
import { colorsForPlayerCount, remapPlayersToCorners } from "./ludo/seating";
import { buildMatchResult, saveMatchResult } from "./results";
import type { GameState, LocalPlayer, Player, PlayerColor, Room } from "./types";
import { PLAYER_COLORS } from "./types";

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

export async function startGame(roomId: string): Promise<void> {
  await ensureFirebaseAuth();
  const snapshot = await get(roomRef(roomId));
  if (!snapshot.exists()) {
    throw new Error("Room not found.");
  }
  const room = snapshot.val() as Room;
  if (room.status === "playing") {
    throw new Error("Game already started.");
  }
  const allPlayers = Object.values(room.players ?? {});
  const onlinePlayers = allPlayers.filter((p) => p.online);
  const starters = onlinePlayers.length > 0 ? onlinePlayers : allPlayers;
  if (starters.length < 1) {
    throw new Error("Need at least 1 player in the room to start.");
  }

  const remapped = remapPlayersToCorners(starters);
  const playersUpdate: Record<string, Player> = { ...(room.players ?? {}) };
  for (const p of remapped) {
    playersUpdate[p.id] = { ...playersUpdate[p.id], color: p.color };
  }

  const activeColors = colorsForPlayerCount(remapped.length);
  const game = sanitizeGame({
    ...createInitialGame(activeColors),
    startedAt: Date.now(),
  });

  await update(roomRef(roomId), {
    status: "playing",
    players: playersUpdate,
  });
  await set(gameRef(roomId), game);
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

  const next = applyMove(game, Number(tokenId));
  await set(gameRef(roomId), sanitizeGame(next));

  if (next.winner) {
    await finishMatch(roomId, room, next);
  }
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
