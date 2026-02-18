const path = require('path');
const { EventStore } = require('../store/event-store');
const { VectorIndex } = require('../search/vector-index');
const { TaskStore } = require('../store/task-store');
const { Compressor } = require('./compressor');

function scheduleToMs(schedule = '*/30 * * * *') {
  const s = String(schedule || '').trim();
  const matchSec = s.match(/^\*\/(\d+)\s+\*\s+\*\s+\*\s+\*\s+\*$/); // */N * * * * *
  if (matchSec) return Number(matchSec[1]) * 1000;

  const matchMin = s.match(/^\*\/(\d+)\s+\*\s+\*\s+\*\s+\*$/); // */N * * * *
  if (matchMin) return Number(matchMin[1]) * 60 * 1000;

  return 30 * 60 * 1000;
}

class MaintenanceDaemon {
  constructor({ compressor, logger = console } = {}) {
    this.compressor = compressor;
    this.logger = logger;
    this.timer = null;
    this.running = false;
    this.state = {
      started_at: null,
      last_run_at: null,
      runs: 0,
      stopping: false
    };
  }

  async runOnce() {
    const result = await this.compressor.compress();
    this.state.last_run_at = Date.now();
    this.state.runs += 1;
    return result;
  }

  async start() {
    if (this.running) return;

    const config = await this.compressor.loadCompressionConfig();
    const intervalMs = scheduleToMs(config.schedule);

    this.running = true;
    this.state.started_at = Date.now();
    this.state.stopping = false;

    this.timer = setInterval(async () => {
      if (this.state.stopping) return;
      try {
        await this.runOnce();
      } catch (err) {
        this.logger.error?.('[daemon] run failed', err);
      }
    }, intervalMs);

    this.logger.info?.('[daemon] started', { intervalMs });
  }

  async stop() {
    if (!this.running) return { ...this.state };

    this.state.stopping = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    this.logger.info?.('[daemon] stopped', this.state);
    return { ...this.state };
  }
}

function createDefaultDaemon({ rootDir = process.cwd(), logger = console } = {}) {
  const eventStore = new EventStore(path.join(rootDir, 'memory', 'events.jsonl'));
  const vectorIndex = new VectorIndex(path.join(rootDir, 'memory', 'vector-index.json'));
  const taskStore = new TaskStore(path.join(rootDir, 'memory', 'tasks'));

  const compressor = new Compressor({
    eventStore,
    vectorIndex,
    taskStore,
    configPath: path.join(rootDir, 'memory-engine.yaml'),
    logger
  });

  return new MaintenanceDaemon({ compressor, logger });
}

async function cli(argv = process.argv.slice(2)) {
  const daemon = createDefaultDaemon({ rootDir: process.cwd() });
  const runOnce = argv.includes('--run-once');

  const shutdown = async () => {
    await daemon.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  if (runOnce) {
    const res = await daemon.runOnce();
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  await daemon.start();
}

if (require.main === module) {
  cli().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[daemon] fatal', err);
    process.exit(1);
  });
}

module.exports = {
  MaintenanceDaemon,
  createDefaultDaemon,
  scheduleToMs,
  cli
};
