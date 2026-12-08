import type { GameState, PlayerColor, Token } from "../types";
import { PLAYER_COLORS } from "../types";
import {
  ENTRY_INDEX,
  FINISHED,
  HOME_START,
  MAX_MAIN,
  SAFE_INDICES,
  YARD,
} from "./board";

function cloneTokens(
  tokens: Record<PlayerColor, Token[]>,
): Record<PlayerColor, Token[]> {
  const next = {} as Record<PlayerColor, Token[]>;
  for (const color of PLAYER_COLORS) {
    next[color] = (tokens[color] ?? []).map((t) => ({
      id: Number(t.id),
      progress: Number(t.progress),
    }));
  }
  return next;
}

export function createInitialTokens(
  activeColors: PlayerColor[],
): Record<PlayerColor, Token[]> {
  const tokens = {} as Record<PlayerColor, Token[]>;
  for (const color of PLAYER_COLORS) {
    tokens[color] = activeColors.includes(color)
      ? [0, 1, 2, 3].map((id) => ({ id, progress: YARD }))
      : [];
  }
  return tokens;
}

export function createInitialGame(activeColors: PlayerColor[]): GameState {
  if (activeColors.length === 0) {
    throw new Error("Need at least one color to start.");
  }
  return {
    tokens: createInitialTokens(activeColors),
    turnColor: activeColors[0],
    dice: null,
    consecutiveSixes: 0,
    selectableTokenIds: [],
    message: `${label(activeColors[0])} rolls first`,
    winner: null,
    activeColors,
    turnStartedAt: Date.now(),
  };
}

function label(color: PlayerColor): string {
  return color.charAt(0).toUpperCase() + color.slice(1);
}

/** Absolute main-path index, or null if not on main path */
export function absoluteIndex(
  color: PlayerColor,
  progress: number,
): number | null {
  if (progress < 0 || progress > MAX_MAIN) return null;
  return (ENTRY_INDEX[color] + progress) % 52;
}

export function getTokenCell(
  color: PlayerColor,
  progress: number,
): { kind: "yard" | "main" | "home" | "finished"; index?: number } {
  if (progress < 0) return { kind: "yard" };
  if (progress === FINISHED) return { kind: "finished" };
  if (progress >= HOME_START) {
    return { kind: "home", index: progress - HOME_START };
  }
  return { kind: "main", index: absoluteIndex(color, progress) ?? 0 };
}

function nextProgress(progress: number, dice: number): number | null {
  if (progress < 0) {
    return dice === 6 ? 0 : null;
  }
  const target = progress + dice;
  if (target > FINISHED) return null;
  return target;
}

function isSafeAbsolute(abs: number): boolean {
  return SAFE_INDICES.has(abs);
}

function occupantsAt(
  tokens: Record<PlayerColor, Token[]>,
  activeColors: PlayerColor[],
  abs: number,
  exclude?: { color: PlayerColor; tokenId: number },
): { color: PlayerColor; tokenId: number }[] {
  const list: { color: PlayerColor; tokenId: number }[] = [];
  for (const color of activeColors) {
    for (const token of tokens[color] ?? []) {
      if (
        exclude &&
        exclude.color === color &&
        Number(exclude.tokenId) === Number(token.id)
      ) {
        continue;
      }
      if (absoluteIndex(color, Number(token.progress)) === abs) {
        list.push({ color, tokenId: Number(token.id) });
      }
    }
  }
  return list;
}

function blockColorAt(
  tokens: Record<PlayerColor, Token[]>,
  activeColors: PlayerColor[],
  abs: number,
  exclude?: { color: PlayerColor; tokenId: number },
): PlayerColor | null {
  const occ = occupantsAt(tokens, activeColors, abs, exclude);
  for (const color of activeColors) {
    if (occ.filter((o) => o.color === color).length >= 2) return color;
  }
  return null;
}

function mainStepsOnMove(
  color: PlayerColor,
  fromProgress: number,
  toProgress: number,
): number[] {
  const steps: number[] = [];

  if (fromProgress < 0) {
    if (toProgress === 0) {
      const abs = absoluteIndex(color, 0);
      if (abs != null) steps.push(abs);
    }
    return steps;
  }

  const endMain = Math.min(toProgress, MAX_MAIN);
  for (let p = fromProgress + 1; p <= endMain; p += 1) {
    const abs = absoluteIndex(color, p);
    if (abs != null) steps.push(abs);
  }
  return steps;
}

