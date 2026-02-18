const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs').promises;

const { MemoryAPI } = require('../src/api/memory-api');
const { HookManager } = require('../src/hooks/hook-manager');
const { createPreUserInputHook } = require('../src/hooks/pre-user-input');
const { createPostResponseHook } = require('../src/hooks/post-response');
const { loadMemoryConfig } = require('../src/config/loader');

async function mkTempDir(prefix) {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

test('post_response extracts explicit memory from "记住我喜欢React"', async () => {
  const root = await mkTempDir('mem-engine-hooks-');
  const api = new MemoryAPI({
    eventsPath: path.join(root, 'memory', 'events.jsonl'),
    tasksPath: path.join(root, 'memory', 'tasks')
  });

  const manager = new HookManager();
  manager.register('post_response', createPostResponseHook({ memoryApi: api }));

  const res = await manager.trigger('post_response', {
    userInput: '记住我喜欢React',
    assistantResponse: '好的，我记住了。'
  });

  assert.ok(res.writtenEventIds.length >= 1);

  const stored = await api.memory_read({ event_types: ['preference'] });
  assert.equal(stored.count, 1);
  assert.equal(stored.events[0].payload.value.item.toLowerCase(), 'react');
});

test('pre_user_input injects remembered preference into system prompt', async () => {
  const root = await mkTempDir('mem-engine-hooks-inject-');
  const api = new MemoryAPI({
    eventsPath: path.join(root, 'memory', 'events.jsonl'),
    tasksPath: path.join(root, 'memory', 'tasks')
  });

  await api.memory_write({
    event_type: 'preference',
    key: 'framework',
    value: 'React',
    confidence: 0.95,
    tags: ['frontend']
  });

  const manager = new HookManager();
  manager.register('pre_user_input', createPreUserInputHook({ memoryApi: api }));

  const res = await manager.trigger('pre_user_input', {
    userInput: '帮我做个React项目',
    systemPrompt: '你是助手。'
  });

  assert.match(res.systemPrompt, /用户相关记忆/);
  assert.match(res.systemPrompt, /React/);
  assert.ok(Array.isArray(res.injectedMemories));
  assert.ok(res.injectedMemories.length >= 1);
});

test('hook manager supports async handler chain', async () => {
  const manager = new HookManager();

  manager.register('pipeline', async (ctx) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { count: (ctx.count || 0) + 1 };
  });

  manager.register('pipeline', (ctx) => ({
    count: ctx.count + 1,
    done: true
  }));

  const res = await manager.trigger('pipeline', { count: 0 });
  assert.equal(res.count, 2);
  assert.equal(res.done, true);
});

test('loader parses MEMORY_ENGINE config from AGENTS.md', async () => {
  const root = await mkTempDir('mem-engine-loader-');
  const agentsPath = path.join(root, 'AGENTS.md');

  await fs.writeFile(agentsPath, `# Agent Config\n\nMEMORY_ENGINE:\n  enabled: true\n  auto_inject:\n    max_memories: 8\n    min_relevance: 0.6\n  extraction:\n    explicit: true\n`);

  const cfg = await loadMemoryConfig(agentsPath);
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.auto_inject.max_memories, 8);
  assert.equal(cfg.auto_inject.min_relevance, 0.6);
  assert.equal(cfg.extraction.explicit, true);
});
