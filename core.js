/**
 * 记忆引擎核心实现 - Node.js
 * 完全程序化驱动，LLM零负担
 */

const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

class MemoryEngine {
  constructor(config) {
    this.config = {
      eventsPath: config.eventsPath || './memory/events.jsonl',
      tasksPath: config.tasksPath || './memory/tasks/',
      vectorDbPath: config.vectorDbPath || './memory/vectors/',
      maxMemoriesToInject: config.maxMemoriesToInject || 5,
      minRelevanceScore: config.minRelevanceScore || 0.7,
      ...config
    };
    
    this.taskManager = new TaskStateManager(this.config.tasksPath);
    this.eventStore = new EventStore(this.config.eventsPath);
    this.vectorIndex = new SimpleVectorIndex(this.config.vectorDbPath);
  }

  /**
   * Hook: 用户输入前 - 检索并注入记忆
   * 这是程序自动调用的，LLM无感知
   */
  async onPreUserInput(userInput, baseSystemPrompt) {
    // 1. 向量检索相关记忆
    const relevantMemories = await this.retrieveRelevant(userInput);
    
    // 2. 获取活跃任务
    const activeTasks = await this.taskManager.getActiveTasks();
    
    // 3. 构建记忆上下文
    const memoryContext = this.formatMemoryContext(relevantMemories, activeTasks);
    
    // 4. 注入到System Prompt
    const enhancedPrompt = `${baseSystemPrompt}\n\n${memoryContext}`;
    
    return {
      systemPrompt: enhancedPrompt,
      injectedMemories: relevantMemories,
      activeTasks
    };
  }

  /**
   * Hook: 工具调用后 - 记录上下文
   * 程序自动调用
   */
  async onPostToolCall(toolCall) {
    // 记录工具调用事件
    await this.eventStore.append({
      event_type: 'tool_call',
      timestamp: Date.now(),
      payload: {
        tool_name: toolCall.name,
        input_summary: this.summarizeObject(toolCall.input, 100),
        output_summary: this.summarizeObject(toolCall.output, 100),
        success: !toolCall.error,
        duration_ms: toolCall.duration
      },
      confidence: 1.0
    });
    
    // 更新当前任务状态
    await this.taskManager.recordToolCall(toolCall);
  }

  /**
   * Hook: LLM响应后 - 提取记忆
   * 程序自动分析，不依赖LLM配合
   */
  async onPostResponse(userInput, assistantResponse, toolCalls) {
    const events = [];
    
    // 1. 提取显式记忆指令（如"记住..."）
    const explicitEvents = this.extractExplicitMemories(userInput, assistantResponse);
    events.push(...explicitEvents);
    
    // 2. 推断隐式事件
    const implicitEvents = this.inferImplicitEvents(userInput, assistantResponse, toolCalls);
    events.push(...implicitEvents);
    
    // 3. 写入存储
    for (const event of events) {
      await this.writeEvent(event);
    }
    
    // 4. 更新任务进度
    await this.taskManager.updateProgress(userInput, assistantResponse, toolCalls);
    
    // 5. 检测任务完成
    if (this.detectTaskCompletion(assistantResponse)) {
      await this.taskManager.completeCurrentTask();
    }
    
    return { extractedEvents: events };
  }

  // ... (更多实现细节)
}

module.exports = { MemoryEngine };