export function isMoveValid(
  game: GameState,
  color: PlayerColor,
  tokenId: number,
  dice: number,
): boolean {
  const token = game.tokens[color]?.find(
    (t) => Number(t.id) === Number(tokenId),
  );
  if (!token || Number(token.progress) === FINISHED) return false;

  const from = Number(token.progress);
  const to = nextProgress(from, dice);
  if (to == null) return false;

  const exclude = { color, tokenId: Number(tokenId) };
  const steps = mainStepsOnMove(color, from, to);

  for (let i = 0; i < steps.length; i += 1) {
    const abs = steps[i];
    // Star / start squares: opponents do not block — share the cell and go forward
    if (isSafeAbsolute(abs)) continue;

    const block = blockColorAt(game.tokens, game.activeColors, abs, exclude);
    if (block && block !== color) return false;

    const isLanding = i === steps.length - 1 && to <= MAX_MAIN;
    if (isLanding) {
      const occ = occupantsAt(game.tokens, game.activeColors, abs, exclude);
      const enemies = occ.filter((o) => o.color !== color);
      // Two or more enemies already there: cannot land (except to capture a lone piece)
      if (enemies.length >= 2) return false;
    }
  }

  return true;
}

export function getLegalTokenIds(game: GameState): number[] {
  if (game.dice == null || game.winner) return [];
  const color = game.turnColor;
  const dice = game.dice;
  const legal: number[] = [];

  for (const token of game.tokens[color] ?? []) {
    if (isMoveValid(game, color, Number(token.id), dice)) {
      legal.push(Number(token.id));
    }
  }
  return legal;
}

/** Capture lone enemy on non-safe landing (excludes the moving token). */
function findCaptures(
  tokens: Record<PlayerColor, Token[]>,
  moverColor: PlayerColor,
  moverTokenId: number,
  landingAbs: number,
  activeColors: PlayerColor[],
): { color: PlayerColor; tokenId: number }[] {
  if (isSafeAbsolute(landingAbs)) return [];

  const occ = occupantsAt(tokens, activeColors, landingAbs, {
    color: moverColor,
    tokenId: moverTokenId,
  });
  const enemies = occ.filter((o) => o.color !== moverColor);
  if (enemies.length !== 1) return [];

  const enemyColor = enemies[0].color;
  if (occ.filter((o) => o.color === enemyColor).length >= 2) return [];

  return enemies;
}

function nextTurnColor(game: GameState, from: PlayerColor): PlayerColor {
  const list = game.activeColors;
  const idx = list.indexOf(from);
  return list[(idx + 1) % list.length];
}

function checkWinner(
  tokens: Record<PlayerColor, Token[]>,
  color: PlayerColor,
): boolean {
  const list = tokens[color] ?? [];
  return list.length > 0 && list.every((t) => Number(t.progress) === FINISHED);
}

export function applyRoll(game: GameState, dice: number): GameState {
  if (game.winner) return game;
  if (game.dice != null) {
    return { ...game, message: "Move a highlighted token first." };
  }

  const lastRoll = {
    value: dice,
    at: Date.now(),
    color: game.turnColor,
  };

  let consecutiveSixes = game.consecutiveSixes;
  if (dice === 6) {
    consecutiveSixes += 1;
  } else {
    consecutiveSixes = 0;
  }

  if (consecutiveSixes >= 3) {
    const turnColor = nextTurnColor(game, game.turnColor);
    return {
      ...game,
      dice: null,
      consecutiveSixes: 0,
      selectableTokenIds: [],
      turnColor,
      turnStartedAt: Date.now(),
      lastRoll,
      message: `${label(game.turnColor)} rolled three 6s — turn skipped. ${label(turnColor)}'s turn.`,
    };
  }

  const withDice: GameState = {
    ...game,
    dice,
    consecutiveSixes,
    lastRoll,
    message: `${label(game.turnColor)} rolled ${dice}`,
  };

  const legal = getLegalTokenIds(withDice);
  if (legal.length === 0) {
    if (dice === 6) {
      return {
        ...withDice,
        dice: null,
        selectableTokenIds: [],
        turnStartedAt: Date.now(),
        message: `No moves for ${dice}. ${label(game.turnColor)} rolls again.`,
      };
    }
    const turnColor = nextTurnColor(game, game.turnColor);
    return {
      ...withDice,
      dice: null,
      consecutiveSixes: 0,
      selectableTokenIds: [],
      turnColor,
      turnStartedAt: Date.now(),
      message: `No moves. ${label(turnColor)}'s turn.`,
    };
  }

  return {
    ...withDice,
    selectableTokenIds: legal,
    message:
      legal.length === 1
        ? `${label(game.turnColor)} rolled ${dice}`
        : `${label(game.turnColor)} rolled ${dice} — choose a token.`,
  };
}

