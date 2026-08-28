"use client";

import { onValue, push, ref, remove, set, type Unsubscribe } from "firebase/database";
import { getDb, ensureFirebaseAuth } from "./firebase";
import { FINISHED } from "./ludo/board";
import type {
  GameState,
  MatchPlayerResult,
  MatchResult,
  Player,
  PlayerColor,
  Room,
} from "./types";

function resultsRootRef() {
  return ref(getDb(), "results");
}

export function buildMatchResult(
  room: Room,
  game: GameState,
): MatchResult | null {
  if (!game.winner) return null;

  const winnerColor = game.winner;
  const playersList = Object.values(room.players ?? {});
  const winnerPlayer = playersList.find((p) => p.color === winnerColor);

  const players: MatchPlayerResult[] = (game.activeColors ?? []).map((color) => {
    const player = playersList.find((p) => p.color === color);
    const tokens = game.tokens?.[color] ?? [];
    const tokensHome = tokens.filter((t) => t.progress === FINISHED).length;
    return {
      id: player?.id ?? color,
      name: player?.name ?? color,
      color,
      tokensHome,
      isWinner: color === winnerColor,
    };
  });

  return {
    id: `${room.id}_${Date.now()}`,
    roomId: room.id.toUpperCase(),
    finishedAt: Date.now(),
    startedAt: game.startedAt ?? null,
    winnerColor,
    winnerName: winnerPlayer?.name ?? winnerColor,
    winnerId: winnerPlayer?.id ?? "",
    players,
    reason: "completed",
  };
}

export function buildForfeitResult(input: {
  roomId: string;
  startedAt?: number | null;
  winner: Player;
  leaver: Player;
  remainingPlayers: Player[];
  game?: GameState;
}): MatchResult {
  const { winner, leaver, remainingPlayers, game } = input;
  const players: MatchPlayerResult[] = remainingPlayers.map((p) => {
    const tokens = game?.tokens?.[p.color] ?? [];
    const tokensHome = tokens.filter((t) => t.progress === FINISHED).length;
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      tokensHome,
      isWinner: p.id === winner.id,
    };
  });

  // Keep leaver in result history
  const leaverTokens = game?.tokens?.[leaver.color] ?? [];
  players.push({
    id: leaver.id,
    name: leaver.name,
    color: leaver.color,
    tokensHome: leaverTokens.filter((t) => t.progress === FINISHED).length,
    isWinner: false,
  });

  return {
    id: `${input.roomId}_${Date.now()}`,
    roomId: input.roomId.toUpperCase(),
    finishedAt: Date.now(),
    startedAt: input.startedAt ?? game?.startedAt ?? null,
    winnerColor: winner.color,
    winnerName: winner.name,
    winnerId: winner.id,
    players,
    reason: "forfeit",
    leftPlayerName: leaver.name,
  };
}

export async function saveMatchResult(result: MatchResult): Promise<void> {
  await ensureFirebaseAuth();
  const entryRef = push(resultsRootRef());
  const payload: MatchResult = {
    ...result,
    id: entryRef.key ?? result.id,
  };
  await set(entryRef, payload);
}

export function subscribeToResults(
  onResults: (results: MatchResult[]) => void,
): Unsubscribe {
  let unsub: Unsubscribe | null = null;
  let cancelled = false;

  void ensureFirebaseAuth()
    .then(() => {
      if (cancelled) return;
      unsub = onValue(resultsRootRef(), (snapshot) => {
        if (!snapshot.exists()) {
          onResults([]);
          return;
        }
        const raw = snapshot.val() as Record<string, MatchResult>;
        const list: MatchResult[] = Object.entries(raw).map(([id, result]) => {
          const playersRaw = result.players;
          const players = (
            Array.isArray(playersRaw)
              ? playersRaw
              : Object.values(playersRaw ?? {})
          ) as MatchPlayerResult[];
          return {
            ...result,
            id: result.id || id,
            players,
          };
        });
        list.sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0));
        onResults(list);
      });
    })
    .catch((err) => {
      onResults([]);
      console.error(err);
    });

  return () => {
    cancelled = true;
    unsub?.();
  };
}

export async function deleteMatchResult(resultId: string): Promise<void> {
  await ensureFirebaseAuth();
  await remove(ref(getDb(), `results/${resultId}`));
}

export function winnerLabel(
  players: Player[],
  winnerColor: PlayerColor | null | undefined,
): string {
  if (!winnerColor) return "—";
  const player = players.find((p) => p.color === winnerColor);
  return player?.name ?? winnerColor;
}
