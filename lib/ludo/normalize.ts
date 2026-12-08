import type { GameState, PlayerColor, Token } from "../types";
import { PLAYER_COLORS } from "../types";

function asArray<T>(value: T[] | Record<string, T> | null | undefined): T[] {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  return Object.keys(value)
    .sort((a, b) => Number(a) - Number(b))
    .map((key) => value[key]);
}

function asNumberArray(
  value: number[] | Record<string, number> | null | undefined,
): number[] {
  return asArray(value).map(Number);
}

export function normalizeGame(raw: GameState | null | undefined): GameState | undefined {
  if (!raw) return undefined;

  const activeColors = asArray(raw.activeColors).filter((c): c is PlayerColor =>
    PLAYER_COLORS.includes(c as PlayerColor),
  );

  const tokens = {} as Record<PlayerColor, Token[]>;
  for (const color of PLAYER_COLORS) {
    tokens[color] = asArray(raw.tokens?.[color]).map((t) => ({
      id: Number(t.id),
      progress: Number(t.progress),
    }));
  }

  const lastRollRaw = raw.lastRoll;
  const rollColor = PLAYER_COLORS.includes(lastRollRaw?.color as PlayerColor)
    ? (lastRollRaw!.color as PlayerColor)
    : PLAYER_COLORS.includes(raw.turnColor as PlayerColor)
      ? (raw.turnColor as PlayerColor)
      : PLAYER_COLORS[0];

  const lastRoll =
    lastRollRaw &&
    typeof lastRollRaw === "object" &&
    Number.isFinite(Number(lastRollRaw.value))
      ? {
          value: Number(lastRollRaw.value),
          at: Number(lastRollRaw.at ?? 0),
          color: rollColor,
        }
      : undefined;

  const normalized: GameState = {
    tokens,
    turnColor: raw.turnColor,
    dice: raw.dice == null ? null : Number(raw.dice),
    consecutiveSixes: Number(raw.consecutiveSixes ?? 0),
    selectableTokenIds: asNumberArray(raw.selectableTokenIds),
    message: raw.message ?? "",
    winner: raw.winner ?? null,
    activeColors:
      activeColors.length > 0
        ? activeColors
        : PLAYER_COLORS.filter((c) => tokens[c].length > 0),
  };

  if (raw.startedAt != null) {
    normalized.startedAt = Number(raw.startedAt);
  }
  if (raw.turnStartedAt != null && Number.isFinite(Number(raw.turnStartedAt))) {
    normalized.turnStartedAt = Number(raw.turnStartedAt);
  }
  if (raw.kickoffAt != null && Number.isFinite(Number(raw.kickoffAt))) {
    normalized.kickoffAt = Number(raw.kickoffAt);
  }
  if (lastRoll) {
    normalized.lastRoll = lastRoll;
  }

  return normalized;
}
