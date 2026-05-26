import pm2 from 'pm2';
import { promisify } from 'util';

const pm2Connect = promisify(pm2.connect.bind(pm2));
const pm2List = promisify(pm2.list.bind(pm2));
const pm2Describe = promisify(pm2.describe.bind(pm2));
const pm2Start = promisify(pm2.start.bind(pm2));
const pm2Stop = promisify(pm2.stop.bind(pm2));
const pm2Restart = promisify(pm2.restart.bind(pm2));
const pm2Flush = promisify(pm2.flush.bind(pm2));

export class PM2Service {
  private static connected = false;

  static async connect(): Promise<void> {
    if (this.connected) return;
    
    return new Promise((resolve, reject) => {
      pm2.connect((err) => {
        if (err) {
          console.error('Erreur de connexion à PM2:', err);
          reject(err);
        } else {
          console.log('PM2 connecté avec succès');
          this.connected = true;
          resolve();
        }
      });
    });
  }

  static isConnected(): boolean {
    return this.connected;
  }

  static async list() {
    if (!this.connected) {
      throw new Error('PM2 non connecté');
    }
    return pm2List();
  }

  static async describe(name: string) {
    if (!this.connected) {
      throw new Error('PM2 non connecté');
    }
    return pm2Describe(name);
  }

  static async start(name: string) {
    if (!this.connected) {
      throw new Error('PM2 non connecté');
    }
    return pm2Start(name);
  }

  static async stop(name: string) {
    if (!this.connected) {
      throw new Error('PM2 non connecté');
    }
    return pm2Stop(name);
  }

  static async restart(name: string) {
    if (!this.connected) {
      throw new Error('PM2 non connecté');
    }
    return pm2Restart(name);
  }

  static async flush(name: string) {
    if (!this.connected) {
      throw new Error('PM2 non connecté');
    }
    return pm2Flush(name);
  }

  static disconnect() {
    if (this.connected) {
      pm2.disconnect();
      this.connected = false;
    }
  }
}

