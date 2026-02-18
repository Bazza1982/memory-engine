const { EmbeddingGenerator, tokenize } = require('./embedding');
const { VectorIndex } = require('./vector-index');

function eventToSearchText(event) {
  const tags = event.metadata?.tags || [];
  return [
    event.event_type,
    event.payload?.key,
    typeof event.payload?.value === 'string' ? event.payload.value : JSON.stringify(event.payload?.value || ''),
    typeof event.payload?.context === 'string' ? event.payload.context : JSON.stringify(event.payload?.context || ''),
    tags.join(' ')
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function keywordScore(query, eventText) {
  const qTokens = Array.from(new Set(tokenize(query)));
  if (!qTokens.length) return 0;

  let hits = 0;
  for (const token of qTokens) {
    if (eventText.includes(token)) hits += 1;
  }

  return hits / qTokens.length;
}

class HybridSearch {
  constructor(options = {}) {
    this.eventStore = options.eventStore;
    this.embedding = options.embedding || new EmbeddingGenerator();
    this.vectorIndex = options.vectorIndex || new VectorIndex(options.vectorIndexPath);
  }

  async search(query, options = {}) {
    const {
      topK = 10,
      keywordWeight = 0.45,
      vectorWeight = 0.55,
      filters = {},
      events: inputEvents
    } = options;

    const events = inputEvents || (await this.eventStore.query(filters));
    if (!events.length) return [];

    for (const event of events) {
      const text = eventToSearchText(event);
      const emb = this.embedding.generate(text);
      await this.vectorIndex.add(event.event_id, emb, {
        event_type: event.event_type,
        session_id: event.session_id,
        tags: event.metadata?.tags || []
      });
    }

    const queryEmbedding = this.embedding.generate(query);
    const vectorResults = await this.vectorIndex.search(queryEmbedding, Math.max(topK * 3, 20));
    const vectorMap = new Map(vectorResults.map((r) => [r.event_id, r.score]));

    const scored = events.map((event) => {
      const text = eventToSearchText(event);
      const kScore = keywordScore(query, text);
      const vScore = vectorMap.get(event.event_id) || 0;
      const score = keywordWeight * kScore + vectorWeight * vScore;

      return {
        event,
        score,
        keyword_score: kScore,
        vector_score: vScore
      };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK);
  }
}

module.exports = {
  HybridSearch,
  eventToSearchText,
  keywordScore
};
