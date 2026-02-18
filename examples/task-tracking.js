const path = require('path');
const os = require('os');
const { init, shutdown } = require('../src/skill');

async function main() {
  const root = path.join(os.tmpdir(), 'memory-engine-example-task');

  const runtime = await init({
    eventsPath: path.join(root, 'memory', 'events.jsonl'),
    tasksPath: path.join(root, 'memory', 'tasks'),
    vectorIndexPath: path.join(root, 'memory', 'vector-index.json')
  });

  const task = await runtime.tools.task_create({ goal: '发布 memory-engine v1.0.0' });
  const taskId = task.data.task_id;

  await runtime.tools.task_update({
    task_id: taskId,
    status: 'active',
    progress: {
      current_step: 2,
      total_steps: 4,
      steps: ['设计', '编码']
    }
  });

  const current = await runtime.tools.task_get({ task_id: taskId });
  console.log('task_get =>', current);

  const status = await runtime.tools.memory_status({});
  console.log('memory_status =>', status);

  await shutdown();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
