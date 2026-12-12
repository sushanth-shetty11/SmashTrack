import { io } from "next/cache";
import { Suspense } from "react";
import SmashTrack from "@/components/smashtrack";
import { parseAppRoute } from "@/lib/navigation";
import { getWorkspaceBootstrap } from "@/lib/supabase/repository";

// Every screen here shows one signed-in group's live data, so navigating into it can never be "instant"
// in the static-shell sense. Opt out of Next's dev-only instant-navigation check, which otherwise tries to
// render this page without a request and logs "Could not validate `instant`".
export const instant = false;

async function SmashTrackLoader({ params }: { params: Promise<{ slug?: string[] }> }) {
  await io();
  const { slug } = await params;
  const pathname = slug && slug.length > 0 ? `/${slug.join("/")}` : "/";
  const initialRoute = parseAppRoute(pathname);
  const initialBootstrap = await getWorkspaceBootstrap();
  return <SmashTrack initialBootstrap={initialBootstrap} initialRoute={initialRoute} />;
}

export default function AppCatchAllPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  return (
    <Suspense fallback={<div className="workspace-loading">Loading SmashTrack…</div>}>
      <SmashTrackLoader params={params} />
    </Suspense>
  );
}
