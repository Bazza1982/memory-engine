function createPostToolCallHook({ memoryApi } = {}) {
  if (!memoryApi) throw new Error('createPostToolCallHook requires memoryApi');

  return async function postToolCall(context = {}) {
    const toolCall = context.toolCall || {};

    if (!toolCall.name) return { recordedToolCall: false };

    const res = await memoryApi.memory_write({
      event_type: 'tool_call',
      source: 'programmatic',
      key: `tool:${toolCall.name}`,
      value: {
        tool_name: toolCall.name,
        success: !toolCall.error,
        duration_ms: toolCall.duration_ms ?? toolCall.duration ?? null,
        input: toolCall.input,
        output: toolCall.output,
        error: toolCall.error || null
      },
      context: context.userInput,
      confidence: 1.0,
      tags: ['tool', toolCall.name]
    });

    return { recordedToolCall: true, toolEventId: res.event_id };
  };
}

module.exports = { createPostToolCallHook };
