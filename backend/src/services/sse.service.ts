import type { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

interface SSEClient {
  id: string;
  res: Response;
  userId: string;
  role: string;
  branchIds: string[];
}

interface BroadcastOptions {
  targetRoles?: string[];
  targetUserIds?: string[];
  excludeUserId?: string;
  /** Only deliver to clients that belong to this branch (admins always receive). */
  targetBranchId?: string;
}

/** A single user rarely legitimately needs more than a couple of tabs open. */
const MAX_CLIENTS_PER_USER = 5;
/** Reconnect hint handed to the browser, in milliseconds. */
const CLIENT_RETRY_MS = 3000;
/** Drop a client whose socket has buffered this much unread data. */
const MAX_BUFFERED_BYTES = 1_000_000;

class SSEService {
  private clients: Map<string, SSEClient> = new Map();
  private heartbeatInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.startHeartbeat();
  }

  addClient(userId: string, role: string, branchIds: string[], res: Response): string {
    const clientId = uuidv4();

    // Evict the oldest connection for this user before adding a new one so a
    // flapping client cannot accumulate unbounded sockets on a shared account.
    this.evictOldestForUser(userId);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    // Tell the browser how long to wait before reconnecting.
    res.write(`retry: ${CLIENT_RETRY_MS}\n\n`);
    res.write(`event: connected\ndata: ${JSON.stringify({ clientId })}\n\n`);
    res.flushHeaders?.();

    this.clients.set(clientId, { id: clientId, res, userId, role, branchIds });

    console.log(`📡 SSE client connected: ${clientId} (${role})`);

    return clientId;
  }

  removeClient(clientId: string): void {
    const client = this.clients.get(clientId);
    if (client) {
      this.clients.delete(clientId);
      console.log(`📡 SSE client disconnected: ${clientId} (${client.role})`);
    }
  }

  broadcast(event: string, data: unknown, options?: BroadcastOptions): void {
    const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

    this.clients.forEach((client) => {
      if (options?.targetRoles && !options.targetRoles.includes(client.role)) {
        return;
      }

      if (options?.targetUserIds && !options.targetUserIds.includes(client.userId)) {
        return;
      }

      if (options?.excludeUserId && client.userId === options.excludeUserId) {
        return;
      }

      // Cross-branch isolation: non-admins only receive events for their branches.
      if (
        options?.targetBranchId &&
        client.role !== 'ADMIN' &&
        !client.branchIds.includes(options.targetBranchId)
      ) {
        return;
      }

      this.safeWrite(client, message);
    });
  }

  getClientCount(): number {
    return this.clients.size;
  }

  private safeWrite(client: SSEClient, message: string): void {
    const { res } = client;

    // A half-open socket can look writable while the peer is gone. Buffering
    // without bound keeps the process alive for a client that will never read.
    if (res.writableEnded || res.destroyed || res.writableLength > MAX_BUFFERED_BYTES) {
      this.removeClient(client.id);
      return;
    }

    try {
      res.write(message);
    } catch {
      this.removeClient(client.id);
    }
  }

  private evictOldestForUser(userId: string): void {
    const owned: string[] = [];
    for (const client of this.clients.values()) {
      if (client.userId === userId) owned.push(client.id);
    }

    // Map iteration is insertion order, so the first N are the oldest.
    while (owned.length >= MAX_CLIENTS_PER_USER) {
      const oldest = owned.shift();
      if (!oldest) break;
      const client = this.clients.get(oldest);
      if (client) {
        try {
          client.res.end();
        } catch {
          // already closed
        }
      }
      this.removeClient(oldest);
    }
  }

  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      const message = `event: ping\ndata: ${JSON.stringify({ timestamp: Date.now() })}\n\n`;
      this.clients.forEach((client) => this.safeWrite(client, message));
    }, 30000);
  }

  destroy(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    this.clients.clear();
  }
}

export const sseService = new SSEService();
export default sseService;
