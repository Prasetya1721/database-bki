export interface RealtimeEvent {
  id: string;
  entity: string;
  action: "INSERT" | "UPDATE" | "DELETE" | "SYNC";
  entityId?: string;
  summary?: string;
  at: string;
}

type Listener = (event: RealtimeEvent) => void;

const globalBus = globalThis as unknown as {
  __certtrackListeners?: Set<Listener>;
};

if (!globalBus.__certtrackListeners) {
  globalBus.__certtrackListeners = new Set();
}

export function subscribeRealtime(listener: Listener): () => void {
  globalBus.__certtrackListeners!.add(listener);
  return () => {
    globalBus.__certtrackListeners!.delete(listener);
  };
}

export function broadcastRealtime(
  event: Omit<RealtimeEvent, "id" | "at">
): void {
  const payload: RealtimeEvent = {
    ...event,
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
  };
  for (const listener of globalBus.__certtrackListeners!) {
    try {
      listener(payload);
    } catch {
      // Abaikan listener yang sudah tertutup
    }
  }
}
