const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

class EventStore {
  constructor(eventsPath = path.join(process.cwd(), 'memory', 'events.jsonl')) {
    this.eventsPath = eventsPath;
  }

  async ensureReady() {
    const dir = path.dirname(this.eventsPath);
    await fs.mkdir(dir, { recursive: true });
    try {
      await fs.access(this.eventsPath);
    } catch {
      await fs.writeFile(this.eventsPath, '', 'utf8');
    }
  }

  generateEventId(prefix = 'evt') {
    const ts = Date.now().toString(36);
    const rand = crypto.randomBytes(6).toString('hex');
    return `${prefix}_${ts}_${rand}`;
  }

  normalizeEvent(event) {
    const now = Date.now();
    const payload = event.payload || {};

    return {
      event_id: event.event_id || this.generateEventId(),
      event_type: event.event_type || 'fact',
      timestamp: Number.isFinite(event.timestamp) ? event.timestamp : now,
      session_id: event.session_id || 'unknown',
      source: event.source || 'programmatic',
      payload: {
        key: payload.key || 'unknown',
        value: payload.value,
        context: payload.context,
        confidence: typeof payload.confidence === 'number' ? payload.confidence : 1.0
      },
      metadata: {
        ttl: event.metadata?.ttl,
        importance: event.metadata?.importance,
        tags: Array.isArray(event.metadata?.tags) ? event.metadata.tags : []
      },
      parent_event: event.parent_event,
      history: Array.isArray(event.history) ? event.history : []
    };
  }

  async append(event) {
    await this.ensureReady();
    const normalized = this.normalizeEvent(event);
    await fs.appendFile(this.eventsPath, `${JSON.stringify(normalized)}\n`, 'utf8');
    return normalized;
  }

  async readAll() {
    await this.ensureReady();
    const content = await fs.readFile(this.eventsPath, 'utf8');
    if (!content.trim()) return [];

    return content
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  async query(filters = {}) {
    const events = await this.readAll();

    return events.filter((event) => {
      if (filters.event_types?.length && !filters.event_types.includes(event.event_type)) {
        return false;
      }

      if (filters.tags?.length) {
        const tags = event.metadata?.tags || [];
        if (!filters.tags.every((tag) => tags.includes(tag))) return false;
      }

      if (typeof filters.min_confidence === 'number') {
        const conf = event.payload?.confidence ?? 0;
        if (conf < filters.min_confidence) return false;
      }

      if (filters.key && event.payload?.key !== filters.key) {
        return false;
      }

      if (filters.time_range?.length === 2) {
        const [start, end] = filters.time_range;
        if (typeof start === 'number' && event.timestamp < start) return false;
        if (typeof end === 'number' && event.timestamp > end) return false;
      }

      if (filters.source && event.source !== filters.source) {
        return false;
      }

      if (filters.session_id && event.session_id !== filters.session_id) {
        return false;
      }

      return true;
    });
  }
}

module.exports = { EventStore };
