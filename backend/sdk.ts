import { randomUUID } from 'node:crypto';

export type RouteResponse = {
  status: number;
  body: unknown;
};

export type RouteContext = {
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
  headers: Record<string, string | string[] | undefined>;
  user?: { id: string; email: string; name: string } | null;
};

export type RouteHandler = (ctx: RouteContext) => Promise<RouteResponse | void> | RouteResponse | void;

// In-memory store replacing @appdeploy/sdk db (data resets on server restart)
const tables = new Map<string, Map<string, Record<string, unknown>>>();

const getTable = (name: string) => {
  let table = tables.get(name);
  if (!table) {
    table = new Map<string, Record<string, unknown>>();
    tables.set(name, table);
  }
  return table;
};

export const db = {
  async get<T = Record<string, unknown>>(
    tableName: string,
    ids: string[],
    _opts?: { consistent?: boolean }
  ): Promise<(T | undefined)[]> {
    const table = getTable(tableName);
    return ids.map(id => {
      const record = table.get(id);
      return record ? ({ ...record } as T) : undefined;
    });
  },

  async add(tableName: string, records: Record<string, unknown>[]): Promise<void> {
    const table = getTable(tableName);
    for (const item of records) {
      const id = String(item.id || randomUUID());
      table.set(id, { ...item, id });
    }
  },

  async list<T = Record<string, unknown>>(
    tableName: string,
    opts?: { limit?: number }
  ): Promise<{ items: T[] }> {
    const table = getTable(tableName);
    const limit = opts?.limit ?? 100;
    const items = Array.from(table.values())
      .slice(0, Math.max(0, limit))
      .map(record => ({ ...record } as T));
    return { items };
  },

  async delete(tableName: string, ids: string[]): Promise<void> {
    const table = getTable(tableName);
    for (const id of ids) {
      table.delete(id);
    }
  },

  tx: {
    async add(tableName: string, records: Record<string, unknown>[]): Promise<void> {
      await db.add(tableName, records);
    },
    async update(
      tableName: string,
      updates: Array<{ id: string; record: Record<string, unknown> }>,
      opts?: { patch?: boolean }
    ): Promise<void> {
      const table = getTable(tableName);
      for (const { id, record } of updates) {
        const current = table.get(id) || { id };
        const next = opts?.patch ? { ...current, ...record, id } : { ...record, id };
        table.set(id, next);
      }
    },
  },
};

export const json = (data: unknown, status = 200): RouteResponse => ({
  status,
  body: data,
});

export const error = (message: string, status = 400): RouteResponse => ({
  status,
  body: { error: message, message },
});

export const router = (routes: Record<string, RouteHandler[]>) => routes;

// In-memory admin sessions for SuperAdmin portal
export const adminSessions = new Map<string, { id: string; email: string; name: string }>();

const readToken = (ctx: RouteContext): string => {
  const authHeader = ctx.headers.authorization;
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (raw && raw.toLowerCase().startsWith('bearer ')) {
    return raw.slice(7).trim();
  }
  return '';
};

export const requireAuth = (): RouteHandler => async ctx => {
  const token = readToken(ctx);
  const session = token ? adminSessions.get(token) : undefined;
  if (!session) {
    return error('Authentication required. Please sign in as Super Admin.', 401);
  }
  ctx.user = session;
};

export const requireAdminEmailAllowlist = (allowlist: string[]): RouteHandler => async ctx => {
  const allowed = allowlist.map(e => e.trim().toLowerCase());
  const email = (ctx.user?.email || '').trim().toLowerCase();
  if (!email || !allowed.includes(email)) {
    return error('Forbidden: administrator account required.', 403);
  }
};

export const notifications = {
  async send(payload: unknown): Promise<void> {
    console.info('[Collkip] Notification stub:', payload);
  },
};

export const ws = {
  async send(connectionIds: string[], payload: unknown): Promise<void> {
    console.info('[Collkip] WebSocket stub send to', connectionIds.length, 'connections', payload);
  },
};
