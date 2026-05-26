/**
 * Vérifie si un port TCP répond (Health Check)
 */
import net from 'net';

const DEFAULT_TIMEOUT_MS = 3000;

export interface TcpCheckResult {
  success: boolean;
  reason?: string;
  triedHost?: string;
}

/**
 * Vérifie un port TCP sur un hôte donné, avec raison détaillée en cas d'échec
 */
export function checkTcpPortDetailed(
  host: string,
  port: number,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<TcpCheckResult> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let resolved = false;

    const cleanup = () => {
      if (!resolved) {
        resolved = true;
        try {
          socket.destroy();
        } catch {
          // Ignorer
        }
      }
    };

    const timer = setTimeout(() => {
      cleanup();
      resolve({
        success: false,
        reason: 'Timeout',
        triedHost: host
      });
    }, timeoutMs);

    socket.once('connect', () => {
      cleanup();
      clearTimeout(timer);
      resolve({ success: true, triedHost: host });
    });

    socket.once('error', (err: NodeJS.ErrnoException) => {
      cleanup();
      clearTimeout(timer);
      const reason = err.code || err.message || 'Connection failed';
      resolve({
        success: false,
        reason,
        triedHost: host
      });
    });

    socket.connect(port, host);
  });
}

/**
 * Vérifie un port TCP : essaie d'abord 127.0.0.1, puis l'IP publique si le premier échoue
 */
export async function checkTcpPortWithFallback(
  publicHost: string,
  port: number,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<TcpCheckResult> {
  const localResult = await checkTcpPortDetailed('127.0.0.1', port, timeoutMs);
  if (localResult.success) {
    return localResult;
  }

  if (publicHost === '127.0.0.1' || publicHost === 'localhost') {
    return localResult;
  }

  const publicResult = await checkTcpPortDetailed(publicHost, port, timeoutMs);
  return publicResult;
}

const HEALTH_CHECK_TIMEOUT_MS = 2000;
const HEALTH_CHECK_RETRIES = 2;

/**
 * Health Check TCP avec 2 tentatives et timeout 2s par tentative
 * Utilisé pour le monitoring universel (127.0.0.1 puis IP publique)
 */
export async function checkTcpPortWithRetries(
  publicHost: string,
  port: number
): Promise<TcpCheckResult> {
  for (let attempt = 1; attempt <= HEALTH_CHECK_RETRIES; attempt++) {
    const result = await checkTcpPortWithFallback(publicHost, port, HEALTH_CHECK_TIMEOUT_MS);
    if (result.success) {
      return result;
    }
  }
  return checkTcpPortWithFallback(publicHost, port, HEALTH_CHECK_TIMEOUT_MS);
}

/**
 * Version simple (rétrocompatibilité) : retourne uniquement un booléen
 */
export function checkTcpPort(host: string, port: number, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<boolean> {
  return checkTcpPortDetailed(host, port, timeoutMs).then((r) => r.success);
}
