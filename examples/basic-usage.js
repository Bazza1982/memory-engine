const path = require('path');
const os = require('os');
const { init, shutdown } = require('../src/skill');

async function main() {
  const root = path.join(os.tmpdir(), 'memory-engine-example-basic');

  const runtime = await init({
    eventsPath: path.join(root, 'memory', 'events.jsonl'),
    tasksPath: path.join(root, 'memory', 'tasks'),
    vectorIndexPath: path.join(root, 'memory', 'vector-index.json')
  });

  await runtime.tools.memory_write({
    key: 'favorite_framework',
    value: 'React',
    event_type: 'preference',
    confidence: 0.95
  });

  const memories = await runtime.tools.memory_read({ query: '前端偏好' });
  console.log('memory_read =>', memories);

  const injected = await runtime.hooks.pre_user_input({
    userInput: '帮我生成一个前端项目模板',
    systemPrompt: '你是助手。'
  });
  console.log('pre_user_input =>', injected.systemPrompt);

  await shutdown();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
