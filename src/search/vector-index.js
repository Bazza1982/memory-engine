const fs = require('fs').promises;
const path = require('path');

function cosineSimilarity(a = [], b = []) {
  const size = Math.min(a.length, b.length);
  if (size === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < size; i += 1) {
    const av = Number(a[i] || 0);
    const bv = Number(b[i] || 0);
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

class VectorIndex {
  constructor(indexPath = path.join(process.cwd(), 'memory', 'vector-index.json')) {
    this.indexPath = indexPath;
    this.index = {};
    this.loaded = false;
  }

  async ensureReady() {
    const dir = path.dirname(this.indexPath);
    await fs.mkdir(dir, { recursive: true });

    try {
      await fs.access(this.indexPath);
    } catch {
      await fs.writeFile(this.indexPath, JSON.stringify({ items: {} }, null, 2), 'utf8');
    }

    if (!this.loaded) {
      const raw = await fs.readFile(this.indexPath, 'utf8');
      try {
        const parsed = JSON.parse(raw || '{}');
        this.index = parsed.items || {};
      } catch {
        this.index = {};
      }
      this.loaded = true;
    }
  }

  async persist() {
    await fs.writeFile(this.indexPath, JSON.stringify({ items: this.index }, null, 2), 'utf8');
  }

  async add(eventId, embedding, metadata = {}) {
    if (!eventId) throw new Error('eventId is required');
    if (!Array.isArray(embedding)) throw new Error('embedding must be an array');

    await this.ensureReady();

    this.index[eventId] = {
      event_id: eventId,
      embedding,
      metadata,
      updated_at: Date.now()
    };

    await this.persist();
    return this.index[eventId];
  }

  async remove(eventId) {
    await this.ensureReady();
    if (!this.index[eventId]) return false;

    delete this.index[eventId];
    await this.persist();
    return true;
  }

  async get(eventId) {
    await this.ensureReady();
    return this.index[eventId] || null;
  }

  async search(queryEmbedding, topK = 5) {
    await this.ensureReady();
    const rows = Object.values(this.index);

    const scored = rows.map((row) => ({
      event_id: row.event_id,
      metadata: row.metadata,
      score: cosineSimilarity(queryEmbedding, row.embedding)
    }));

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, Math.max(1, topK));
  }
}

module.exports = {
  VectorIndex,
  cosineSimilarity
};
