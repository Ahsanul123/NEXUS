import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import os from 'node:os';

let previousCpuTimes;
const history = [];

function cpuUsage() {
  const cpus = os.cpus();
  const totals = cpus.map(cpu => Object.values(cpu.times).reduce((sum, value) => sum + value, 0));
  const idle = cpus.map(cpu => cpu.times.idle);
  const currentCpuTimes = {
    total: totals.reduce((sum, value) => sum + value, 0),
    idle: idle.reduce((sum, value) => sum + value, 0),
  };

  let usage = 0;
  if (previousCpuTimes) {
    const totalDelta = currentCpuTimes.total - previousCpuTimes.total;
    const idleDelta = currentCpuTimes.idle - previousCpuTimes.idle;
    usage = totalDelta > 0 ? (1 - idleDelta / totalDelta) * 100 : 0;
  }

  previousCpuTimes = currentCpuTimes;
  return Math.max(0, Math.min(100, usage));
}

function systemSnapshot() {
  const totalKb = os.totalmem() / 1024;
  const freeKb = os.freemem() / 1024;
  const usedPercent = totalKb > 0 ? ((totalKb - freeKb) / totalKb) * 100 : 0;
  const uptimeSeconds = os.uptime();
  const uptimeDays = Math.floor(uptimeSeconds / 86400);
  const uptimeHours = Math.floor((uptimeSeconds % 86400) / 3600);
  const uptimeMinutes = Math.floor((uptimeSeconds % 3600) / 60);
  const cpus = os.cpus();
  const load = os.loadavg();
  const timestamp = new Date().toISOString();
  const cpu = cpuUsage();
  const snapshot = {
    timestamp,
    system: {
      hostname: os.hostname(),
      osName: `${os.type()} ${os.release()}`,
      kernel: os.release(),
      architecture: os.arch(),
    },
    uptime: { days: uptimeDays, hours: uptimeHours, minutes: uptimeMinutes },
    cpu: {
      model: cpus[0]?.model || 'Unknown',
      cores: cpus.length,
      usage: cpu,
      load: {
        oneMinute: load[0] || 0,
        fiveMinute: load[1] || 0,
        fifteenMinute: load[2] || 0,
      },
    },
    memory: {
      totalKb,
      freeKb,
      usedPercent,
      buffersKb: 0,
      cachedKb: 0,
    },
    swap: { usedPercent: 0 },
    processes: {
      total: 0,
      running: 0,
      sleeping: 0,
      stopped: 0,
      zombie: 0,
    },
  };

  history.push({
    timestamp,
    cpuUsage: cpu,
    memoryPercent: usedPercent,
    swapPercent: 0,
    load1: load[0] || 0,
    load5: load[1] || 0,
    load15: load[2] || 0,
  });
  if (history.length > 24) history.shift();

  return { ...snapshot, history: [...history] };
}

function systemApiPlugin() {
  return {
    name: 'system-api',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split('?')[0] !== '/api/system') {
          next();
          return;
        }

        response.setHeader('Content-Type', 'application/json');
        response.setHeader('Cache-Control', 'no-store');
        response.end(JSON.stringify(systemSnapshot()));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), systemApiPlugin()],
});
