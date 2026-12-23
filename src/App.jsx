import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertTriangle, BarChart3, Bell, ChevronRight, CircleGauge, Cpu,
  Database, HardDrive, History, Info, LayoutDashboard, MemoryStick, Menu,
  Moon, Pause, Play, RefreshCw, Settings, ShieldCheck, Sun, Terminal, X, Zap
} from 'lucide-react';

const NAV = [
  ['Overview', LayoutDashboard], ['CPU Analytics', Cpu], ['Memory Analytics', MemoryStick],
  ['Process Monitor', Activity], ['System Information', Terminal],
  ['Alerts & Events', Bell], ['Performance History', History], ['Settings', Settings]
];

const SYSTEM = {
  hostname: '--', os: '--', kernel: '--', arch: '--', uptime: '--',
  cpu: '--', cores: 0, totalRam: 0, buffers: 0, cached: 0
};

const clamp = (n, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const fmt = (n) => `${Math.round(n)}%`;

function formatUptime(parts) {
  if (!parts) return '--';
  if (parts.days > 0) return `${parts.days}d ${parts.hours}h`;
  return `${parts.hours}h ${parts.minutes}m`;
}

function applyLiveSystem(snapshot) {
  Object.assign(SYSTEM, {
    hostname: snapshot.system.hostname,
    os: snapshot.system.osName,
    kernel: snapshot.system.kernel,
    arch: snapshot.system.architecture,
    uptime: formatUptime(snapshot.uptime),
    cpu: snapshot.cpu.model,
    cores: snapshot.cpu.cores,
    totalRam: snapshot.memory.totalKb / 1024,
    buffers: snapshot.memory.buffersKb / 1024,
    cached: snapshot.memory.cachedKb / 1024,
  });
}

function mapLiveSnapshot(snapshot) {
  applyLiveSystem(snapshot);
  const apiHistory = Array.isArray(snapshot.history) ? snapshot.history : [];
  const history = apiHistory.slice(-24).map(entry => ({
    cpu: entry.cpuUsage,
    ram: entry.memoryPercent,
    swap: entry.swapPercent,
    load: [entry.load1, entry.load5, entry.load15],
    processes: entry.processes || snapshot.processes,
    updated: new Date(entry.timestamp),
  })).filter(entry =>
    Number.isFinite(entry.cpu) &&
    Number.isFinite(entry.ram) &&
    Number.isFinite(entry.swap),
  );

  const latestCpu = history.at(-1)?.cpu;
  const cpu = Number.isFinite(snapshot.cpu.usage) ? snapshot.cpu.usage : latestCpu;
  const current = {
    cpu: Number.isFinite(cpu) ? cpu : 0,
    ram: snapshot.memory.usedPercent,
    swap: snapshot.swap.usedPercent,
    load: [
      snapshot.cpu.load.oneMinute,
      snapshot.cpu.load.fiveMinute,
      snapshot.cpu.load.fifteenMinute,
    ],
    processes: {
      total: snapshot.processes.total,
      running: snapshot.processes.running,
      sleeping: snapshot.processes.sleeping,
      stopped: snapshot.processes.stopped,
      zombie: snapshot.processes.zombie,
    },
    updated: new Date(snapshot.timestamp),
  };

  const currentEntry = {
    cpu: current.cpu,
    ram: current.ram,
    swap: current.swap,
    load: current.load,
    processes: current.processes,
    updated: current.updated,
  };
  const mergedHistory = history.length ? [...history.slice(0, -1), currentEntry] : [currentEntry];
  return { current, history: mergedHistory };
}

function Sparkline({ values, color = 'cyan', height = 78 }) {
  const gradientId = useId().replace(/:/g, '');
  const max = Math.max(...values, 100), min = Math.min(...values, 0);
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${height - ((v - min) / (max - min || 1)) * (height - 14) - 7}`).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none">
      <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop stopColor={`var(--${color})`} stopOpacity=".24"/><stop offset="1" stopColor={`var(--${color})`} stopOpacity="0"/></linearGradient></defs>
      <polygon points={`0,${height} ${points} 100,${height}`} fill={`url(#${gradientId})`} />
      <polyline points={points} fill="none" stroke={`var(--${color})`} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Gauge({ value, label, color = 'cyan', size = 116 }) {
  const r = 42, c = 2 * Math.PI * r, dash = c * (value / 100);
  return (
    <div className="gauge" style={{ '--size': `${size}px` }}>
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} className="gauge-track" />
        <circle cx="50" cy="50" r={r} className={`gauge-value ${color}`} strokeDasharray={`${dash} ${c}`} />
      </svg>
      <div><strong>{fmt(value)}</strong><span>{label}</span></div>
    </div>
  );
}

function Card({ title, icon: Icon, action, children, className = '' }) {
  return <section className={`card ${className}`}><div className="card-head"><div>{Icon && <Icon size={16}/>}<h3>{title}</h3></div>{action}</div>{children}</section>;
}

function Metric({ label, value, sub, icon: Icon, tone = 'cyan' }) {
  return <div className="metric"><div className={`metric-icon ${tone}`}>{Icon && <Icon size={18}/>}</div><div><span>{label}</span><strong>{value}</strong>{sub && <small>{sub}</small>}</div></div>;
}

function OverviewMetric({ label, value, sub, icon: Icon, tone = 'cyan', values }) {
  return (
    <article className={`overview-metric ${tone}`}>
      <div className="overview-metric-head">
        <span>{label}</span>
        <div className={`metric-icon ${tone}`}>{Icon && <Icon size={17}/>}</div>
      </div>
      <strong>{value}</strong>
      <span className="overview-metric-sub">{sub}</span>
      {values && values.length > 1 && <Sparkline values={values} color={tone} height={42}/>}
    </article>
  );
}

function SegmentGauge({ value, label = 'CPU' }) {
  return (
    <div className="segment-gauge" style={{ '--gauge-angle': `${value * 3.6}deg` }}>
      <div className="segment-gauge-inner">
        <strong>{fmt(value)}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

function smoothPath(points) {
  if (!points.length) return '';
  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const previous = points[index - 1];
    const middle = (previous.x + point.x) / 2;
    return `${path} C ${middle} ${previous.y}, ${middle} ${point.y}, ${point.x} ${point.y}`;
  }, '');
}

function PulseChart({ cpuValues, ramValues }) {
  const gradientId = useId().replace(/:/g, '');
  const width = 1000;
  const height = 250;
  const padding = 24;
  const chartHeight = height - padding * 2;
  const makePoints = values => values.map((value, index) => ({
    x: padding + (index * (width - padding * 2)) / Math.max(1, values.length - 1),
    y: padding + chartHeight - (clamp(value) / 100) * chartHeight
  }));
  const cpuPoints = makePoints(cpuValues);
  const ramPoints = makePoints(ramValues);
  const cpuPath = smoothPath(cpuPoints);
  const ramPath = smoothPath(ramPoints);
  const cpuArea = cpuPoints.length
    ? `${cpuPath} L ${cpuPoints.at(-1).x} ${height - padding} L ${cpuPoints[0].x} ${height - padding} Z`
    : '';
  const ramArea = ramPoints.length
    ? `${ramPath} L ${ramPoints.at(-1).x} ${height - padding} L ${ramPoints[0].x} ${height - padding} Z`
    : '';

  return (
    <div className="pulse-chart">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="CPU and RAM utilization history">
        <defs>
          <linearGradient id={`${gradientId}-cpu`} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="var(--cyan)" stopOpacity=".28"/>
            <stop offset="1" stopColor="var(--cyan)" stopOpacity="0"/>
          </linearGradient>
          <linearGradient id={`${gradientId}-ram`} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="var(--violet)" stopOpacity=".18"/>
            <stop offset="1" stopColor="var(--violet)" stopOpacity="0"/>
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map(index => {
          const y = padding + (chartHeight * index) / 4;
          return <line key={index} x1={padding} y1={y} x2={width - padding} y2={y} className="chart-grid-line"/>;
        })}
        <path d={cpuArea} fill={`url(#${gradientId}-cpu)`}/>
        <path d={ramArea} fill={`url(#${gradientId}-ram)`}/>
        <path d={cpuPath} className="pulse-line cpu"/>
        <path d={ramPath} className="pulse-line ram"/>
        {cpuPoints.map((point, index) => index % 5 === 0 && <circle key={index} cx={point.x} cy={point.y} r="3" className="pulse-point cpu"><title>{`CPU ${cpuValues[index].toFixed(1)}%`}</title></circle>)}
        {ramPoints.map((point, index) => index % 5 === 0 && <circle key={index} cx={point.x} cy={point.y} r="3" className="pulse-point ram"><title>{`RAM ${ramValues[index].toFixed(1)}%`}</title></circle>)}
      </svg>
      <div className="chart-axis"><span>24 samples ago</span><span>18</span><span>12</span><span>6</span><span>Now</span></div>
    </div>
  );
}

function HealthPanel({ health, status, current, cpuAlert, ramAlert }) {
  const processHealthy = current.processes.zombie === 0;
  const swapHealthy = current.swap < 85;
  return (
    <Card title="System health" icon={ShieldCheck} className="health-panel" action={<span className={`status ${status.toLowerCase()}`}>{status}</span>}>
      <div className="health-panel-body">
        <Gauge value={health} label="Health score" color="violet" size={140}/>
        <div className="health-scores">
          <div><span>CPU health</span><strong className={cpuAlert ? 'warning-text' : 'healthy-text'}>{cpuAlert ? 'Attention' : 'Healthy'}</strong></div>
          <div><span>RAM health</span><strong className={ramAlert ? 'warning-text' : 'healthy-text'}>{ramAlert ? 'Attention' : 'Healthy'}</strong></div>
          <div><span>Swap health</span><strong className={swapHealthy ? 'healthy-text' : 'warning-text'}>{swapHealthy ? 'Healthy' : 'Attention'}</strong></div>
          <div><span>Process health</span><strong className={processHealthy ? 'healthy-text' : 'warning-text'}>{processHealthy ? 'Healthy' : 'Attention'}</strong></div>
        </div>
      </div>
    </Card>
  );
}

function MemoryPanel({ current }) {
  const used = Math.round(SYSTEM.totalRam * current.ram / 100);
  const available = SYSTEM.totalRam - used;
  const rows = [
    ['Used RAM', used, current.ram, 'cyan'],
    ['Available', available, 100 - current.ram, 'violet'],
    ['Buffers', SYSTEM.buffers, 16, 'blue'],
    ['Cached', SYSTEM.cached, 42, 'green']
  ];
  return (
    <Card title="Memory composition" icon={MemoryStick} className="memory-panel" action={<span className="good-text">{fmt(current.ram)} used</span>}>
      <div className="memory-composition">
        {rows.map(([label, value, percent, tone]) => (
          <div className="memory-row" key={label}>
            <div><span>{label}</span><strong>{value} MB</strong></div>
            <div className="memory-track"><i className={tone} style={{ width: `${clamp(percent)}%` }}/></div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function ProcessPanel({ processes }) {
  const total = processes.total || 1;
  const running = (processes.running / total) * 100;
  const sleeping = (processes.sleeping / total) * 100;
  const stopped = (processes.stopped / total) * 100;
  const zombie = (processes.zombie / total) * 100;
  const segments = [
    ['Running', processes.running, 'cyan'],
    ['Sleeping', processes.sleeping, 'violet'],
    ['Stopped', processes.stopped, 'blue'],
    ['Zombie', processes.zombie, 'red']
  ];
  return (
    <Card title="Process intelligence" icon={Activity} className="process-panel" action={<span className="muted">{processes.total} total</span>}>
      <div className="process-panel-body">
        <div className="process-donut" style={{ '--running': `${running}%`, '--sleeping': `${sleeping}%`, '--stopped': `${stopped}%`, '--zombie': `${zombie}%` }}>
          <div><strong>{processes.total}</strong><span>Processes</span></div>
        </div>
        <div className="process-legend">
          {segments.map(([label, value, tone]) => (
            <div key={label}><i className={tone}/><span>{label}</span><strong>{value}</strong></div>
          ))}
        </div>
      </div>
    </Card>
  );
}

function SystemStrip() {
  const details = [
    ['Distribution', SYSTEM.os, Database],
    ['Kernel', SYSTEM.kernel, Terminal],
    ['Architecture', SYSTEM.arch, Cpu],
    ['Uptime', SYSTEM.uptime, Activity]
  ];
  return (
    <section className="system-strip">
      {details.map(([label, value, Icon]) => (
        <div key={label}><Icon size={16}/><span>{label}</span><strong>{value}</strong></div>
      ))}
    </section>
  );
}

function App() {
  const [page, setPage] = useState('Overview');
  const [mobileNav, setMobileNav] = useState(false);
  const [theme, setTheme] = useState('dark');
  const [monitoring, setMonitoring] = useState(true);
  const [refreshInterval, setRefreshInterval] = useState(2);
  const [threshold, setThreshold] = useState(80);
  const [history, setHistory] = useState([]);
  const [events, setEvents] = useState([
    { type: 'info', title: 'Waiting for live telemetry', detail: 'Connecting to the Linux monitor API', time: 'Now' },
  ]);
  const [apiError, setApiError] = useState(null);
  const connectedRef = useRef(false);
  const activeAlertsRef = useRef(new Set());
  const current = history.at(-1);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const fetchLive = useCallback(async () => {
    try {
      const response = await fetch('/api/system', { cache: 'no-store' });
      if (!response.ok) throw new Error(`Monitor API returned ${response.status}`);
      const snapshot = await response.json();
      const mapped = mapLiveSnapshot(snapshot);
      setHistory(mapped.history);
      setApiError(null);

      if (!connectedRef.current) {
        connectedRef.current = true;
        setEvents(previous => [
          { type: 'success', title: 'Live monitoring connected', detail: `Reading ${snapshot.system.hostname}`, time: 'Now' },
          ...previous,
        ].slice(0, 8));
      }

      const activeAlerts = new Set();
      const alerts = [];
      if (mapped.current.cpu >= threshold) {
        activeAlerts.add('cpu');
        alerts.push({ key: 'cpu', title: 'CPU threshold crossed', detail: `CPU reached ${fmt(mapped.current.cpu)} (threshold ${threshold}%)` });
      }
      if (mapped.current.ram >= threshold) {
        activeAlerts.add('ram');
        alerts.push({ key: 'ram', title: 'RAM threshold crossed', detail: `RAM reached ${fmt(mapped.current.ram)} (threshold ${threshold}%)` });
      }
      const newAlerts = alerts.filter(alert => !activeAlertsRef.current.has(alert.key));
      if (newAlerts.length) {
        setEvents(previous => [
          ...newAlerts.map(alert => ({ type: 'warning', title: alert.title, detail: alert.detail, time: 'Just now' })),
          ...previous,
        ].slice(0, 8));
      }
      activeAlertsRef.current = activeAlerts;
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Unable to reach the Linux monitor API');
    }
  }, [threshold]);

  useEffect(() => {
    fetchLive();
    if (!monitoring) return undefined;
    const id = window.setInterval(fetchLive, refreshInterval * 1000);
    return () => clearInterval(id);
  }, [fetchLive, monitoring, refreshInterval]);

  const health = useMemo(() => current ? Math.round(100 - current.cpu * .28 - current.ram * .22 - current.swap * .12) : 0, [current]);
  const status = health >= 72 ? 'Healthy' : health >= 48 ? 'Warning' : 'Critical';
  const cpuAlert = current ? current.cpu >= threshold : false;
  const ramAlert = current ? current.ram >= threshold : false;

  const navigate = (name) => { setPage(name); setMobileNav(false); };
  const control = monitoring ? (
    <button className="btn secondary" onClick={() => setMonitoring(false)}><Pause size={15}/> Pause</button>
  ) : (
    <button className="btn primary" onClick={() => setMonitoring(true)}><Play size={15}/> Resume</button>
  );

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
        <button className="sidebar-close" aria-label="Close navigation" onClick={() => setMobileNav(false)}><X size={18}/></button>
        <div className="brand"><div className="brand-mark"><Zap size={19}/></div><div><strong>NEXUS</strong><span>OS MONITOR</span></div></div>
        <nav>{NAV.map(([name, Icon]) => <button key={name} className={page === name ? 'active' : ''} onClick={() => navigate(name)}><Icon size={18}/><span>{name}</span>{page === name && <i/>}</button>)}</nav>
        <div className="side-bottom"><div className="mode-chip"><span/><div><b>LIVE SYSTEM</b><small>Linux telemetry</small></div></div><button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Sun size={17}/><span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span></button></div>
      </aside>
      {mobileNav && <div className="scrim" onClick={() => setMobileNav(false)} />}
      <main>
        <header className="topbar">
          <div className="top-left"><button className="icon-btn menu-btn" onClick={() => setMobileNav(true)}><Menu size={20}/></button><div><div className="breadcrumb"><span>Nexus OS</span><ChevronRight size={12}/><b>{page}</b></div><h1>{page}</h1></div></div>
          <div className="top-actions">
            <div className="live-pill"><i className={monitoring ? 'pulse' : ''}/>{monitoring ? 'LIVE MONITORING' : 'PAUSED'}</div>
            <div className="header-controls">{control}<button className="btn secondary" onClick={fetchLive}><RefreshCw size={15}/> Refresh</button></div>
            <div className="clock"><strong>{(current?.updated ?? new Date()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong><span>{(current?.updated ?? new Date()).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span></div>
            <button className="icon-btn" onClick={() => navigate('Alerts & Events')}><Bell size={19}/><b>{events.length}</b></button>
            <button className="avatar" onClick={() => navigate('Settings')}>AH</button>
          </div>
        </header>

        <div className="content">
          <div className="page-context">
            <div><span className="demo-label"><Info size={13}/> LIVE LINUX TELEMETRY</span><p>Reading current CPU, memory, swap, process and system values from the Linux monitor API.</p></div>
            <div className="mobile-controls">{control}<button className="btn secondary" onClick={fetchLive}><RefreshCw size={15}/> Refresh</button></div>
          </div>

          {apiError && <div className="api-error"><b>Live data unavailable</b><span>{apiError}</span></div>}
          {!current && !apiError && <div className="connection-state">Connecting to the Linux monitor API…</div>}
          {current && page === 'Overview' && <Overview current={current} history={history} health={health} status={status} cpuAlert={cpuAlert} ramAlert={ramAlert} events={events} navigate={navigate}/>}
          {current && page === 'CPU Analytics' && <CPUPage current={current} history={history} threshold={threshold}/>}
          {current && page === 'Memory Analytics' && <MemoryPage current={current} history={history} threshold={threshold}/>}
          {current && page === 'Process Monitor' && <ProcessPage current={current}/>}
          {current && page === 'System Information' && <SystemPage/>}
          {current && page === 'Alerts & Events' && <AlertsPage events={events} cpuAlert={cpuAlert} ramAlert={ramAlert} threshold={threshold}/>}
          {current && page === 'Performance History' && <PerformanceHistoryPage history={history}/>}
          {current && page === 'Settings' && <SettingsPage interval={refreshInterval} setInterval={setRefreshInterval} threshold={threshold} setThreshold={setThreshold} theme={theme} setTheme={setTheme}/>}
        </div>
      </main>
    </div>
  );
}

function Overview({ current, history, health, status, cpuAlert, ramAlert, events, navigate }) {
  const cpuVals = history.map(x => x.cpu), ramVals = history.map(x => x.ram);
  const swapVals = history.map(x => x.swap);
  const processVals = history.map(x => x.processes.total);
  return <>
    <section className="overview-metrics">
      <OverviewMetric label="CPU usage" value={fmt(current.cpu)} sub={`${SYSTEM.cores} cores · ${SYSTEM.cpu}`} icon={Cpu} values={cpuVals}/>
      <OverviewMetric label="Memory" value={fmt(current.ram)} sub={`${Math.round(SYSTEM.totalRam * current.ram / 100)} MB used`} icon={MemoryStick} tone="violet" values={ramVals}/>
      <OverviewMetric label="Swap" value={fmt(current.swap)} sub="Current swap utilisation" icon={HardDrive} tone="blue" values={swapVals}/>
      <OverviewMetric label="Processes" value={current.processes.total} sub={`${current.processes.running} running · ${current.processes.sleeping} sleeping`} icon={Activity} tone="green" values={processVals}/>
    </section>

    <section className="pulse-grid">
      <Card title="System pulse" icon={Activity} className="pulse-card" action={<div className="chart-legend"><span><i className="cyan"/> CPU</span><span><i className="violet"/> RAM</span></div>}>
        <div className="pulse-summary">
          <div><strong>{fmt(current.cpu)}</strong><span>CPU utilization</span></div>
          <div><strong>{fmt(current.ram)}</strong><span>RAM utilization</span></div>
        </div>
        <PulseChart cpuValues={cpuVals} ramValues={ramVals}/>
      </Card>
      <Card title="CPU activity" icon={Cpu} className="cpu-gauge-card" action={<span className={cpuAlert ? 'alert-text' : 'good-text'}>{cpuAlert ? 'Threshold warning' : 'Within threshold'}</span>}>
        <div className="cpu-gauge-layout">
          <SegmentGauge value={current.cpu}/>
          <div className="cpu-gauge-meta">
            <span>Logical cores</span><strong>{SYSTEM.cores}</strong>
            <span>Load average</span><strong>{current.load[0].toFixed(2)}</strong>
            <span>CPU model</span><strong>{SYSTEM.cpu.replace(' Processor @ 2.80 GHz', '')}</strong>
          </div>
        </div>
      </Card>
    </section>

    <section className="overview-detail-grid">
      <HealthPanel health={health} status={status} current={current} cpuAlert={cpuAlert} ramAlert={ramAlert}/>
      <MemoryPanel current={current}/>
      <ProcessPanel processes={current.processes}/>
      <Card title="System events" icon={Bell} className="events-panel" action={<button className="text-btn" onClick={() => navigate('Alerts & Events')}>View all</button>}>
        <div className="timeline">{events.slice(0,3).map((e,i)=><div key={i}><i className={e.type}/><p><b>{e.title}</b><span>{e.detail}</span></p><time>{e.time}</time></div>)}</div>
      </Card>
    </section>

    <SystemStrip/>

    <section className="metrics-grid overview-system-metrics">
      <Metric label="Hostname" value={SYSTEM.hostname} sub="nexus-node-01" icon={Terminal}/>
      <Metric label="Distribution" value="Ubuntu 24.04" sub="LTS" icon={Database} tone="violet"/>
      <Metric label="Kernel" value="6.18.44" sub="x86_64" icon={HardDrive} tone="blue"/>
      <Metric label="Uptime" value={SYSTEM.uptime} sub="Since boot" icon={Activity}/>
    </section>
  </>
}

function CPUPage({ current, history, threshold }) {
  const vals = history.map(x=>x.cpu);
  const average = vals.reduce((sum, value) => sum + value, 0) / vals.length;
  const minimum = Math.min(...vals);
  const maximum = Math.max(...vals);
  return <>
    <section className="detail-hero"><div><span className="eyebrow">PROCESSOR TELEMETRY</span><h2>{fmt(current.cpu)} CPU utilisation</h2><p>Calculated from successive `/proc/stat` snapshots using jiffy deltas.</p></div><Gauge value={current.cpu} label="CPU" color="cyan" size={150}/></section>
    <section className="analytics-grid">
      <Card title="Historical CPU usage" icon={Activity} className="wide-card"><div className="big-chart"><Sparkline values={vals} color="cyan" height={180}/></div></Card>
      <Card title="Load averages" icon={Activity}><div className="load-list">{current.load.map((v,i)=><div key={i}><span>{i===0?'1 minute':i===1?'5 minutes':'15 minutes'}</span><strong>{v.toFixed(2)}</strong><div><i style={{width:`${clamp(v*60)}%`}}/></div></div>)}</div></Card>
    </section>
    <section className="metrics-grid"><Metric label="CPU model" value={SYSTEM.cpu} sub="Live processor model" icon={Cpu}/><Metric label="Logical cores" value={SYSTEM.cores} sub="Aggregate CPU shown" icon={CircleGauge} tone="violet"/><Metric label="Average usage" value={fmt(average)} sub={`${minimum.toFixed(1)}–${maximum.toFixed(1)}% range`} icon={BarChart3} tone="blue"/><Metric label="Alert threshold" value={`${threshold}%`} sub="Configurable" icon={AlertTriangle}/></section>
  </>
}

function MemoryPage({ current, history, threshold }) {
  const used = Math.round(SYSTEM.totalRam * current.ram / 100), available = SYSTEM.totalRam - used;
  return <>
    <section className="detail-hero"><div><span className="eyebrow">MEMORY TELEMETRY</span><h2>{used} MB RAM in use</h2><p>Used RAM = MemTotal − MemAvailable, following the report methodology.</p></div><Gauge value={current.ram} label="RAM" color="violet" size={150}/></section>
    <section className="analytics-grid">
      <Card title="RAM & swap history" icon={MemoryStick} className="wide-card"><div className="big-chart dual"><Sparkline values={history.map(x=>x.ram)} color="violet" height={180}/><Sparkline values={history.map(x=>x.swap)} color="blue" height={180}/></div></Card>
      <Card title="Memory composition" icon={Database}><div className="composition"><div><span>Used</span><strong>{used} MB</strong><i style={{width:`${current.ram}%`}}/></div><div><span>Available</span><strong>{available} MB</strong><i style={{width:`${100-current.ram}%`}}/></div><div><span>Buffers</span><strong>{SYSTEM.buffers} MB</strong><i style={{width:'16%'}}/></div><div><span>Cached</span><strong>{SYSTEM.cached} MB</strong><i style={{width:'42%'}}/></div></div></Card>
    </section>
    <section className="metrics-grid"><Metric label="Total RAM" value={`${(SYSTEM.totalRam / 1024).toFixed(1)} GB`} sub="MemTotal" icon={MemoryStick}/><Metric label="Available" value={`${available} MB`} sub="MemAvailable" icon={Activity} tone="violet"/><Metric label="Swap used" value={`${Math.round(1024*current.swap/100)} MB`} sub="SwapTotal − SwapFree" icon={HardDrive} tone="blue"/><Metric label="Alert threshold" value={`${threshold}%`} sub="RAM & swap" icon={AlertTriangle}/></section>
  </>
}

function ProcessPage({ current }) {
  const p = current.processes;
  const states = [['Running',p.running,'cyan'],['Sleeping',p.sleeping,'violet'],['Stopped',p.stopped,'blue'],['Zombie',p.zombie,'red']];
  return <>
    <section className="detail-hero"><div><span className="eyebrow">PROCESS STATES</span><h2>{p.total} processes observed</h2><p>Counts are derived by scanning numeric `/proc/[pid]/stat` directories.</p></div><div className="donut" style={{ '--pct': `${p.running/p.total*100}%` }}><div><strong>{p.total}</strong><span>Total</span></div></div></section>
    <section className="process-grid">{states.map(([name,val,color])=> <div className={`process-card ${color}`} key={name}><span>{name}</span><strong>{val}</strong><small>{((val/p.total)*100).toFixed(1)}% of processes</small><i/></div>)}</section>
    <Card title="Process summary" icon={Activity}><div className="table"><div className="tr head"><span>State</span><span>Count</span><span>Share</span><span>Source</span></div>{states.map(([n,v,c])=> <div className="tr" key={n}><span><i className={c}/>{n}</span><strong>{v}</strong><span>{((v/p.total)*100).toFixed(1)}%</span><span>/proc/[pid]/stat</span></div>)}</div><p className="note"><Info size={14}/> This prototype shows aggregate process-state counts only. A top-N process list requires a backend extension to collect per-process CPU and memory usage.</p></Card>
  </>
}

function SystemPage() {
  const rows = [['Hostname',SYSTEM.hostname],['Operating system',SYSTEM.os],['Kernel',SYSTEM.kernel],['Architecture',SYSTEM.arch],['Processor',SYSTEM.cpu],['Logical cores',SYSTEM.cores],['Uptime',SYSTEM.uptime]];
  return <><section className="detail-hero"><div><span className="eyebrow">SYSTEM PROFILE</span><h2>{SYSTEM.hostname}</h2><p>Static host information collected once at monitor startup.</p></div><div className="system-orb"><Terminal size={42}/></div></section><Card title="Detailed system information" icon={Info}><div className="info-list">{rows.map(([k,v])=><div key={k}><span>{k}</span><strong>{v}</strong></div>)}</div></Card><Card title="Data source architecture" icon={Database}><div className="source-flow"><span><b>/etc/os-release</b><small>Distribution</small></span><i>→</i><span><b>uname()</b><small>Host & kernel</small></span><i>→</i><span><b>/proc/cpuinfo</b><small>Processor model</small></span><i>→</i><span><b>/proc/uptime</b><small>Boot duration</small></span></div></Card></>
}

function AlertsPage({ events, cpuAlert, ramAlert, threshold }) {
  return <><section className="alert-summary"><div><AlertTriangle/><span><b>{cpuAlert || ramAlert ? 1 : 0}</b> Active warning</span></div><div><ShieldCheck/><span><b>{threshold}%</b> Alert threshold</span></div><div><Activity/><span><b>{events.length}</b> Recorded events</span></div></section><Card title="Chronological event history" icon={Activity}><div className="event-list">{events.map((e,i)=><div key={i}><i className={e.type}/><div><b>{e.title}</b><p>{e.detail}</p></div><time>{e.time}</time></div>)}</div></Card></>
}

function PerformanceHistoryPage({ history }) {
  const [range, setRange] = useState(24);
  const visible = history.slice(-range);
  const cpu = visible.map(item => item.cpu);
  const ram = visible.map(item => item.ram);
  const swap = visible.map(item => item.swap);
  const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;

  return <>
    <section className="history-toolbar"><div><span className="eyebrow">HISTORICAL TELEMETRY</span><h2>Performance history</h2><p>Review the latest locally retained monitoring samples.</p></div><label>Time range<select value={range} onChange={e => setRange(+e.target.value)}><option value="6">Last 6 samples</option><option value="12">Last 12 samples</option><option value="24">Last 24 samples</option></select></label></section>
    <section className="analytics-grid history-grid">
      <Card title="CPU history" icon={Cpu} action={<span className="good-text">Average {fmt(average(cpu))}</span>}><div className="big-chart"><Sparkline values={cpu} color="cyan" height={180}/></div></Card>
      <Card title="RAM history" icon={MemoryStick} action={<span className="good-text">Average {fmt(average(ram))}</span>}><div className="big-chart"><Sparkline values={ram} color="violet" height={180}/></div></Card>
      <Card title="Swap history" icon={HardDrive} action={<span className="good-text">Average {fmt(average(swap))}</span>}><div className="big-chart"><Sparkline values={swap} color="blue" height={180}/></div></Card>
      <Card title="Activity timeline" icon={Activity}><div className="history-summary"><div><span>Samples retained</span><strong>{visible.length}</strong></div><div><span>CPU peak</span><strong>{fmt(Math.max(...cpu))}</strong></div><div><span>RAM peak</span><strong>{fmt(Math.max(...ram))}</strong></div><div><span>Swap peak</span><strong>{fmt(Math.max(...swap))}</strong></div></div></Card>
    </section>
  </>
}

function SettingsPage({ interval, setInterval, threshold, setThreshold, theme, setTheme }) {
  return <><section className="settings-grid">
    <Card title="Monitoring preferences" icon={Activity}><label>Refresh interval<select value={interval} onChange={e=>setInterval(+e.target.value)}><option value="1">1 second</option><option value="2">2 seconds</option><option value="5">5 seconds</option><option value="10">10 seconds</option></select></label><label>Alert threshold <span>{threshold}%</span><input type="range" min="40" max="95" value={threshold} onChange={e=>setThreshold(+e.target.value)}/></label><p className="note">CPU and RAM warnings are generated when utilisation crosses this value.</p></Card>
    <Card title="Appearance" icon={Sun}><div className="theme-options"><button className={theme==='dark'?'selected':''} onClick={()=>setTheme('dark')}><Moon/>Dark <span>Selected</span></button><button className={theme==='light'?'selected':''} onClick={()=>setTheme('light')}><Sun/>Light <span>Selected</span></button></div></Card>
    <Card title="Health score methodology" icon={ShieldCheck}><p>The health score starts at 100 and subtracts weighted resource pressure:</p><div className="formula"><b>100 − CPU×0.28 − RAM×0.22 − Swap×0.12</b></div><div className="score-key"><span><i className="ok"/>72–100 Healthy</span><span><i className="warn"/>48–71 Warning</span><span><i className="bad"/>0–47 Critical</span></div></Card>
  </section></>
}

export default App;
