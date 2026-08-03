"use client";

import { get, ref, set, update } from "firebase/database";
import { getDb } from "./firebase";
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

export async function startGame(roomId: string, hostId: string): Promise<void> {
  const snapshot = await get(roomRef(roomId));
  if (!snapshot.exists()) {
    throw new Error("Room not found.");
  }
  const room = snapshot.val() as Room;
  if (room.hostId !== hostId) {
    throw new Error("Only the host can start the game.");
  }
  const playerList = Object.values(room.players ?? {}).filter((p) => p.online);
  if (playerList.length < 1) {
    throw new Error("Need at least 1 online player to start.");
  }

  const remapped = remapPlayersToCorners(playerList);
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
  let next = applyRoll(game, value);

  // Auto-complete when only one legal token — opponent won't wait on a click
  if (next.dice != null && next.selectableTokenIds.length === 1) {
    next = applyMove(next, next.selectableTokenIds[0]);
  }

  await set(gameRef(roomId), sanitizeGame(next));

  if (next.winner) {
    await finishMatch(roomId, room, next);
  }
}

export async function moveToken(
  roomId: string,
  localPlayer: LocalPlayer,
  tokenId: number,
): Promise<void> {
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
