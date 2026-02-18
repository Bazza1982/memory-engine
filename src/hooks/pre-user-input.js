function tokenize(text = '') {
  const normalized = String(text).toLowerCase();
  const tokens = normalized.match(/[a-z0-9_+#.-]+|[\u4e00-\u9fa5]{1,}/g) || [];
  return [...new Set(tokens.filter(Boolean))];
}

function scoreEventRelevance(event, query) {
  const queryTokens = tokenize(query);
  if (!queryTokens.length) return 0;

  const key = String(event.payload?.key || '').toLowerCase();
  const value = String(event.payload?.value || '').toLowerCase();
  const context = String(event.payload?.context || '').toLowerCase();
  const tags = (event.metadata?.tags || []).join(' ').toLowerCase();
  const corpus = `${key} ${value} ${context} ${tags}`;

  let hits = 0;
  for (const token of queryTokens) {
    if (corpus.includes(token)) hits += 1;
  }

  const coverage = hits / queryTokens.length;
  if (coverage <= 0) return 0;

  const confidence = typeof event.payload?.confidence === 'number' ? event.payload.confidence : 0.5;
  return coverage * (0.5 + confidence / 2);
}

function formatMemoryContext(events = []) {
  if (!events.length) return '=== 用户相关记忆 (自动检索) ===\n(无可用记忆)';

  const lines = ['=== 用户相关记忆 (自动检索) ==='];

  for (const e of events) {
    lines.push(`- [${e.event_type}] ${e.payload?.key}: ${JSON.stringify(e.payload?.value)}`);
  }

  return lines.join('\n');
}

function createPreUserInputHook({ memoryApi, maxMemories = 5, minRelevance = 0.1 } = {}) {
  if (!memoryApi) throw new Error('createPreUserInputHook requires memoryApi');

  return async function preUserInput(context = {}) {
    const userInput = context.userInput || '';
    const systemPrompt = context.systemPrompt || '';

    const all = await memoryApi.memory_read({});
    const scored = all.events
      .map((event) => ({ event, relevance: scoreEventRelevance(event, userInput) }))
      .filter((item) => item.relevance >= minRelevance)
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, maxMemories)
      .map((item) => item.event);

    const memoryContext = formatMemoryContext(scored);

    return {
      injectedMemories: scored,
      systemPrompt: `${systemPrompt}\n\n${memoryContext}`.trim()
    };
  };
}

module.exports = { createPreUserInputHook, scoreEventRelevance, formatMemoryContext, tokenize };
