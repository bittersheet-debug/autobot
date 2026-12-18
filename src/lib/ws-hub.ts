import type { WebSocket } from "ws";

export interface WsClientMeta {
  ws: WebSocket;
  role: "OWNER" | "SUPERADMIN";
  ownerId?: number;
  userId?: number;
}

const g = globalThis as unknown as {
  __autoorderWsClients?: Set<WsClientMeta>;
};

function getClients(): Set<WsClientMeta> {
  if (!g.__autoorderWsClients) {
    g.__autoorderWsClients = new Set();
  }
  return g.__autoorderWsClients;
}

export function registerWsClient(client: WsClientMeta): void {
  const clients = getClients();
  clients.add(client);
  client.ws.on("close", () => {
    clients.delete(client);
  });
  client.ws.on("error", () => {
    clients.delete(client);
  });
}

export function emitToOwner(
  ownerId: number,
  event: string,
  data: Record<string, unknown> = {}
): void {
  const payload = JSON.stringify({
    event,
    ownerId,
    data,
    timestamp: new Date().toISOString(),
  });
  for (const client of getClients()) {
    if (
      client.role === "OWNER" &&
      client.ownerId === ownerId &&
      client.ws.readyState === 1
    ) {
      try {
        client.ws.send(payload);
      } catch {
        // ignore broken socket
      }
    }
  }
}

export function emitToSuperAdmin(
  event: string,
  data: Record<string, unknown> = {}
): void {
  const payload = JSON.stringify({
    event,
    data,
    timestamp: new Date().toISOString(),
  });
  for (const client of getClients()) {
    if (client.role === "SUPERADMIN" && client.ws.readyState === 1) {
      try {
        client.ws.send(payload);
      } catch {
        // ignore broken socket
      }
    }
  }
}

export function getWsClientCount(): { owners: number; superadmins: number } {
  let owners = 0;
  let superadmins = 0;
  for (const c of getClients()) {
    if (c.ws.readyState !== 1) continue;
    if (c.role === "OWNER") owners++;
    else if (c.role === "SUPERADMIN") superadmins++;
  }
  return { owners, superadmins };
}
