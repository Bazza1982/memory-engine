const DEFAULT_DIMENSION = 256;

const SEMANTIC_HINTS = {
  react: ['frontend', 'framework', 'javascript', 'ui', '前端', '框架'],
  vue: ['frontend', 'framework', 'javascript', 'ui', '前端', '框架'],
  angular: ['frontend', 'framework', 'javascript', 'ui', '前端', '框架'],
  '前端': ['frontend', 'framework', 'react', 'vue', 'angular', 'javascript'],
  '框架': ['framework', 'react', 'vue', 'angular'],
  '前端框架': ['framework', 'frontend', 'react', 'vue', 'angular', 'javascript']
};

function hashToken(token, dimension) {
  let h = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0) % dimension;
}

function tokenize(text) {
  const normalized = String(text || '').toLowerCase();
  const wordTokens = normalized.match(/[a-z0-9_+#.-]+/g) || [];
  const cjkChars = normalized.match(/[\u4e00-\u9fff]/g) || [];
  const cjkBigrams = [];
  for (let i = 0; i < cjkChars.length - 1; i += 1) {
    cjkBigrams.push(`${cjkChars[i]}${cjkChars[i + 1]}`);
  }

  const base = [...wordTokens, ...cjkChars, ...cjkBigrams].filter(Boolean);
  const expanded = [...base];

  for (const token of base) {
    const hints = SEMANTIC_HINTS[token];
    if (hints?.length) expanded.push(...hints);
  }

  return expanded;
}

class EmbeddingGenerator {
  constructor(options = {}) {
    this.dimension = options.dimension || DEFAULT_DIMENSION;
    this.cache = new Map();
  }

  generate(text) {
    const key = String(text || '');
    if (this.cache.has(key)) {
      return this.cache.get(key).slice();
    }

    const vector = new Array(this.dimension).fill(0);
    const tokens = tokenize(key);

    if (tokens.length === 0) {
      this.cache.set(key, vector);
      return vector.slice();
    }

    for (const token of tokens) {
      const idx = hashToken(token, this.dimension);
      vector[idx] += 1;
    }

    // L2 normalize for cosine similarity stability.
    const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0)) || 1;
    const normalizedVector = vector.map((v) => v / norm);

    this.cache.set(key, normalizedVector);
    return normalizedVector.slice();
  }

  clearCache() {
    this.cache.clear();
  }
}

const defaultGenerator = new EmbeddingGenerator();

module.exports = {
  EmbeddingGenerator,
  generate: (text) => defaultGenerator.generate(text),
  tokenize,
  SEMANTIC_HINTS
};
