"use client";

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
  onRoll: () => void;
  onMoveToken: (tokenId: number) => void;
  busy?: boolean;
};

const DICE_FACES = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

export function LudoBoard({
  game,
  myColor,
  players,
  onRoll,
  onMoveToken,
  busy,
}: Props) {
  const isMyTurn = myColor != null && myColor === game.turnColor;
  const canRoll = isMyTurn && game.dice == null && !game.winner;
  const canMove = isMyTurn && game.dice != null && !game.winner;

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
          canMove &&
          color === game.turnColor &&
          (game.selectableTokenIds ?? [])
            .map(Number)
            .includes(Number(token.id)),
      });
      tokensByCell.set(key, list);
    }
  }

  const turnPlayer = players.find((p) => p.color === game.turnColor);

  return (
    <div className="game-layout">
      <p className="game-status-line" role="status">
        {game.winner
          ? `${game.winner.toUpperCase()} wins!`
          : game.message ||
            (isMyTurn ? "Your turn" : `Waiting for ${turnPlayer?.name ?? "opponent"}`)}
      </p>

      <div className="board-stage">
        <div className="board-wrap" role="grid" aria-label="Ludo board">
          {game.activeColors.map((color) => {
            const player = players.find((p) => p.color === color);
            const home = (game.tokens[color] ?? []).filter(
              (t) => t.progress === FINISHED,
            ).length;
            const isTurn = color === game.turnColor && !game.winner;
            const showDice = isTurn;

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
                    className={`board-dice ${canRoll ? "ready" : ""} ${game.dice ? "showing" : ""}`}
                    onClick={onRoll}
                    disabled={!canRoll || busy}
                    aria-label={canRoll ? "Roll dice" : `Dice ${game.dice ?? ""}`}
                  >
                    <span className="board-dice-face">
                      {game.dice ? DICE_FACES[game.dice - 1] : "🎲"}
                    </span>
                  </button>
                )}
              </div>
            );
          })}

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
                      disabled={!piece.selectable || busy}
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
