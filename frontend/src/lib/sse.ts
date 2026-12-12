import api from './api';
import { queryClient } from './queryClient';

// Same-origin by default (Vite dev proxy routes /api → backend).
const API_BASE = import.meta.env.VITE_API_URL || '/api';

/**
 * Shape of the JSON payloads the backend pushes over SSE. Handlers only rely on
 * a handful of well-known fields, so the rest is left open for future events.
 */
export interface SSEPayload {
  message?: string;
  orderNumber?: string;
  source?: string;
  orderId?: string;
  status?: string;
  [key: string]: unknown;
}

export type SSEHandler = (data: SSEPayload) => void;

export interface SSEOptions {
  onOrderCreated?: SSEHandler;
  onOrderStatusUpdated?: SSEHandler;
  onOrderReadyToServe?: SSEHandler;
  onPaymentConfirmed?: SSEHandler;
  onSessionOpened?: SSEHandler;
  onSessionClosing?: SSEHandler;
  onSessionClosed?: SSEHandler;
  onOrderItemUpdated?: SSEHandler;
  onConnected?: () => void;
  onDisconnected?: () => void;
}

type OptionsGetter = () => SSEOptions;
type Unsubscribe = () => void;

/** Map a wire event name to the option callback it should reach. */
const EVENT_HANDLERS: Record<string, keyof SSEOptions> = {
  'order:created': 'onOrderCreated',
  'order:status_updated': 'onOrderStatusUpdated',
  'order:ready_to_serve': 'onOrderReadyToServe',
  'order:items_updated': 'onOrderItemUpdated',
  'order:item_updated': 'onOrderItemUpdated',
  'payment:confirmed': 'onPaymentConfirmed',
  'session:opened': 'onSessionOpened',
  'session:closing': 'onSessionClosing',
  'session:closed': 'onSessionClosed',
};

const BASE_RECONNECT_MS = 1000;
const MAX_RECONNECT_MS = 30000;
/** While offline, refresh active queries so the UI is not frozen on stale data. */
const POLL_FALLBACK_MS = 15000;
/** Survive React StrictMode's mount → unmount → mount cycle. */
const STOP_DEBOUNCE_MS = 150;

/**
 * One EventSource per browser tab, shared by every component that calls
 * `useSSE`. A page with a layout, a queue and a toast listener used to open
 * three sockets; they now share one, which also means one ticket fetch and one
 * reconnect loop instead of several racing each other.
 */
class RealtimeClient {
  private listeners = new Map<number, OptionsGetter>();
  private nextId = 1;

  private started = false;
  private connected = false;
  private hadConnection = false;

  private es: EventSource | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private ticketRequest: Promise<string | null> | null = null;

  subscribe(getOptions: OptionsGetter): Unsubscribe {
    const id = this.nextId++;
    this.listeners.set(id, getOptions);

    // A pending stop means every subscriber just left; cancel it.
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }

    this.start();

    return () => {
      this.listeners.delete(id);
      if (this.listeners.size > 0) return;

      this.stopTimer = setTimeout(() => {
        this.stopTimer = null;
        if (this.listeners.size === 0) this.stop();
      }, STOP_DEBOUNCE_MS);
    };
  }

  private start(): void {
    if (this.started) {
      if (!this.es && !this.reconnectTimer) void this.connect();
      return;
    }
    this.started = true;
    void this.connect();
  }

  private stop(): void {
    this.started = false;
    this.connected = false;
    this.reconnectAttempt = 0;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPolling();
    this.teardownEventSource();
  }

  private async connect(): Promise<void> {
    if (!this.started || this.es) return;

    if (!sessionStorage.getItem('accessToken')) {
      this.scheduleReconnect();
      return;
    }

    const ticket = await this.fetchTicket();
    if (!ticket) {
      this.scheduleReconnect();
      return;
    }
    if (!this.started || this.es) return;

    const es = new EventSource(`${API_BASE}/events?ticket=${encodeURIComponent(ticket)}`, {
      withCredentials: true,
    });
    this.es = es;

    es.onopen = () => {
      const reconnected = this.hadConnection;
      this.hadConnection = true;
      this.connected = true;
      this.reconnectAttempt = 0;
      this.stopPolling();
      this.notifyConnected();

      // Events sent while the socket was down were missed, so reconcile the
      // cache. The first connection has nothing to reconcile.
      if (reconnected) void this.refreshQueries();
    };

    es.onerror = () => {
      this.handleDrop();
    };

    for (const [eventName, handlerKey] of Object.entries(EVENT_HANDLERS)) {
      es.addEventListener(eventName, (event: MessageEvent) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(event.data);
        } catch {
          return;
        }
        const data: SSEPayload =
          parsed !== null && typeof parsed === 'object' ? (parsed as SSEPayload) : {};
        this.dispatch(handlerKey, data);
      });
    }

    // The server sends a no-op heartbeat to keep intermediaries from closing
    // idle connections; nothing to do with it here.
    es.addEventListener('ping', () => {});
  }

  private handleDrop(): void {
    if (this.connected) {
      this.connected = false;
      this.notifyDisconnected();
    }

    this.teardownEventSource();
    if (!this.started) return;

    this.startPollingFallback();
    this.scheduleReconnect();
  }

  private teardownEventSource(): void {
    if (!this.es) return;
    this.es.onopen = null;
    this.es.onerror = null;
    this.es.close();
    this.es = null;
  }

  private scheduleReconnect(): void {
    if (!this.started || this.reconnectTimer) return;

    const attempt = this.reconnectAttempt++;
    const base = Math.min(BASE_RECONNECT_MS * 2 ** attempt, MAX_RECONNECT_MS);
    // Jitter spreads reconnect storms when many tabs recover at once.
    const delay = base + Math.random() * base * 0.3;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }

  private startPollingFallback(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      if (!this.started) return;
      void this.refreshQueries();
    }, POLL_FALLBACK_MS);
  }

  private stopPolling(): void {
    if (!this.pollTimer) return;
    clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  private fetchTicket(): Promise<string | null> {
    if (this.ticketRequest) return this.ticketRequest;

    this.ticketRequest = api
      .post('/events/ticket')
      .then((res) => (typeof res.data?.ticket === 'string' ? res.data.ticket : null))
      .catch(() => null)
      .finally(() => {
        this.ticketRequest = null;
      });

    return this.ticketRequest;
  }

  private refreshQueries(): Promise<void> {
    // Refetches active queries; inactive ones are marked stale for their next mount.
    return queryClient.invalidateQueries();
  }

  private dispatch(handlerKey: keyof SSEOptions, data: SSEPayload): void {
    for (const getOptions of this.listeners.values()) {
      const handler = getOptions()[handlerKey] as SSEHandler | undefined;
      if (typeof handler !== 'function') continue;
      try {
        handler(data);
      } catch (error) {
        console.error('SSE listener failed:', error);
      }
    }
  }

  private notifyConnected(): void {
    for (const getOptions of this.listeners.values()) {
      try {
        getOptions().onConnected?.();
      } catch (error) {
        console.error('SSE onConnected listener failed:', error);
      }
    }
  }

  private notifyDisconnected(): void {
    for (const getOptions of this.listeners.values()) {
      try {
        getOptions().onDisconnected?.();
      } catch (error) {
        console.error('SSE onDisconnected listener failed:', error);
      }
    }
  }

  /** Exposed for diagnostics; not used by the UI. */
  isConnected(): boolean {
    return this.connected;
  }
}

export const realtime = new RealtimeClient();
