
import {
  experimental_upgradeWebSocket
} from "@vercel/functions";

import {
  attachDropSocket
} from "../../../../lib/drop/hub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export function GET(request) {
  const origin = request.headers.get("origin");

  const allowedOrigins = (
    process.env.DROP_ALLOWED_ORIGINS ||
    process.env.NEXTAUTH_URL ||
    "http://localhost:3000"
  )
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""));

  if (
    origin &&
    !allowedOrigins.includes(origin.replace(/\/$/, ""))
  ) {
    return new Response("Origin not allowed", {
      status: 403
    });
  }

  return experimental_upgradeWebSocket((ws) => {
    attachDropSocket(ws);
  });
}
