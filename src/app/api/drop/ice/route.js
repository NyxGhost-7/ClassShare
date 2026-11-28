
import { NextResponse } from "next/server";

import { redis } from "../../../../lib/drop/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
    const token = process.env.CLOUDFLARE_TURN_API_TOKEN;

    if (!keyId || !token) {
      return NextResponse.json(
        { message: "TURN credentials are not configured" },
        { status: 503 }
      );
    }

    // Simple IP-based rate limiting
    if (redis) {
      const ip =
        request.headers.get("x-forwarded-for")
          ?.split(",")[0]
          ?.trim() || "unknown";

      const rateKey = `drop:ice:rate:${ip}`;

      const count = await redis.incr(rateKey);

      if (count === 1) {
        await redis.expire(rateKey, 60);
      }

      if (count > 30) {
        return NextResponse.json(
          { message: "Too many credential requests" },
          { status: 429 }
        );
      }
    }

    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          ttl: 86400
        }),
        cache: "no-store"
      }
    );

    const data = await response.json();

    if (!response.ok || !data.iceServers?.length) {
      console.error("TURN CREDENTIAL ERROR:", {
        status: response.status,
        response: data
      });

      return NextResponse.json(
        { message: "Unable to generate TURN credentials" },
        { status: 502 }
      );
    }

    const hasTurn = data.iceServers.some((server) => {
      const urls = Array.isArray(server.urls)
        ? server.urls
        : [server.urls];

      return urls.some((url) => /^turns?:/i.test(url));
    });

    if (!hasTurn) {
      return NextResponse.json(
        { message: "TURN service returned no relay servers" },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        iceServers: data.iceServers
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );

  } catch (error) {
    console.error("[DROP TURN API]", error);

    return NextResponse.json(
      { message: "TURN service is unavailable" },
      { status: 500 }
    );
  }
}
