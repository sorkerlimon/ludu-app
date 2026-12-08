"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LudoBoard } from "@/components/LudoBoard";
import { isAdminAuthed } from "@/lib/admin-auth";
import { passTurnOnTimeout } from "@/lib/game";
import { subscribeToRoom } from "@/lib/rooms";
import type { Player, Room } from "@/lib/types";

function sortedPlayers(room: Room): Player[] {
  return Object.values(room.players ?? {}).sort(
    (a, b) => a.joinedAt - b.joinedAt,
  );
}

export function SpectateView({ roomId }: { roomId: string }) {
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdminAuthed()) {
      router.replace("/admin");
      return;
    }
    setAllowed(true);
  }, [router]);

  useEffect(() => {
    if (!allowed) return;
    return subscribeToRoom(roomId, (next) => {
      setRoom(next);
      if (!next) setError("Room not found.");
      else setError(null);
    });
  }, [allowed, roomId]);

  if (!allowed) {
    return (
      <div className="room-shell">
        <p className="form-hint">Checking admin access…</p>
      </div>
    );
  }

  const players = room ? sortedPlayers(room) : [];
  const playing = room?.status === "playing" || room?.status === "finished";

  return (
    <div className="room-shell wide">
      <header className="room-header">
        <div>
          <p className="eyebrow">Spectator mode</p>
          <h1>Room {roomId}</h1>
        </div>
        <div className="admin-inline">
          <Link className="ghost-btn" href="/admin">
            Admin
          </Link>
        </div>
      </header>

      <p className="spectate-banner">
        Live watch only — you cannot roll or move tokens.
      </p>

      {room && (
        <section className="room-meta">
          <div>
            <span>Status</span>
            <strong className={`status-${room.status}`}>{room.status}</strong>
          </div>
          <div>
            <span>Players</span>
            <strong>{players.length}</strong>
          </div>
          {room.lastResult && (
            <div>
              <span>Winner</span>
              <strong>{room.lastResult.winnerName}</strong>
            </div>
          )}
        </section>
      )}

      {error && <p className="form-error">{error}</p>}

      {room?.status === "waiting" && (
        <p className="form-hint">
          Waiting for players — match starts automatically when the room is
          full.
        </p>
      )}

      {playing && room?.game && (
        <LudoBoard
          game={room.game}
          myColor={null}
          players={players}
          onRoll={() => undefined}
          onMoveToken={() => undefined}
          onTurnTimeout={() => passTurnOnTimeout(roomId).catch(() => undefined)}
        />
      )}

      {room?.status === "finished" && room.lastResult && (
        <section className="result-card">
          <h2>Match result</h2>
          <p>
            Winner: <strong>{room.lastResult.winnerName}</strong> (
            {room.lastResult.winnerColor})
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
        </section>
      )}
    </div>
  );
}
