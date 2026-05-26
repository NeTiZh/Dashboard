/**
 * Worker de collecte des métriques CPU/RAM des serveurs de jeu.
 * S'exécute toutes les 5 minutes et enregistre dans ServerMetrics.
 */
import { PrismaClient } from '@prisma/client';
import { loadGameServersConfig } from '../utils/gameServersConfig';
import { getGameServerStats } from '../routes/metrics';
import type { SystemInfo } from '../types';
import si from 'systeminformation';

const prisma = new PrismaClient();
const COLLECT_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const TTL_SECONDS = 604800; // 7 jours

async function getSystemInfo(): Promise<SystemInfo | null> {
  try {
    const [cpu, mem, fs, load, network] = await Promise.all([
      si.cpu(),
      si.mem(),
      si.fsSize(),
      si.currentLoad(),
      si.networkStats()
    ]);
    return {
      cpu: {
        manufacturer: cpu.manufacturer,
        brand: cpu.brand,
        cores: cpu.cores,
        physicalCores: cpu.physicalCores,
        speed: cpu.speed,
        usage: load.currentLoad || 0
      },
      memory: {
        total: Math.round(mem.total / 1024 / 1024 / 1024 * 100) / 100,
        used: Math.round(mem.used / 1024 / 1024 / 1024 * 100) / 100,
        free: Math.round(mem.free / 1024 / 1024 / 1024 * 100) / 100,
        usage: Math.round((mem.used / mem.total) * 100 * 100) / 100,
        totalMB: Math.round(mem.total / 1024 / 1024)
      },
      disk: fs[0] ? {
        fs: fs[0].fs,
        type: fs[0].type,
        size: Math.round(fs[0].size / 1024 / 1024 / 1024 * 100) / 100,
        used: Math.round(fs[0].used / 1024 / 1024 / 1024 * 100) / 100,
        usedMB: Math.round(fs[0].used / 1024 / 1024),
        available: Math.round(fs[0].available / 1024 / 1024 / 1024 * 100) / 100,
        usage: Math.round((fs[0].used / fs[0].size) * 100 * 100) / 100,
        sizeMB: Math.round(fs[0].size / 1024 / 1024)
      } : null,
      network: network[0] ? {
        iface: network[0].iface,
        rx_bytes: network[0].rx_bytes,
        tx_bytes: network[0].tx_bytes,
        rx_sec: network[0].rx_sec || 0,
        tx_sec: network[0].tx_sec || 0
      } : null
    };
  } catch (err) {
    console.error('[MetricsCollector] Erreur getSystemInfo:', err);
    return null;
  }
}

async function ensureTTLIndex(): Promise<void> {
  try {
    await prisma.$runCommandRaw({
      createIndexes: 'server_metrics',
      indexes: [{
        key: { timestamp: 1 },
        name: 'timestamp_ttl',
        expireAfterSeconds: TTL_SECONDS
      }]
    });
    console.log('✅ Index TTL ServerMetrics créé (7 jours)');
  } catch (err: any) {
    if (err?.code === 85 || err?.codeName === 'IndexOptionsConflict' || err?.message?.includes('already exists')) {
      // Index existe déjà
      return;
    }
    console.warn('[MetricsCollector] Index TTL (ignoré si existe déjà):', err?.message || err);
  }
}

async function collectMetrics(): Promise<void> {
  try {
    const system = await getSystemInfo();
    const serversConfig = await loadGameServersConfig();
    const stats = await Promise.all(
      serversConfig.map((config) => getGameServerStats(config, system))
    );

    for (const s of stats) {
      const isActive = s.status === 'online' || s.status === 'launching';
      if (!isActive) continue;

      const maxRam = s.maxRam || 0;
      const ramUsagePercent = maxRam > 0 ? (s.memory / maxRam) * 100 : 0;
      await (prisma as any).serverMetrics.create({
        data: {
          serverId: s.id,
          cpuUsage: s.cpu ?? 0,
          ramUsage: ramUsagePercent,
          timestamp: new Date()
        }
      });
    }
  } catch (err: any) {
    console.error('[MetricsCollector] Erreur collecte:', err?.message || err);
  }
}

export function startMetricsCollector(): void {
  ensureTTLIndex().then(() => {
    collectMetrics();
    setInterval(collectMetrics, COLLECT_INTERVAL_MS);
    console.log('✅ MetricsCollector démarré (intervalle: 5 min)');
  }).catch((err) => {
    console.error('[MetricsCollector] Erreur démarrage:', err);
  });
}
