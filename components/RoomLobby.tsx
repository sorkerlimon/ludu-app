"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmModal } from "@/components/ConfirmModal";
import { LudoBoard } from "@/components/LudoBoard";
import {
  moveToken,
  passTurnOnTimeout,
  rollDice,
  tryAutoStartWhenFull,
} from "@/lib/game";
import { clearLastRoom, getLocalPlayer, saveLastRoom } from "@/lib/player";
import {
  leaveRoom,
  setPlayerOnline,
  subscribeToRoom,
} from "@/lib/rooms";
import type { LocalPlayer, Player, Room } from "@/lib/types";
import { PLAYER_COLORS } from "@/lib/types";
import { colorsForPlayerCount } from "@/lib/ludo/seating";

const COLOR_LABEL: Record<string, string> = {
  red: "Red",
  green: "Green",
  yellow: "Yellow",
  blue: "Blue",
};

function sortedPlayers(room: Room): Player[] {
  return Object.values(room.players ?? {}).sort(
    (a, b) => a.joinedAt - b.joinedAt,
  );
}

export function RoomLobby({ roomId }: { roomId: string }) {
  const router = useRouter();
  const [localPlayer, setLocalPlayer] = useState<LocalPlayer | null>(null);
  const [ready, setReady] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const autoStartTried = useRef(false);

  useEffect(() => {
    const player = getLocalPlayer();
    setLocalPlayer(player);
    setReady(true);
    if (!player) {
      router.replace("/");
    }
  }, [router]);

  useEffect(() => {
    if (!localPlayer) return;

    const unsub = subscribeToRoom(roomId, (next) => {
      setRoom(next);
      if (!next) {
        setError("This room no longer exists.");
        return;
      }
      if (!next.players?.[localPlayer.id]) {
        // Left yourself, or removed — go home unless finished forfeit win already shown
        if (next.status !== "finished") {
          setError("You are not in this room.");
        }
      } else {
        setError(null);
      }
    });

    void setPlayerOnline(roomId, localPlayer.id, true);

    return () => {
      unsub();
    };
  }, [roomId, localPlayer]);

  // Remember this room so closing the browser can still resume from home
  useEffect(() => {
    if (!room || !localPlayer) return;
    if (!room.players?.[localPlayer.id]) return;
    if (!room.password) return;
    saveLastRoom(room.id, room.password);
  }, [room, localPlayer]);

  // Auto-start as soon as the room is full and everyone is online
  useEffect(() => {
    if (!room || !localPlayer) return;
    if (room.status !== "waiting") {
      autoStartTried.current = false;
      return;
    }
    const list = Object.values(room.players ?? {});
    const full =
      list.length >= room.maxPlayers && list.every((p) => p.online);
    if (!full) {
      autoStartTried.current = false;
      return;
    }
    if (autoStartTried.current) return;
    autoStartTried.current = true;
    void tryAutoStartWhenFull(roomId);
  }, [room, roomId, localPlayer]);

  if (!ready || !localPlayer) {
    return (
      <div className="room-shell">
        <p className="form-hint">Loading…</p>
      </div>
    );
  }

  const self = localPlayer;
  const players = room ? sortedPlayers(room) : [];
  const onlineCount = players.filter((p) => p.online).length;
  const me = room?.players?.[self.id];
  const playing = room?.status === "playing" || room?.status === "finished";
  const forfeitWin =
    room?.status === "finished" &&
    room.lastResult?.reason === "forfeit" &&
    room.lastResult.winnerId === self.id;
  const iAmWinner =
    room?.status === "finished" &&
    (room.lastResult?.winnerId === self.id ||
      room.game?.winner === me?.color);

  async function handleCopy() {
    if (!room) return;
    const text = `Room: ${room.id}\nPassword: ${room.password}`;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function confirmLeave() {
    setLeaving(true);
    setError(null);
    try {
      await leaveRoom(roomId, self.id);
      clearLastRoom();
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave.");
      setLeaving(false);
      setLeaveOpen(false);
    }
  }

  async function handleRoll() {
    setBusy(true);
    setError(null);
    try {
      await rollDice(roomId, self);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not roll.");
    } finally {
      setBusy(false);
    }
  }

  async function handleMove(tokenId: number) {
    setBusy(true);
    setError(null);
    try {
      await moveToken(roomId, self, tokenId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move.");
    } finally {
      setBusy(false);
    }
  }

  async function handleTurnTimeout() {
    try {
      await passTurnOnTimeout(roomId);
    } catch {
      // Transaction-guarded in lib/game.ts — transient failures are harmless;
      // the countdown re-fires or another client advances the turn.
    }
  }

  function handleRollAnimationDone(game: NonNullable<Room["game"]>) {
    if (game.winner || game.dice == null) return;
    const meNow = room?.players?.[self.id];
    if (!meNow || meNow.color !== game.turnColor) return;
    const ids = (game.selectableTokenIds ?? []).map(Number);
    // Only auto-move when exactly one legal piece — after dice animation
    if (ids.length === 1) {
      void handleMove(ids[0]);
    }
  }

  return (
    <div className={`room-shell wide ${playing ? "is-playing" : ""}`}>
      {playing && (
        <div className="match-brand">
          <p className="match-brand-title">Ludoo</p>
          <p className="match-brand-sub">Game Of Unity</p>
        </div>
      )}
      <header className={`room-header ${playing ? "compact" : ""}`}>
        <div>
          {!playing && <p className="eyebrow">Lobby</p>}
          <h1>
            {playing ? (
              <span className="room-id-chip">{roomId}</span>
            ) : (
              `Room ${roomId}`
            )}
          </h1>
        </div>
        <button
          type="button"
          className="ghost-btn"
          onClick={() => setLeaveOpen(true)}
        >
          Leave
        </button>
      </header>

      {forfeitWin && (
        <section className="win-banner" role="status">
          <p className="eyebrow">Victory</p>
          <h2>You are the winner!</h2>
          <p>
            <strong>{room?.lastResult?.leftPlayerName ?? "Opponent"}</strong>{" "}
            left the match.
          </p>
        </section>
      )}

      {room?.status === "finished" &&
        room.lastResult &&
        !forfeitWin &&
        iAmWinner &&
        room.lastResult.reason !== "forfeit" && (
          <section className="win-banner" role="status">
            <p className="eyebrow">Victory</p>
            <h2>You are the winner!</h2>
          </section>
        )}

      {room && !playing && (
        <section className="room-meta">
          <div>
            <span>Password</span>
            <strong>{room.password}</strong>
          </div>
          <div>
            <span>Status</span>
            <strong className={`status-${room.status}`}>{room.status}</strong>
          </div>
          <div>
            <span>Online</span>
            <strong>
              {onlineCount}/{room.maxPlayers}
            </strong>
          </div>
          <button type="button" className="ghost-btn" onClick={handleCopy}>
            {copied ? "Copied!" : "Copy invite"}
          </button>
        </section>
      )}

      {!playing && (
        <section className="player-grid" aria-label="Players in room">
          {(room
            ? colorsForPlayerCount(room.maxPlayers)
            : [...PLAYER_COLORS]
          ).map((color) => {
            const player = players.find((p) => p.color === color);
            return (
              <article
                key={color}
                className={`player-seat seat-${color} ${player ? "filled" : "empty"} ${player?.online ? "online" : ""}`}
              >
                <div className="seat-token" aria-hidden />
                {player ? (
                  <>
                    <h2>{player.name}</h2>
                    <p>
                      {COLOR_LABEL[color]}
                      {player.id === self.id ? " · You" : ""}
                    </p>
                    <span className="presence">
                      {player.online ? "Online" : "Away"}
                    </span>
                  </>
                ) : (
                  <>
                    <h2>Waiting…</h2>
                    <p>
                      {COLOR_LABEL[color]} seat
                      {room?.maxPlayers === 2 ? " · diagonal" : ""}
                    </p>
                  </>
                )}
              </article>
            );
          })}
        </section>
      )}

      {error && <p className="form-error">{error}</p>}

      {room?.status === "waiting" && (
        <p className="form-hint">
          {players.length >= (room.maxPlayers ?? 2) &&
          players.every((p) => p.online)
            ? "All players ready — starting match…"
            : `Waiting for players (${players.length}/${room.maxPlayers}). Match starts automatically when the room is full.`}
        </p>
      )}

      {playing && room?.game && (
        <LudoBoard
          game={room.game}
          myColor={me?.color ?? null}
          players={players}
          onRoll={handleRoll}
          onMoveToken={handleMove}
          onRollAnimationDone={handleRollAnimationDone}
          onTurnTimeout={handleTurnTimeout}
          busy={busy || room.status === "finished"}
        />
      )}

      {room?.status === "finished" && room.lastResult && (
        <section className="result-card">
          <h2>
            {room.lastResult.reason === "forfeit"
              ? "Opponent left"
              : "Match finished"}
          </h2>
          <p>
            {room.lastResult.reason === "forfeit" ? (
              <>
                <strong>{room.lastResult.leftPlayerName}</strong> left —{" "}
                <strong>{room.lastResult.winnerName}</strong> wins!
              </>
            ) : (
              <>
                Winner: <strong>{room.lastResult.winnerName}</strong> (
                {room.lastResult.winnerColor})
              </>
            )}
          </p>
          <ul className="score-list">
            {room.lastResult.players.map((p) => (
              <li key={p.id} className={`score-row seat-${p.color}`}>
                <span className="seat-token tiny" />
                <span>
                  {p.name}
                  {p.isWinner ? " · Winner" : ""}
                </span>
                <strong>{p.tokensHome}/4 home</strong>
              </li>
            ))}
          </ul>
          <p className="muted-mini">
            Result saved · {new Date(room.lastResult.finishedAt).toLocaleString()}
          </p>
        </section>
      )}

      <ConfirmModal
        open={leaveOpen}
        title="Leave this match?"
        description={
          room?.status === "playing"
            ? "If you leave now, you will forfeit and the other player will win."
            : "You will leave this room and return to the lobby."
        }
        confirmLabel={room?.status === "playing" ? "Leave & forfeit" : "Leave room"}
        cancelLabel="Stay"
        danger
        busy={leaving}
        onCancel={() => {
          if (!leaving) setLeaveOpen(false);
        }}
        onConfirm={confirmLeave}
      />
    </div>
  );
}
