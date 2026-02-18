const { MemoryAPI } = require('../api/memory-api');

function ok(data) {
  return { ok: true, data };
}

function fail(error, code = 'MEMORY_ENGINE_ERROR') {
  return {
    ok: false,
    error: {
      code,
      message: error?.message || String(error)
    }
  };
}

function createSkillTools({ memoryApi } = {}) {
  const api = memoryApi || new MemoryAPI();

  return {
    memory_write: async ({ key, value, event_type = 'fact', confidence = 1.0, ...rest } = {}) => {
      try {
        if (!key) return fail(new Error('key is required'), 'VALIDATION_ERROR');
        const result = await api.memory_write({ key, value, event_type, confidence, ...rest });
        return ok(result);
      } catch (error) {
        return fail(error);
      }
    },

    memory_read: async ({ query, filters = {}, ...rest } = {}) => {
      try {
        const result = await api.memory_read({ query, ...filters, ...rest });
        return ok(result);
      } catch (error) {
        return fail(error);
      }
    },

    task_create: async ({ goal, ...rest } = {}) => {
      try {
        if (!goal) return fail(new Error('goal is required'), 'VALIDATION_ERROR');
        const result = await api.task_create({ goal, ...rest });
        return ok(result);
      } catch (error) {
        return fail(error);
      }
    },

    task_update: async ({ task_id, status, progress, ...rest } = {}) => {
      try {
        if (!task_id) return fail(new Error('task_id is required'), 'VALIDATION_ERROR');
        const result = await api.task_update({ task_id, status, progress, ...rest });
        return ok(result);
      } catch (error) {
        return fail(error);
      }
    },

    task_get: async ({ task_id } = {}) => {
      try {
        if (!task_id) return fail(new Error('task_id is required'), 'VALIDATION_ERROR');
        const result = await api.task_get(task_id);
        return ok(result);
      } catch (error) {
        return fail(error);
      }
    },

    memory_status: async () => {
      try {
        const [events, activeTasks, completedTasks] = await Promise.all([
          api.eventStore.readAll(),
          api.taskStore.listTasks({ status: 'active' }),
          api.taskStore.listTasks({ status: 'completed' })
        ]);

        await api.vectorIndex.ensureReady();
        const vectorItems = Object.keys(api.vectorIndex.index || {}).length;

        const byType = events.reduce((acc, event) => {
          const type = event.event_type || 'unknown';
          acc[type] = (acc[type] || 0) + 1;
          return acc;
        }, {});

        return ok({
          events_total: events.length,
          events_by_type: byType,
          vectors_total: vectorItems,
          tasks_active: activeTasks.length,
          tasks_completed: completedTasks.length
        });
      } catch (error) {
        return fail(error);
      }
    }
  };
}

module.exports = {
  createSkillTools,
  ok,
  fail
};
