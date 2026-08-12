"use client";

import { useEffect, useRef, useState } from "react";
import {
  BOARD_SIZE,
  FINISHED,
  cellKey,
  getCellMeta,
  progressToCell,
} from "@/lib/ludo/board";
import type { GameState, Player, PlayerColor } from "@/lib/types";
import { SafeZoneIcon } from "@/components/SafeZoneIcon";

type Props = {
  game: GameState;
  myColor: PlayerColor | null;
  players: Player[];
  onRoll: () => void | Promise<void>;
  onMoveToken: (tokenId: number) => void;
  /** Fired after dice spin + number reveal — safe time to auto-move */
  onRollAnimationDone?: (game: GameState) => void;
  busy?: boolean;
};

const DICE_FACES = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
const ROLL_MS = 1000;
const REVEAL_MS = 1200;
const SPIN_MS = 80;

export function LudoBoard({
  game,
  myColor,
  players,
  onRoll,
  onMoveToken,
  onRollAnimationDone,
  busy,
}: Props) {
  const isMyTurn = myColor != null && myColor === game.turnColor;
  const canRoll = isMyTurn && game.dice == null && !game.winner;
  const canMove = isMyTurn && game.dice != null && !game.winner;

  const [rolling, setRolling] = useState(false);
  const [spinFace, setSpinFace] = useState(1);
  const [boardBurst, setBoardBurst] = useState<number | null>(null);
  /** Keep dice on the player who rolled, even if turn already moved on */
  const [diceSeat, setDiceSeat] = useState<PlayerColor | null>(null);

  const seenRollAt = useRef<number | null>(null);
  const pendingValue = useRef<number | null>(null);
  const animating = useRef(false);
  const spinTimer = useRef<number | null>(null);
  const revealTimer = useRef<number | null>(null);
  const faceTimer = useRef<number | null>(null);
  const gameRef = useRef(game);
  const onDoneRef = useRef(onRollAnimationDone);
  gameRef.current = game;
  onDoneRef.current = onRollAnimationDone;

  const diceAnimating = rolling || boardBurst != null;
  const canMoveNow = canMove && !diceAnimating;

  const tokensByCell = new Map<
    string,
    { color: PlayerColor; tokenId: number; selectable: boolean }[]
  >();

  for (const color of game.activeColors) {
    for (const token of game.tokens[color] ?? []) {
      const pos = progressToCell(color, token.progress, token.id);
      const key = cellKey(pos.r, pos.c);
      const list = tokensByCell.get(key) ?? [];
      list.push({
        color,
        tokenId: token.id,
        selectable:
          canMoveNow &&
          color === game.turnColor &&
          (game.selectableTokenIds ?? [])
            .map(Number)
            .includes(Number(token.id)),
      });
      tokensByCell.set(key, list);
    }
  }

  const turnPlayer = players.find((p) => p.color === game.turnColor);
  const activeDiceColor =
    diceSeat ?? (game.winner ? null : game.turnColor);
  const shownDice =
    boardBurst ?? (rolling ? spinFace : null) ?? game.dice ?? null;

  function clearTimers() {
    if (spinTimer.current) {
      window.clearTimeout(spinTimer.current);
      spinTimer.current = null;
    }
    if (revealTimer.current) {
      window.clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
    if (faceTimer.current) {
      window.clearInterval(faceTimer.current);
      faceTimer.current = null;
    }
  }

  function stopFaceSpin() {
    if (faceTimer.current) {
      window.clearInterval(faceTimer.current);
      faceTimer.current = null;
    }
  }

  function startFaceSpin() {
    stopFaceSpin();
    faceTimer.current = window.setInterval(() => {
      setSpinFace((n) => (n % 6) + 1);
    }, SPIN_MS);
  }

  function endReveal() {
    setBoardBurst(null);
    setDiceSeat(null);
    animating.current = false;
    revealTimer.current = null;
    onDoneRef.current?.(gameRef.current);
  }

  function reveal(value: number) {
    const face = Math.min(6, Math.max(1, value));
    stopFaceSpin();
    if (spinTimer.current) {
      window.clearTimeout(spinTimer.current);
      spinTimer.current = null;
    }
    setRolling(false);
    setSpinFace(face);
    setBoardBurst(face);
    pendingValue.current = null;
    if (revealTimer.current) window.clearTimeout(revealTimer.current);
    revealTimer.current = window.setTimeout(endReveal, REVEAL_MS);
  }

  function finishSpinOrWait() {
    spinTimer.current = null;
    if (pendingValue.current != null) {
      reveal(pendingValue.current);
      return;
    }
    // Result not in yet — hard-stop spin after grace so it never loops forever
    spinTimer.current = window.setTimeout(() => {
      spinTimer.current = null;
      if (pendingValue.current != null) {
        reveal(pendingValue.current);
      } else {
        stopFaceSpin();
        setRolling(false);
        setDiceSeat(null);
        animating.current = false;
      }
    }, 1500);
  }

  function beginRollAnimation(seat: PlayerColor, value?: number) {
    clearTimers();
    animating.current = true;
    pendingValue.current = value ?? null;
    setDiceSeat(seat);
    setBoardBurst(null);
    setRolling(true);
    startFaceSpin();

    spinTimer.current = window.setTimeout(finishSpinOrWait, ROLL_MS);
  }

  useEffect(() => {
    const roll = game.lastRoll;
    if (seenRollAt.current === null) {
      seenRollAt.current = roll?.at ?? 0;
      return;
    }
    if (!roll?.at || roll.at === seenRollAt.current) return;
    seenRollAt.current = roll.at;

    const value = Math.min(6, Math.max(1, Number(roll.value)));
    const seat = roll.color ?? game.turnColor;
    pendingValue.current = value;

    if (animating.current) {
      // Local roll already spinning — lock seat + finish on the 1s timer
      setDiceSeat(seat);
      return;
    }

    beginRollAnimation(seat, value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.lastRoll?.at, game.lastRoll?.value, game.lastRoll?.color]);

  useEffect(() => {
    return () => clearTimers();
  }, []);

  async function handleDiceClick() {
    if (!canRoll || busy || rolling || animating.current) return;
    if (!myColor || myColor !== game.turnColor) return;

    beginRollAnimation(game.turnColor);
    try {
      await onRoll();
    } catch {
      clearTimers();
      pendingValue.current = null;
      animating.current = false;
      setRolling(false);
      setDiceSeat(null);
    }
  }

  return (
    <div className="game-layout">
      <p className="game-status-line" role="status">
        {game.winner
          ? `${game.winner.toUpperCase()} wins!`
          : rolling
            ? "Rolling…"
            : game.message ||
              (isMyTurn
                ? "Your turn"
                : `Waiting for ${turnPlayer?.name ?? "opponent"}`)}
      </p>

      <div className="board-stage">
        <div className="board-wrap" role="grid" aria-label="Ludo board">
          {game.activeColors.map((color) => {
            const player = players.find((p) => p.color === color);
            const home = (game.tokens[color] ?? []).filter(
              (t) => t.progress === FINISHED,
            ).length;
            const isTurn = color === game.turnColor && !game.winner;
            const showDice = activeDiceColor === color;

            return (
              <div
                key={color}
                className={`board-player board-player-${color} ${isTurn ? "is-turn" : ""} ${color === myColor ? "is-you" : ""}`}
              >
                <span className="board-player-dot" aria-hidden />
                <div className="board-player-text">
                  <strong>
                    {player?.name ?? color}
                    {color === myColor ? " · you" : ""}
                  </strong>
                  <span>{home}/4 home</span>
                </div>

                {showDice && (
                  <button
                    type="button"
                    className={`board-dice ${canRoll && !rolling ? "ready" : ""} ${shownDice ? "showing" : ""} ${rolling ? "rolling" : ""} ${boardBurst ? "reveal" : ""}`}
                    onClick={handleDiceClick}
                    disabled={!canRoll || busy || rolling}
                    aria-label={
                      rolling
                        ? "Dice rolling"
                        : canRoll
                          ? "Roll dice"
                          : `Dice ${shownDice ?? ""}`
                    }
                  >
                    <span className="board-dice-face">
                      {shownDice ? DICE_FACES[shownDice - 1] : "🎲"}
                    </span>
                  </button>
                )}
              </div>
            );
          })}

          {boardBurst != null && activeDiceColor && (
            <div
              className={`dice-seat-burst dice-seat-burst-${activeDiceColor}`}
              aria-live="polite"
            >
              <span className="dice-seat-burst-face">
                {DICE_FACES[boardBurst - 1]}
              </span>
              <strong className="dice-seat-burst-num">{boardBurst}</strong>
            </div>
          )}

          <div className="ludo-board">
            {Array.from({ length: BOARD_SIZE * BOARD_SIZE }, (_, i) => {
              const r = Math.floor(i / BOARD_SIZE);
              const c = i % BOARD_SIZE;
              const meta = getCellMeta(r, c);
              const pieces = tokensByCell.get(cellKey(r, c)) ?? [];
              const isBlock =
                pieces.length >= 2 &&
                pieces.every((p) => p.color === pieces[0].color);

              const className = [
                "cell",
                `kind-${meta.kind}`,
                meta.color ? `color-${meta.color}` : "",
                meta.isSafe ? "is-safe" : "",
                meta.isStart ? "is-start" : "",
                meta.isHomeEntry ? "is-home-entry" : "",
                isBlock ? "has-block" : "",
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <div
                  key={cellKey(r, c)}
                  className={className}
                  role="gridcell"
                  data-rc={`${r},${c}`}
                  data-path={meta.pathIndex ?? undefined}
                >
                  {meta.kind === "safe" && (
                    <span className="safe-icon-wrap" aria-hidden>
                      <SafeZoneIcon className="safe-icon" />
                    </span>
                  )}
                  {meta.kind === "start" && (
                    <span className="start-mark" aria-hidden>
                      <SafeZoneIcon className="safe-icon start-safe" />
                    </span>
                  )}
                  {meta.kind === "finish" && meta.color && (
                    <span
                      className={`finish-tri finish-${meta.color}`}
                      aria-hidden
                    />
                  )}
                  {meta.kind === "center" && (
                    <span className="center-hub" aria-hidden />
                  )}

                  {pieces.map((piece, idx) => (
                    <button
                      key={`${piece.color}-${piece.tokenId}`}
                      type="button"
                      className={`token token-${piece.color} ${piece.selectable ? "selectable" : ""} ${isBlock ? "blocked-stack" : ""}`}
                      style={{
                        transform: `translate(${idx * 4}px, ${idx * -3}px)`,
                      }}
                      disabled={!piece.selectable || busy || diceAnimating}
                      onClick={() => onMoveToken(piece.tokenId)}
                      aria-label={`${piece.color} token ${piece.tokenId + 1}`}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
