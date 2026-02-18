const fs = require('fs').promises;
const path = require('path');
const { TTLCleaner } = require('./ttl-cleaner');

function stripComments(line) {
  return line.replace(/\s+#.*$/, '');
}

function parseScalar(raw = '') {
  const text = raw.trim();
  if (!text) return '';
  if (text === 'true') return true;
  if (text === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    return text.slice(1, -1);
  }
  if (text.startsWith('[') && text.endsWith(']')) {
    const inner = text.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((x) => parseScalar(x.trim()));
  }
  return text;
}

function parseCompressionConfig(raw = '') {
  const lines = raw.split(/\r?\n/).map(stripComments);
  const compressionLine = lines.findIndex((line) => /^\s*compression\s*:/.test(line));
  if (compressionLine < 0) return { enabled: false, rules: [] };

  const baseIndent = (lines[compressionLine].match(/^\s*/) || [''])[0].length;
  const block = [];

  for (let i = compressionLine + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;

    const indent = (line.match(/^\s*/) || [''])[0].length;
    if (indent <= baseIndent) break;
    block.push(line);
  }

  const cfg = { enabled: false, schedule: '*/30 * * * *', rules: [] };
  let inRules = false;
  let currentRule = null;

  for (const rawLine of block) {
    const line = rawLine.trim();

    if (/^rules\s*:/.test(line)) {
      inRules = true;
      continue;
    }

    if (!inRules) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const key = line.slice(0, idx).trim();
        const value = line.slice(idx + 1).trim();
        cfg[key] = parseScalar(value);
      }
      continue;
    }

    if (line.startsWith('- ')) {
      if (currentRule) cfg.rules.push(currentRule);
      currentRule = {};
      const pair = line.slice(2).trim();
      if (pair.includes(':')) {
        const idx = pair.indexOf(':');
        currentRule[pair.slice(0, idx).trim()] = parseScalar(pair.slice(idx + 1).trim());
      }
      continue;
    }

    if (currentRule && line.includes(':')) {
      const idx = line.indexOf(':');
      currentRule[line.slice(0, idx).trim()] = parseScalar(line.slice(idx + 1).trim());
    }
  }

  if (currentRule) cfg.rules.push(currentRule);
  return cfg;
}

class Compressor {
  constructor({ eventStore, vectorIndex, taskStore, configPath, logger = console } = {}) {
    if (!eventStore) throw new Error('eventStore is required');
    if (!vectorIndex) throw new Error('vectorIndex is required');

    this.eventStore = eventStore;
    this.vectorIndex = vectorIndex;
    this.taskStore = taskStore;
    this.configPath = configPath || path.join(process.cwd(), 'AGENTS.md');
    this.logger = logger;

    this.ttlCleaner = new TTLCleaner({ eventStore, vectorIndex, logger });
  }

  async loadCompressionConfig() {
    try {
      const raw = await fs.readFile(this.configPath, 'utf8');
      const config = parseCompressionConfig(raw);
      if (config.rules.length > 0 || config.enabled) return config;
    } catch {
      // ignore
    }

    try {
      const fallbackPath = path.join(path.dirname(this.configPath), 'memory-engine.yaml');
      const raw = await fs.readFile(fallbackPath, 'utf8');
      return parseCompressionConfig(raw);
    } catch {
      return { enabled: false, schedule: '*/30 * * * *', rules: [] };
    }
  }

  async saveEvents(events) {
    const body = events.map((e) => JSON.stringify(e)).join('\n');
    await fs.writeFile(this.eventStore.eventsPath, body ? `${body}\n` : '', 'utf8');
  }

