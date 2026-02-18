const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs').promises;

const { init, shutdown } = require('../src/skill');
const { Compressor } = require('../src/maintenance/compressor');

async function mkTempDir(prefix) {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

test('E2E: 记住我喜欢React -> 写入 -> 新会话注入', async () => {
  const root = await mkTempDir('mem-engine-e2e-dialog-');
  const runtime = await init({
    eventsPath: path.join(root, 'memory', 'events.jsonl'),
    tasksPath: path.join(root, 'memory', 'tasks'),
    vectorIndexPath: path.join(root, 'memory', 'vector-index.json')
  });

  const postRes = await runtime.hooks.post_response({
    userInput: '记住我喜欢React',
    assistantResponse: '收到，我记住了。'
  });

  assert.equal(postRes.writtenEventIds.length >= 1, true);

  const readRes = await runtime.tools.memory_read({ filters: { event_types: ['preference'] } });
  assert.equal(readRes.ok, true);
  assert.equal(readRes.data.count >= 1, true);

  const preRes = await runtime.hooks.pre_user_input({
    userInput: '帮我写一个 React 组件库',
    systemPrompt: '你是编程助手。'
  });

  assert.match(preRes.systemPrompt, /用户相关记忆/);
  assert.match(preRes.systemPrompt, /React/);

  await shutdown();
});

test('E2E: 跨 session 记忆持久化', async () => {
  const root = await mkTempDir('mem-engine-e2e-session-');
  const config = {
    eventsPath: path.join(root, 'memory', 'events.jsonl'),
    tasksPath: path.join(root, 'memory', 'tasks'),
    vectorIndexPath: path.join(root, 'memory', 'vector-index.json')
  };

  const first = await init(config);
  await first.tools.memory_write({
    key: 'language',
    value: 'TypeScript',
    event_type: 'preference',
    confidence: 0.95
  });
  await shutdown();

  const second = await init(config);
  const res = await second.tools.memory_read({ filters: { event_types: ['preference'] } });

  assert.equal(res.ok, true);
  assert.equal(res.data.count >= 1, true);
  assert.equal(JSON.stringify(res.data.events).includes('TypeScript'), true);

  await shutdown();
});

test('E2E: 任务状态保持 + 压缩规则执行', async () => {
  const root = await mkTempDir('mem-engine-e2e-task-');
  const configPath = path.join(root, 'memory-engine.yaml');

  await fs.writeFile(configPath, `compression:\n  enabled: true\n  rules:\n    - name: merge_duplicate_preferences\n      event_types: [preference]\n      keep: latest\n`, 'utf8');

  const runtime = await init({
    eventsPath: path.join(root, 'memory', 'events.jsonl'),
    tasksPath: path.join(root, 'memory', 'tasks'),
    vectorIndexPath: path.join(root, 'memory', 'vector-index.json')
  });

  const taskCreated = await runtime.tools.task_create({ goal: '完成 Phase5 验收' });
  assert.equal(taskCreated.ok, true);

  const taskId = taskCreated.data.task_id;
  await runtime.tools.task_update({
    task_id: taskId,
    status: 'active',
    progress: { current_step: 1, total_steps: 3 }
  });

  const taskState = await runtime.tools.task_get({ task_id: taskId });
  assert.equal(taskState.ok, true);
  assert.equal(taskState.data.found, true);
  assert.equal(taskState.data.state.progress.current_step, 1);

  await runtime.tools.memory_write({ key: 'framework', value: 'Vue', event_type: 'preference', confidence: 0.8 });
  await new Promise((r) => setTimeout(r, 5));
  await runtime.tools.memory_write({ key: 'framework', value: 'React', event_type: 'preference', confidence: 0.95 });

  const compressor = new Compressor({
    eventStore: runtime.memoryApi.eventStore,
    vectorIndex: runtime.memoryApi.vectorIndex,
    taskStore: runtime.memoryApi.taskStore,
    configPath,
    logger: { info() {} }
  });

  const compressRes = await compressor.compress();
  assert.equal(compressRes.skipped, false);
  assert.equal(compressRes.summary.merged_duplicates, 1);

  const status = await runtime.tools.memory_status({});
  assert.equal(status.ok, true);
  assert.equal(status.data.tasks_active >= 1, true);

  await shutdown();
});
