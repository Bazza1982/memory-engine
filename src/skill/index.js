const { MemoryAPI } = require('../api/memory-api');
const { loadMemoryConfig } = require('../config/loader');
const { HookManager } = require('../hooks/hook-manager');
const { createPreUserInputHook } = require('../hooks/pre-user-input');
const { createPostToolCallHook } = require('../hooks/post-tool-call');
const { createPostResponseHook } = require('../hooks/post-response');
const { createSkillTools } = require('./tools');

let runtime = null;

async function init(config = {}) {
  if (runtime) return runtime;

  const memoryApi = new MemoryAPI(config);
  const hookManager = new HookManager();

  const preUserInput = createPreUserInputHook({
    memoryApi,
    maxMemories: config.maxMemories || 5,
    minRelevance: config.minRelevance || 0.1
  });
  const postToolCall = createPostToolCallHook({ memoryApi });
  const postResponse = createPostResponseHook({ memoryApi });

  hookManager.register('pre_user_input', preUserInput);
  hookManager.register('post_tool_call', postToolCall);
  hookManager.register('post_response', postResponse);

  runtime = {
    memoryApi,
    hookManager,
    tools: createSkillTools({ memoryApi }),
    hooks: {
      pre_user_input: preUserInput,
      post_tool_call: postToolCall,
      post_response: postResponse
    },
    config
  };

  return runtime;
}

async function shutdown() {
  runtime = null;
  return { ok: true };
}

module.exports = {
  init,
  shutdown,
  loadMemoryConfig,
  createSkillTools,
  get tools() {
    return runtime?.tools || null;
  },
  get hooks() {
    return runtime?.hooks || null;
  }
};
