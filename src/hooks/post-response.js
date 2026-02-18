function extractExplicitMemories(userInput = '', assistantResponse = '') {
  const text = `${userInput}\n${assistantResponse}`;
  const events = [];

  const explicitRule = /记住[：:]?\s*(.+?)(?:$|[\n。！？])/i;
  const preferenceRule = /我(喜欢|偏好|习惯)([^，。\n]+)/;

  const explicitMatch = text.match(explicitRule);
  if (explicitMatch && explicitMatch[1]?.trim()) {
    events.push({
      event_type: 'explicit_memory',
      key: 'note',
      value: explicitMatch[1].trim(),
      confidence: 1.0,
      tags: ['explicit']
    });
  }

  const preferenceMatch = text.match(preferenceRule);
  if (preferenceMatch) {
    events.push({
      event_type: 'preference',
      key: 'preference',
      value: {
        sentiment: preferenceMatch[1],
        item: preferenceMatch[2].trim()
      },
      confidence: 0.95,
      tags: ['explicit', 'preference']
    });
  }

  return events;
}

function inferImplicitEvents(userInput = '', assistantResponse = '', context = {}) {
  const events = [];

  if (/(选择|决定|方案)/.test(assistantResponse)) {
    events.push({
      event_type: 'decision',
      key: 'recent_decision',
      value: assistantResponse.slice(0, 160),
      confidence: 0.75,
      tags: ['implicit', 'decision']
    });
  }

  if (/(完成了|搞定了)/.test(assistantResponse)) {
    events.push({
      event_type: 'task_state',
      key: 'task_progress',
      value: {
        task_id: context.task_id || null,
        status: 'completed',
        summary: assistantResponse.slice(0, 160)
      },
      confidence: 0.8,
      tags: ['implicit', 'task']
    });
  }

  if (/(错误|问题)/.test(userInput) && /(解决|修复|好了)/.test(assistantResponse)) {
    events.push({
      event_type: 'error_learned',
      key: 'resolved_issue',
      value: {
        issue: userInput.slice(0, 120),
        solution: assistantResponse.slice(0, 160)
      },
      confidence: 0.8,
      tags: ['implicit', 'error']
    });
  }

  return events;
}

function dedupeEvents(events = []) {
  const seen = new Set();
  return events.filter((e) => {
    const k = `${e.event_type}|${e.key}|${JSON.stringify(e.value)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function createPostResponseHook({ memoryApi } = {}) {
  if (!memoryApi) throw new Error('createPostResponseHook requires memoryApi');

  return async function postResponse(context = {}) {
    const userInput = context.userInput || '';
    const assistantResponse = context.assistantResponse || '';

    const explicit = extractExplicitMemories(userInput, assistantResponse);
    const implicit = inferImplicitEvents(userInput, assistantResponse, context);
    const events = dedupeEvents([...explicit, ...implicit]);

    const written = [];
    for (const event of events) {
      const res = await memoryApi.memory_write({
        event_type: event.event_type,
        source: event.source || 'programmatic',
        key: event.key,
        value: event.value,
        context: `${userInput}\n${assistantResponse}`.trim(),
        confidence: event.confidence,
        tags: event.tags || []
      });
      written.push(res.event_id);
    }

    return { extractedEvents: events, writtenEventIds: written };
  };
}

module.exports = {
  createPostResponseHook,
  extractExplicitMemories,
  inferImplicitEvents,
  dedupeEvents
};
