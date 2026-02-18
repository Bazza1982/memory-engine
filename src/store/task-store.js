const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

class TaskStore {
  constructor(tasksDir = path.join(process.cwd(), 'memory', 'tasks')) {
    this.tasksDir = tasksDir;
  }

  async ensureReady() {
    await fs.mkdir(this.tasksDir, { recursive: true });
  }

  generateTaskId(prefix = 'task') {
    return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
  }

  getTaskPath(taskId) {
    return path.join(this.tasksDir, `${taskId}.json`);
  }

  async createTask({ goal, expected_steps = 0, task_id } = {}) {
    await this.ensureReady();

    const now = Date.now();
    const task = {
      task_id: task_id || this.generateTaskId(),
      created_at: now,
      updated_at: now,
      status: 'active',
      original_goal: goal || '',
      progress: {
        current_step: 0,
        total_steps: expected_steps,
        steps: []
      },
      key_decisions: [],
      context_summary: '',
      pending_items: []
    };

    await fs.writeFile(this.getTaskPath(task.task_id), JSON.stringify(task, null, 2), 'utf8');
    return task;
  }

  async getTask(taskId) {
    await this.ensureReady();
    try {
      const raw = await fs.readFile(this.getTaskPath(taskId), 'utf8');
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async updateTask(taskId, patch = {}) {
    const current = await this.getTask(taskId);
    if (!current) return null;

    const next = {
      ...current,
      ...patch,
      progress: {
        ...current.progress,
        ...(patch.progress || {})
      },
      key_decisions: patch.key_decisions || current.key_decisions,
      pending_items: patch.pending_items || current.pending_items,
      updated_at: Date.now()
    };

    await fs.writeFile(this.getTaskPath(taskId), JSON.stringify(next, null, 2), 'utf8');
    return next;
  }

  async listTasks({ status } = {}) {
    await this.ensureReady();
    const files = await fs.readdir(this.tasksDir);
    const tasks = [];

    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const raw = await fs.readFile(path.join(this.tasksDir, file), 'utf8');
      const task = JSON.parse(raw);
      if (!status || task.status === status) {
        tasks.push(task);
      }
    }

    return tasks;
  }
}

module.exports = { TaskStore };
