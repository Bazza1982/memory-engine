const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs').promises;

const { EmbeddingGenerator } = require('../src/search/embedding');
const { VectorIndex } = require('../src/search/vector-index');
const { HybridSearch } = require('../src/search/hybrid-search');
const { EventStore } = require('../src/store/event-store');
const { MemoryAPI } = require('../src/api/memory-api');

async function mkTempDir(prefix) {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

test('Embedding generator returns stable cached vector', () => {
  const generator = new EmbeddingGenerator({ dimension: 128 });
  const v1 = generator.generate('React 前端框架');
  const v2 = generator.generate('React 前端框架');

  assert.equal(Array.isArray(v1), true);
  assert.equal(v1.length, 128);
  assert.deepEqual(v1, v2);
});

test('VectorIndex add/search/remove works', async () => {
  const root = await mkTempDir('mem-engine-vector-index-');
  const index = new VectorIndex(path.join(root, 'memory', 'vector-index.json'));

  await index.add('evt_1', [1, 0, 0], { topic: 'react' });
  await index.add('evt_2', [0, 1, 0], { topic: 'python' });

  const ranked = await index.search([1, 0, 0], 2);
  assert.equal(ranked[0].event_id, 'evt_1');
  assert.ok(ranked[0].score >= ranked[1].score);

  const removed = await index.remove('evt_1');
  assert.equal(removed, true);

  const after = await index.search([1, 0, 0], 2);
  assert.equal(after.some((r) => r.event_id === 'evt_1'), false);
});

test('HybridSearch can recall semantically related result', async () => {
  const root = await mkTempDir('mem-engine-hybrid-');
  const eventStore = new EventStore(path.join(root, 'memory', 'events.jsonl'));
  const vectorIndex = new VectorIndex(path.join(root, 'memory', 'vector-index.json'));
  const hybrid = new HybridSearch({ eventStore, vectorIndex });

  await eventStore.append({
    event_type: 'fact',
    payload: { key: 'topic', value: '前端框架', confidence: 0.9 },
    metadata: { tags: ['frontend'] }
  });

  await eventStore.append({
    event_type: 'fact',
    payload: { key: 'topic', value: '数据库索引', confidence: 0.9 },
    metadata: { tags: ['backend'] }
  });

  const results = await hybrid.search('React', { topK: 2 });
  assert.equal(results.length, 2);
  assert.match(JSON.stringify(results[0].event), /前端框架|frontend/i);
});

test('MemoryAPI memory_read uses hybrid ranking when query is provided', async () => {
  const root = await mkTempDir('mem-engine-memory-read-');
  const api = new MemoryAPI({
    eventsPath: path.join(root, 'memory', 'events.jsonl'),
    tasksPath: path.join(root, 'memory', 'tasks'),
    vectorIndexPath: path.join(root, 'memory', 'vector-index.json')
  });

  await api.memory_write({
    event_type: 'fact',
    key: 'framework',
    value: '前端框架',
    confidence: 1,
    tags: ['frontend']
  });

  await api.memory_write({
    event_type: 'fact',
    key: 'database',
    value: 'PostgreSQL',
    confidence: 1,
    tags: ['backend']
  });

  const res = await api.memory_read({ query: 'React', topK: 1 });
  assert.equal(res.count, 1);
  assert.equal(Array.isArray(res.results), true);
  assert.match(JSON.stringify(res.events[0]), /前端框架|frontend/i);
});
