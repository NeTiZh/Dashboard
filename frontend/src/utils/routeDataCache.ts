/** Cache des données préchargées pour éviter le double chargement lors de la navigation */
const cache: Record<string, { data: unknown; timestamp: number }> = {};
const TTL_MS = 30000; // 30 secondes

export function setRouteData(path: string, data: unknown) {
  cache[path] = { data, timestamp: Date.now() };
}

export function getRouteData<T>(path: string): T | null {
  const entry = cache[path];
  if (!entry) return null;
  if (Date.now() - entry.timestamp > TTL_MS) {
    delete cache[path];
    return null;
  }
  return entry.data as T;
}