  async applyDeleteLowConfidence(rule, events) {
    const threshold = Number(rule.confidence_threshold ?? 0.5);
    const ageDays = Number(rule.age_threshold_days ?? 0);
    const now = Date.now();
    const minAgeMs = ageDays > 0 ? ageDays * 24 * 60 * 60 * 1000 : 0;

    const keep = [];
    const removed = [];
    for (const evt of events) {
      const confidence = Number(evt?.payload?.confidence ?? 1);
      const ageMs = now - Number(evt.timestamp || now);
      const oldEnough = minAgeMs === 0 ? true : ageMs >= minAgeMs;
      if (confidence < threshold && oldEnough) {
        removed.push(evt);
      } else {
        keep.push(evt);
      }
    }

    for (const evt of removed) {
      await this.vectorIndex.remove(evt.event_id);
    }

    return { events: keep, deleted: removed.length };
  }

  async applyMergeDuplicates(rule, events) {
    const eventTypes = Array.isArray(rule.event_types) && rule.event_types.length > 0
      ? new Set(rule.event_types)
      : null;

    const byKey = new Map();
    const removedIds = [];

    const sorted = [...events].sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
    for (const evt of sorted) {
      if (eventTypes && !eventTypes.has(evt.event_type)) continue;

      const dedupeKey = `${evt.event_type}::${evt.payload?.key || ''}`;
      if (byKey.has(dedupeKey)) {
        removedIds.push(evt.event_id);
      } else {
        byKey.set(dedupeKey, evt.event_id);
      }
    }

    if (removedIds.length === 0) return { events, merged: 0 };

    const removedSet = new Set(removedIds);
    const kept = events.filter((evt) => !removedSet.has(evt.event_id));

    for (const id of removedIds) {
      await this.vectorIndex.remove(id);
    }

    return { events: kept, merged: removedIds.length };
  }

  async applyArchiveCompletedTasks(rule) {
    if (!this.taskStore) return { archived: 0 };

    const status = rule.status || 'completed';
    const ageDays = Number(rule.age_threshold_days ?? 30);
    const cutoff = Date.now() - ageDays * 24 * 60 * 60 * 1000;

    const tasks = await this.taskStore.listTasks({ status });
    const archiveDir = path.join(this.taskStore.tasksDir, 'archive');
    await fs.mkdir(archiveDir, { recursive: true });

    let archived = 0;
    for (const task of tasks) {
      const updatedAt = Number(task.updated_at || task.created_at || 0);
      if (updatedAt > cutoff) continue;

      const src = this.taskStore.getTaskPath(task.task_id);
      const dest = path.join(archiveDir, `${task.task_id}.json`);
      await fs.rename(src, dest);
      archived += 1;
    }

    return { archived };
  }

  async compress() {
    const config = await this.loadCompressionConfig();
    if (config.enabled === false) {
      return { skipped: true, reason: 'compression disabled', config };
    }

    let events = await this.eventStore.readAll();
    const summary = {
      deleted_low_confidence: 0,
      merged_duplicates: 0,
      archived_tasks: 0,
      ttl_deleted: 0,
      total_before: events.length,
      total_after: events.length
    };

    for (const rule of config.rules || []) {
      const name = String(rule.name || '').toLowerCase();

      if (name.includes('delete_low_confidence')) {
        const res = await this.applyDeleteLowConfidence(rule, events);
        events = res.events;
        summary.deleted_low_confidence += res.deleted;
      } else if (name.includes('merge_duplicate')) {
        const res = await this.applyMergeDuplicates(rule, events);
        events = res.events;
        summary.merged_duplicates += res.merged;
      } else if (name.includes('archive_completed_tasks')) {
        const res = await this.applyArchiveCompletedTasks(rule);
        summary.archived_tasks += res.archived;
      } else if (name.includes('delete_expired')) {
        const res = await this.ttlCleaner.cleanExpired();
        summary.ttl_deleted += res.deleted;
        events = await this.eventStore.readAll();
      }
    }

    await this.saveEvents(events);
    summary.total_after = events.length;

    this.logger.info?.('[compressor] compress summary', summary);
    return { skipped: false, summary, config };
  }
}

module.exports = {
  Compressor,
  parseCompressionConfig
};
