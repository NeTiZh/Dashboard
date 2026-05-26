export interface Bot {
  id?: string; // entityId (serverId) pour les actions game-servers
  name: string;
  status: string;
  cpu: number;
  memory: number;
  uptime: number;
  restarts: number;
  pid?: number | null;
  mode?: string;
  nodeVersion?: string | null;
  outLogPath?: string;
  errorLogPath?: string;
  diskUsed?: number;
  diskTotal?: number;
  maxRam?: number;
}

export interface GameServer {
  id: string;
  name: string;
  type: string;
  category?: string;
  ip: string;
  port: number;
  status: string;
  cpu: number;
  memory: number;
  maxRam: number;
  diskUsed: number;
  diskTotal: number;
  uptime: number;
  pid: number | null;
  restarts: number;
  autoReboot: boolean;
  rebootTime: string | null;
  stoppedAt?: number | null;
  maintenanceMode?: boolean;
}

export interface SystemInfo {
  cpu: {
    manufacturer: string;
    brand: string;
    cores: number;
    physicalCores: number;
    speed: number;
    usage: number;
  };
  memory: {
    total: number;
    used: number;
    free: number;
    usage: number;
    totalMB: number;
  };
  disk: {
    fs: string;
    type: string;
    size: number;
    used: number;
    usedMB: number;
    available: number;
    usage: number;
    sizeMB: number;
  } | null;
  network: {
    iface: string;
    rx_bytes: number;
    tx_bytes: number;
    rx_sec: number;
    tx_sec: number;
  } | null;
}

export interface PalworldPlayer {
  name?: string;
  playerName?: string;
  steamId?: string;
  playerId?: string;
  userId?: string;
  level?: number;
}

export interface PalworldServerInfo {
  servername?: string;
  description?: string;
  version?: string;
  worldguid?: string;
}

export interface PalworldServerMetrics {
  serverfps: number;
  currentplayernum: number;
  serverframetime: number;
  maxplayernum: number;
  uptime: number;
  days: number;
}
