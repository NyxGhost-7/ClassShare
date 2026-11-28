
import DropExperience from "../../../components/drop/DropExperience";

export default async function DropRoomPage({ params }) {
  const { roomId } = await params;

  return (
    <DropExperience
      initialCode={roomId}
    />
  );
}
