const { EventStore } = require('../store/event-store');
const { TaskStore } = require('../store/task-store');
const { EmbeddingGenerator } = require('../search/embedding');
const { VectorIndex } = require('../search/vector-index');
const { HybridSearch } = require('../search/hybrid-search');

class MemoryAPI {
  constructor(config = {}) {
    this.eventStore = new EventStore(config.eventsPath);
    this.taskStore = new TaskStore(config.tasksPath);

    this.embedding = new EmbeddingGenerator(config.embedding);
    this.vectorIndex = new VectorIndex(config.vectorIndexPath);
    this.hybridSearch = new HybridSearch({
      eventStore: this.eventStore,
      embedding: this.embedding,
      vectorIndex: this.vectorIndex
    });
  }

  async memory_write(input) {
    const event = await this.eventStore.append({
      event_type: input.event_type,
      session_id: input.session_id,
      source: input.source,
      payload: {
        key: input.key,
        value: input.value,
        context: input.context,
        confidence: input.confidence
      },
      metadata: {
        ttl: input.ttl,
        importance: input.importance,
        tags: input.tags || []
      },
      parent_event: input.parent_event,
      history: input.history || []
    });

    const searchText = [
      event.event_type,
      event.payload?.key,
      typeof event.payload?.value === 'string' ? event.payload.value : JSON.stringify(event.payload?.value || ''),
      typeof event.payload?.context === 'string' ? event.payload.context : JSON.stringify(event.payload?.context || ''),
      (event.metadata?.tags || []).join(' ')
    ]
      .filter(Boolean)
      .join(' ');

    const embedding = this.embedding.generate(searchText);
    await this.vectorIndex.add(event.event_id, embedding, {
      event_type: event.event_type,
      session_id: event.session_id,
      tags: event.metadata?.tags || []
    });

    return {
      event_id: event.event_id,
      success: true,
      event
    };
  }

  async memory_read(filters = {}) {
    const { query, topK, keywordWeight, vectorWeight, ...eventFilters } = filters || {};

    if (query) {
      const ranked = await this.hybridSearch.search(query, {
        topK: topK || 10,
        keywordWeight,
        vectorWeight,
        filters: eventFilters
      });

      return {
        events: ranked.map((r) => r.event),
        results: ranked,
        count: ranked.length
      };
    }

    const events = await this.eventStore.query(eventFilters);
    return { events, count: events.length };
  }

  async task_create(input) {
    const task = await this.taskStore.createTask({
      goal: input.goal,
      expected_steps: input.expected_steps
    });

    return {
      task_id: task.task_id,
      state: task
    };
  }

  async task_update(input) {
    const patch = {};

    if (input.status) patch.status = input.status;
    if (input.context_summary) patch.context_summary = input.context_summary;
    if (Array.isArray(input.pending_items)) patch.pending_items = input.pending_items;

    if (input.progress) {
      patch.progress = input.progress;
    }

    if (input.decision) {
      const task = await this.taskStore.getTask(input.task_id);
      if (!task) return { success: false, state: null };
      patch.key_decisions = [
        ...task.key_decisions,
        {
          timestamp: Date.now(),
          question: input.decision.question,
          choice: input.decision.choice,
          reasoning: input.decision.reasoning
        }
      ];
    }

    const updated = await this.taskStore.updateTask(input.task_id, patch);
    return { success: Boolean(updated), state: updated };
  }

  async task_get(task_id) {
    const state = await this.taskStore.getTask(task_id);
    return { found: Boolean(state), state };
  }
}

module.exports = { MemoryAPI };
