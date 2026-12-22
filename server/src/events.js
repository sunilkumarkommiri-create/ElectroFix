// Lightweight Server-Sent Events for a single Node.js process.
// Events only instruct eligible clients to refresh their authorized REST data.
export function createEventHub() {
  const clients = new Set();
  return {
    subscribe({ userId, role, send }) {
      const client = { userId: String(userId), role, send };
      clients.add(client);
      return () => clients.delete(client);
    },
    count(userId) { return [...clients].filter(c => c.userId === String(userId)).length; },
    publish({ userIds = [], roles = [], type }) {
      const ids = new Set(userIds.filter(Boolean).map(String));
      for (const client of clients) {
        if (ids.has(client.userId) || roles.includes(client.role)) {
          try { client.send(type); } catch { clients.delete(client); }
        }
      }
    }
  };
}
