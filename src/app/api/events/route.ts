import { subscribeRealtime } from "@/lib/server/events";
import {
  disconnectOnlineAccount,
  touchOnlineAccount,
} from "@/lib/server/presence";
import { getSessionStaff } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionStaff();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            id: "connected",
            entity: "system",
            action: "SYNC",
            at: new Date().toISOString(),
          })}\n\n`
        )
      );

      const unsubscribe = subscribeRealtime((ev) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
        } catch {
          // Stream tertutup
        }
      });

      touchOnlineAccount({
        accountType: "internal",
        userId: user.id,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
        transport: "SSE",
        connectionDelta: 1,
        logDetail: "Terhubung ke stream realtime internal",
      });

      const keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
          touchOnlineAccount({
            accountType: "internal",
            userId: user.id,
            fullName: user.full_name,
            email: user.email,
            role: user.role,
            transport: "SSE",
          });
        } catch {
          clearInterval(keepalive);
        }
      }, 20000);

      cleanup = () => {
        clearInterval(keepalive);
        unsubscribe();
        disconnectOnlineAccount({
          accountType: "internal",
          userId: user.id,
          connectionDelta: -1,
        });
      };
    },
    cancel() {
      if (cleanup) cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