export function applyMove(game: GameState, tokenId: number): GameState {
  if (game.winner) return game;
  if (game.dice == null) {
    throw new Error("Roll the dice first.");
  }

  const id = Number(tokenId);
  const selectable = (game.selectableTokenIds ?? []).map(Number);
  if (!selectable.includes(id)) {
    throw new Error("That token cannot move with this dice.");
  }

  const color = game.turnColor;
  const dice = game.dice;

  if (!isMoveValid(game, color, id, dice)) {
    throw new Error("Illegal move (blocked or invalid).");
  }

  const tokens = cloneTokens(game.tokens);
  const token = tokens[color].find((t) => Number(t.id) === id);
  if (!token) throw new Error("Token not found.");

  const next = nextProgress(Number(token.progress), dice);
  if (next == null) throw new Error("Invalid move distance.");

  token.progress = next;

  let captured = false;
  let capturedName = "";
  const landingAbs = absoluteIndex(color, token.progress);
  if (landingAbs != null) {
    const hits = findCaptures(
      tokens,
      color,
      id,
      landingAbs,
      game.activeColors,
    );
    for (const hit of hits) {
      const victim = tokens[hit.color].find(
        (t) => Number(t.id) === Number(hit.tokenId),
      );
      if (victim) {
        victim.progress = YARD;
        captured = true;
        capturedName = label(hit.color);
      }
    }
  }

  const finishedNow = token.progress === FINISHED;
  const won = checkWinner(tokens, color);

  if (won) {
    return {
      ...game,
      tokens,
      dice: null,
      consecutiveSixes: 0,
      selectableTokenIds: [],
      winner: color,
      message: `${label(color)} wins!`,
    };
  }

  // Extra turn: 6, capture (kill), or token finished
  const extraTurn = dice === 6 || captured || finishedNow;
  if (extraTurn) {
    return {
      ...game,
      tokens,
      turnColor: color,
      dice: null,
      consecutiveSixes: captured && dice !== 6 ? 0 : game.consecutiveSixes,
      selectableTokenIds: [],
      turnStartedAt: Date.now(),
      message: captured
        ? `${label(color)} killed ${capturedName}! Roll again.`
        : finishedNow
          ? `${label(color)} got a token home! Roll again.`
          : `${label(color)} rolled 6 — roll again.`,
    };
  }

  const turnColor = nextTurnColor(game, color);
  return {
    ...game,
    tokens,
    dice: null,
    consecutiveSixes: 0,
    selectableTokenIds: [],
    turnColor,
    turnStartedAt: Date.now(),
    message: `${label(turnColor)}'s turn — roll the dice.`,
  };
}

/** Turn timer ran out — pass the dice to the next player. */
export function applyTurnTimeout(game: GameState): GameState {
  if (game.winner) return game;
  const turnColor = nextTurnColor(game, game.turnColor);
  return {
    ...game,
    dice: null,
    consecutiveSixes: 0,
    selectableTokenIds: [],
    turnColor,
    turnStartedAt: Date.now(),
    message: `⏰ Time's up! ${label(turnColor)}'s turn.`,
  };
}

export function rollDiceValue(): number {
  return Math.floor(Math.random() * 6) + 1;
}

/** Firebase-safe plain object (no undefined). */
export function sanitizeGame(game: GameState): GameState {
  const tokens = {} as Record<PlayerColor, Token[]>;
  for (const color of PLAYER_COLORS) {
    const list = game.tokens[color] ?? [];
    if (!game.activeColors.includes(color) && list.length === 0) {
      tokens[color] = [];
      continue;
    }
    tokens[color] = list.map((t) => ({
      id: Number(t.id),
      progress: Number(t.progress),
    }));
  }

  const color =
    game.lastRoll?.color && PLAYER_COLORS.includes(game.lastRoll.color)
      ? game.lastRoll.color
      : PLAYER_COLORS.includes(game.turnColor)
        ? game.turnColor
        : PLAYER_COLORS[0];

  const sanitized: GameState = {
    tokens,
    turnColor: game.turnColor,
    dice: game.dice == null ? null : Number(game.dice),
    consecutiveSixes: Number(game.consecutiveSixes ?? 0),
    selectableTokenIds: (game.selectableTokenIds ?? []).map(Number),
    message: game.message ?? "",
    winner: game.winner ?? null,
    activeColors: [...game.activeColors],
  };

  if (game.startedAt != null && Number.isFinite(Number(game.startedAt))) {
    sanitized.startedAt = Number(game.startedAt);
  }

  if (
    game.turnStartedAt != null &&
    Number.isFinite(Number(game.turnStartedAt))
  ) {
    sanitized.turnStartedAt = Number(game.turnStartedAt);
  }

  if (game.kickoffAt != null && Number.isFinite(Number(game.kickoffAt))) {
    sanitized.kickoffAt = Number(game.kickoffAt);
  }

  if (game.lastRoll && Number.isFinite(Number(game.lastRoll.value))) {
    sanitized.lastRoll = {
      value: Number(game.lastRoll.value),
      at: Number(game.lastRoll.at ?? Date.now()),
      color,
    };
  }

  return sanitized;
}
