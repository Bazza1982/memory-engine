#!/usr/bin/env node
/**
 * Memory Engine CLI
 * 
 * Usage:
 *   node cli.js read --query "关键词" --limit 5
 *   node cli.js write --type preference --key "framework" --value "React" --confidence 0.9
 *   node cli.js status
 */

const path = require('path');
const { MemoryAPI } = require('./src/api/memory-api');

// 默认存储路径：workspace/memory/
const getMemoryPath = () => {
  const workspace = process.env.OPENCLAW_WORKSPACE || process.cwd();
  return {
    eventsPath: path.join(workspace, 'memory', 'events.jsonl'),
    tasksPath: path.join(workspace, 'memory', 'tasks'),
    vectorIndexPath: path.join(workspace, 'memory', 'vector-index.json')
  };
};

const api = new MemoryAPI(getMemoryPath());

async function main() {
  const [,, command, ...args] = process.argv;
  
  const parseArgs = (args) => {
    const result = {};
    for (let i = 0; i < args.length; i += 2) {
      const key = args[i]?.replace(/^--/, '');
      const value = args[i + 1];
      if (key && value !== undefined) {
        // 尝试解析 JSON
        try {
          result[key] = JSON.parse(value);
        } catch {
          result[key] = value;
        }
      }
    }
    return result;
  };

  const params = parseArgs(args);

  try {
    switch (command) {
      case 'read': {
        const result = await api.memory_read({
          query: params.query,
          topK: params.limit || 5,
          min_confidence: params.min_confidence || 0.1
        });
        console.log(JSON.stringify(result, null, 2));
        break;
      }

      case 'write': {
        const result = await api.memory_write({
          event_type: params.type || 'fact',
          key: params.key,
          value: params.value,
          confidence: parseFloat(params.confidence) || 0.9,
          tags: params.tags ? params.tags.split(',') : [],
          context: params.context
        });
        console.log(JSON.stringify(result, null, 2));
        break;
      }

      case 'status': {
        const events = await api.memory_read({});
        const tasks = await api.taskStore?.getAllTasks?.() || [];
        console.log(JSON.stringify({
          total_events: events.count,
          active_tasks: tasks.filter(t => t.status === 'active').length,
          recent_events: events.events.slice(-5)
        }, null, 2));
        break;
      }

      case 'task-create': {
        const result = await api.task_create({
          goal: params.goal,
          expected_steps: params.steps
        });
        console.log(JSON.stringify(result, null, 2));
        break;
      }

      case 'task-get': {
        const result = await api.task_get(params.id);
        console.log(JSON.stringify(result, null, 2));
        break;
      }

      case 'task-update': {
        const result = await api.task_update({
          task_id: params.id,
          status: params.status,
          progress: params.progress
        });
        console.log(JSON.stringify(result, null, 2));
        break;
      }

      default:
        console.log(`Memory Engine CLI

Commands:
  read     --query "关键词" [--limit N] [--min_confidence 0.6]
  write    --type TYPE --key KEY --value VALUE [--confidence N] [--tags "a,b"]
  status
  task-create --goal "目标" [--steps N]
  task-get --id TASK_ID
  task-update --id TASK_ID [--status STATUS] [--progress JSON]

Event Types: preference, fact, decision, task_state, error_learned, explicit_memory

Examples:
  node cli.js write --type preference --key "lang" --value "TypeScript"
  node cli.js read --query "TypeScript 偏好"
  node cli.js status
`);
    }
  } catch (err) {
    console.error(JSON.stringify({ error: err.message }));
    process.exit(1);
  }
}

main();
