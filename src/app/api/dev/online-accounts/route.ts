import { NextResponse } from "next/server";
import { getDeveloperSession } from "@/lib/server/dev-auth";
import {
  clearPresenceLogs,
  getPresenceSnapshot,
  subscribePresence,
} from "@/lib/server/presence";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getDeveloperSession();
  if (!session) {
    return NextResponse.json(
      { error: "Akses ditolak. Khusus Developer BKI." },
      { status: 401 }
    );
  }

  const url = new URL(req.url);
  if (url.searchParams.get("stream") !== "1") {
    return NextResponse.json(getPresenceSnapshot());
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          cleanup?.();
        }
      };

      send("presence", getPresenceSnapshot());

      const unsubscribe = subscribePresence((snapshot) => {
        send("presence", snapshot);
      });

      const refreshTimer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
          send("presence", getPresenceSnapshot());
        } catch {
          cleanup?.();
        }
      }, 15_000);

      cleanup = () => {
        clearInterval(refreshTimer);
        unsubscribe();
      };

      req.signal?.addEventListener("abort", () => {
        cleanup?.();
        try {
          controller.close();
        } catch {
          // ignore
        }
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function POST(req: Request) {
  const session = await getDeveloperSession();
  if (!session) {
    return NextResponse.json(
      { error: "Akses ditolak. Khusus Developer BKI." },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as { action?: string };
    if (body.action === "clear_logs") {
      clearPresenceLogs();
      return NextResponse.json({
        ok: true,
        snapshot: getPresenceSnapshot(),
      });
    }
    return NextResponse.json(
      { error: "Aksi tidak dikenali." },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 400 }
    );
  }
}
