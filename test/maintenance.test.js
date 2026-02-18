const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs').promises;
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const { EventStore } = require('../src/store/event-store');
const { TaskStore } = require('../src/store/task-store');
const { VectorIndex } = require('../src/search/vector-index');
const { Compressor } = require('../src/maintenance/compressor');
const { TTLCleaner } = require('../src/maintenance/ttl-cleaner');
const { MaintenanceDaemon } = require('../src/maintenance/daemon');

async function mkTempDir(prefix) {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

async function writeConfig(root, yaml) {
  await fs.writeFile(path.join(root, 'memory-engine.yaml'), yaml, 'utf8');
}

test('compressor deletes low-confidence old events', async () => {
  const root = await mkTempDir('mem-engine-maint-low-');
  const eventStore = new EventStore(path.join(root, 'memory', 'events.jsonl'));
  const vectorIndex = new VectorIndex(path.join(root, 'memory', 'vector-index.json'));

  const now = Date.now();
  const oldTs = now - 10 * 24 * 60 * 60 * 1000;

  const low = await eventStore.append({
    event_type: 'fact',
    timestamp: oldTs,
    payload: { key: 'k1', value: 'v1', confidence: 0.2 }
  });
  await vectorIndex.add(low.event_id, [1, 0, 0], {});

  await eventStore.append({
    event_type: 'fact',
    timestamp: oldTs,
    payload: { key: 'k2', value: 'v2', confidence: 0.9 }
  });

  await writeConfig(root, `compression:\n  enabled: true\n  rules:\n    - name: delete_low_confidence_old\n      confidence_threshold: 0.5\n      age_threshold_days: 7\n`);

  const compressor = new Compressor({
    eventStore,
    vectorIndex,
    configPath: path.join(root, 'memory-engine.yaml'),
    logger: { info() {} }
  });

  const res = await compressor.compress();
  assert.equal(res.summary.deleted_low_confidence, 1);

  const events = await eventStore.readAll();
  assert.equal(events.length, 1);
  assert.equal(await vectorIndex.get(low.event_id), null);
});

test('compressor merges duplicate preferences and keeps latest', async () => {
  const root = await mkTempDir('mem-engine-maint-merge-');
  const eventStore = new EventStore(path.join(root, 'memory', 'events.jsonl'));
  const vectorIndex = new VectorIndex(path.join(root, 'memory', 'vector-index.json'));

  const older = await eventStore.append({
    event_type: 'preference',
    timestamp: Date.now() - 1000,
    payload: { key: 'framework', value: 'Vue', confidence: 0.8 }
  });
  const newer = await eventStore.append({
    event_type: 'preference',
    timestamp: Date.now(),
    payload: { key: 'framework', value: 'React', confidence: 0.95 }
  });

  await vectorIndex.add(older.event_id, [1, 0, 0], {});
  await vectorIndex.add(newer.event_id, [0, 1, 0], {});

  await writeConfig(root, `compression:\n  enabled: true\n  rules:\n    - name: merge_duplicate_preferences\n      event_types: [preference]\n      keep: latest\n`);

  const compressor = new Compressor({
    eventStore,
    vectorIndex,
    configPath: path.join(root, 'memory-engine.yaml'),
    logger: { info() {} }
  });

  const res = await compressor.compress();
  assert.equal(res.summary.merged_duplicates, 1);

  const events = await eventStore.readAll();
  assert.equal(events.length, 1);
  assert.equal(events[0].payload.value, 'React');
  assert.equal(await vectorIndex.get(older.event_id), null);
});

test('ttl cleaner removes expired events and vector entries', async () => {
  const root = await mkTempDir('mem-engine-maint-ttl-');
  const eventStore = new EventStore(path.join(root, 'memory', 'events.jsonl'));
  const vectorIndex = new VectorIndex(path.join(root, 'memory', 'vector-index.json'));

  const expired = await eventStore.append({
    timestamp: Date.now() - 5000,
    payload: { key: 'temp', value: 'expire', confidence: 0.7 },
    metadata: { ttl: 1000 }
  });
  const alive = await eventStore.append({
    timestamp: Date.now(),
    payload: { key: 'temp', value: 'alive', confidence: 0.7 },
    metadata: { ttl: 60000 }
  });

  await vectorIndex.add(expired.event_id, [1, 0], {});
  await vectorIndex.add(alive.event_id, [0, 1], {});

  const cleaner = new TTLCleaner({ eventStore, vectorIndex, logger: { info() {} } });
  const res = await cleaner.cleanExpired();

  assert.equal(res.deleted, 1);
  const events = await eventStore.readAll();
  assert.equal(events.length, 1);
  assert.equal(events[0].event_id, alive.event_id);
  assert.equal(await vectorIndex.get(expired.event_id), null);
});

test('daemon lifecycle supports start/stop and CLI run-once', async () => {
  const root = await mkTempDir('mem-engine-maint-daemon-');
  const eventStore = new EventStore(path.join(root, 'memory', 'events.jsonl'));
  const vectorIndex = new VectorIndex(path.join(root, 'memory', 'vector-index.json'));
  const taskStore = new TaskStore(path.join(root, 'memory', 'tasks'));

  await writeConfig(root, `compression:\n  enabled: true\n  schedule: "*/1 * * * * *"\n  rules:\n    - name: delete_low_confidence_old\n      confidence_threshold: 0.2\n`);

  const compressor = new Compressor({
    eventStore,
    vectorIndex,
    taskStore,
    configPath: path.join(root, 'memory-engine.yaml'),
    logger: { info() {}, error() {} }
  });

  const daemon = new MaintenanceDaemon({ compressor, logger: { info() {}, error() {} } });
  await daemon.start();
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const state = await daemon.stop();

  assert.equal(state.runs >= 1, true);

  const daemonPath = path.join(__dirname, '..', 'src', 'maintenance', 'daemon.js');
  const { stdout } = await execFileAsync(process.execPath, [daemonPath, '--run-once'], {
    cwd: root
  });

  assert.match(stdout, /"skipped"|"summary"/);
});
