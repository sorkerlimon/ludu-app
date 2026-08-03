import { SpectateView } from "@/components/SpectateView";

export const metadata = {
  title: "Spectate — Ludoo",
};

export default async function SpectatePage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;

  return (
    <div className="room-page">
      <div className="board-wash" aria-hidden />
      <SpectateView roomId={roomId.toUpperCase()} />
    </div>
  );
}
