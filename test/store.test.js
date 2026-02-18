const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs').promises;

const { EventStore } = require('../src/store/event-store');
const { TaskStore } = require('../src/store/task-store');
const { MemoryAPI } = require('../src/api/memory-api');

async function mkTempDir(prefix) {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

test('EventStore append/query works', async () => {
  const root = await mkTempDir('mem-engine-event-');
  const eventsPath = path.join(root, 'memory', 'events.jsonl');
  const store = new EventStore(eventsPath);

  await store.append({
    event_type: 'preference',
    session_id: 's1',
    payload: { key: 'framework', value: 'React', confidence: 0.95 },
    metadata: { tags: ['frontend', 'user'] }
  });

  await store.append({
    event_type: 'fact',
    session_id: 's1',
    payload: { key: 'city', value: 'Sydney', confidence: 0.8 },
    metadata: { tags: ['profile'] }
  });

  const result = await store.query({ event_types: ['preference'], min_confidence: 0.9 });
  assert.equal(result.length, 1);
  assert.equal(result[0].payload.value, 'React');
  assert.ok(result[0].event_id.startsWith('evt_'));
});

test('TaskStore persists and restores task state', async () => {
  const root = await mkTempDir('mem-engine-task-');
  const tasksPath = path.join(root, 'memory', 'tasks');
  const store = new TaskStore(tasksPath);

  const created = await store.createTask({ goal: 'Build MVP', expected_steps: 3 });
  const updated = await store.updateTask(created.task_id, {
    status: 'paused',
    progress: { current_step: 1, total_steps: 3 }
  });

  assert.equal(updated.status, 'paused');
  assert.equal(updated.progress.current_step, 1);

  const restored = await store.getTask(created.task_id);
  assert.equal(restored.original_goal, 'Build MVP');
  assert.equal(restored.status, 'paused');
});

test('MemoryAPI memory_write/memory_read integration', async () => {
  const root = await mkTempDir('mem-engine-api-');
  const api = new MemoryAPI({
    eventsPath: path.join(root, 'memory', 'events.jsonl'),
    tasksPath: path.join(root, 'memory', 'tasks')
  });

  const writeRes = await api.memory_write({
    event_type: 'fact',
    key: 'language',
    value: 'JavaScript',
    confidence: 1,
    tags: ['tech']
  });

  assert.equal(writeRes.success, true);

  const readRes = await api.memory_read({ key: 'language' });
  assert.equal(readRes.count, 1);
  assert.equal(readRes.events[0].payload.value, 'JavaScript');
});
