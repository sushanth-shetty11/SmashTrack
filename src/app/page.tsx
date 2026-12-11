import { io } from "next/cache";
import { Suspense } from "react";
import SmashTrack from "@/components/smashtrack";
import { getWorkspaceBootstrap } from "@/lib/supabase/repository";

async function SmashTrackLoader() {
  await io();
  const initialBootstrap = await getWorkspaceBootstrap();
  return <SmashTrack initialBootstrap={initialBootstrap} />;
}

export default function Home() {
  return (
    <Suspense fallback={<div className="workspace-loading">Loading SmashTrack…</div>}>
      <SmashTrackLoader />
    </Suspense>
  );
}
