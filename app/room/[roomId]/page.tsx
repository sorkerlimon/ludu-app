import { RoomLobby } from "@/components/RoomLobby";

export default async function RoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;

  return (
    <div className="room-page">
      <div className="board-wash" aria-hidden />
      <RoomLobby roomId={roomId.toUpperCase()} />
    </div>
  );
}
