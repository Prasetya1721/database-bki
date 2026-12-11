import crypto from "node:crypto";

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
  __certtrackPortalListeners?: Set<Listener>;
};

if (!globalBus.__certtrackListeners) {
  globalBus.__certtrackListeners = new Set();
}

if (!globalBus.__certtrackPortalListeners) {
  globalBus.__certtrackPortalListeners = new Set();
}

export function subscribeRealtime(listener: Listener): () => void {
  globalBus.__certtrackListeners!.add(listener);
  return () => {
    globalBus.__certtrackListeners!.delete(listener);
  };
}

export function subscribePortalRealtime(listener: Listener): () => void {
  globalBus.__certtrackPortalListeners!.add(listener);
  return () => {
    globalBus.__certtrackPortalListeners!.delete(listener);
  };
}

export function getRealtimeStats(): {
  internalClients: number;
  portalClients: number;
} {
  return {
    internalClients: globalBus.__certtrackListeners?.size ?? 0,
    portalClients: globalBus.__certtrackPortalListeners?.size ?? 0,
  };
}

export function broadcastRealtime(
  event: Omit<RealtimeEvent, "id" | "at">
): RealtimeEvent {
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

  for (const listener of globalBus.__certtrackPortalListeners!) {
    try {
      listener(payload);
    } catch {
      // Abaikan listener portal yang sudah tertutup
    }
  }

  return payload;
}
