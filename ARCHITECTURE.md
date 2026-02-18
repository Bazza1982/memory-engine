# 记忆引擎 - 程序化实现架构

## 核心原则

1. **LLM零负担** - LLM只专注于思考，记忆管理完全由程序接管
2. **确定性执行** - 所有记忆操作由代码保证，不依赖LLM的"自觉性"
3. **透明注入** - 相关记忆自动注入System Prompt，LLM无感知
4. **结构化存储** - Event Sourcing模式，只追加、不修改

---

## 数据流设计

```
用户输入
    │
    ▼
┌────────────────────────────────────────────────────────┐
│ Hook: pre_user_input                                   │
│  ├─ 向量检索相关记忆 → 自动注入System Prompt            │
│  ├─ 检查活跃任务 → 注入任务状态                         │
│  └─ 更新"最后交互时间"                                  │
└────────────────────────────────────────────────────────┘
    │
    ▼
LLM处理（完全无感知记忆系统存在）
    │
    ▼
┌────────────────────────────────────────────────────────┐
│ Hook: post_response                                    │
│  ├─ 程序提取显性指令 (如"记住我喜欢React")              │
│  ├─ 程序推断隐性事件 (如用户确认偏好)                    │
│  ├─ 写入Event Store                                     │
│  └─ 更新Task State (如果处于活跃任务中)                 │
└────────────────────────────────────────────────────────┘
```

---

## 记忆提取策略（程序驱动）

### 策略1：显式指令提取

```typescript
// 正则/模式匹配，不依赖LLM
const EXPLICIT_PATTERNS = [
  {
    name: "remember_direct",
    patterns: [
      /记住[,:：]?(.*)/i,
      /记一下[,:：]?(.*)/i,
      /请记住[,:：]?(.*)/i,
      /save this[,:：]?(.*)/i,
      /remember that[,:：]?(.*)/i
    ],
    action: (match) => ({
      event_type: "explicit_memory",
      content: match[1].trim(),
      confidence: 1.0
    })
  },
  {
    name: "preference_statement",
    patterns: [
      /我(喜欢|讨厌|偏好|习惯|常用)(.*)/,
      /我(不喜欢|不爱)(.*)/,
      /我一般用(.*)/,
      /我喜欢用(.*)/
    ],
    action: (match) => ({
      event_type: "preference",
      sentiment: match[1],
      item: match[2].trim(),
      confidence: 0.9
    })
  }
];

// LLM输出后，程序立即扫描
function extractExplicitMemories(llmResponse: string): MemoryEvent[] {
  const events: MemoryEvent[] = [];
  
  for (const pattern of EXPLICIT_PATTERNS) {
    for (const regex of pattern.patterns) {
      const match = llmResponse.match(regex);
      if (match) {
        events.push(pattern.action(match));
      }
    }
  }
  
  return events;
}
```

### 策略2：隐式事件推断（轻量级规则）

```typescript
// 从对话上下文中推断，非LLM判断
const IMPLICIT_RULES = {
  // 用户确认偏好
  preference_confirmed: (userMsg, assistantMsg) => {
    return userMsg.includes("对") && 
           userMsg.includes("就") && 
           assistantMsg.includes("确认");
  },
  
  // 任务开始
  task_started: (userMsg, assistantMsg) => {
    const taskKeywords = ["帮我", "给我", "请", "能不能"];
    return taskKeywords.some(kw => userMsg.includes(kw)) &&
           assistantMsg.includes("我来");
  },
  
  // 决策点
  decision_made: (userMsg, assistantMsg) => {
    return assistantMsg.includes("选择") ||
           assistantMsg.includes("决定") ||
           assistantMsg.includes("方案");
  },
  
  // 错误解决
  error_solved: (userMsg, assistantMsg) => {
    return (userMsg.includes("错误") || userMsg.includes("问题")) &&
           (assistantMsg.includes("解决") || assistantMsg.includes("好了"));
  }
};
```

### 策略3：工具调用上下文捕获

```typescript
// 每次工具调用前后，程序自动记录
interface ToolCallContext {
  call_id: string;
  tool_name: string;
  input: any;
  output: any;
  timestamp: number;
  duration_ms: number;
  success: boolean;
  error?: string;
}

// 钩子自动触发
function onToolCall(toolCall: ToolCallContext) {
  // 自动写入事件流
  memoryEngine.append({
    event_type: "tool_call",
    timestamp: Date.now(),
    payload: {
      tool: toolCall.tool_name,
      input_summary: summarize(toolCall.input),  // 程序摘要
      output_summary: summarize(toolCall.output),
      success: toolCall.success
    }
  });
  
  // 如果处于活跃任务，更新任务进度
  if (activeTask) {
    activeTask.recordToolCall(toolCall);
  }
}
```

---

## System Prompt注入机制

### 自动检索与注入

```typescript
function buildSystemPrompt(userInput: string, basePrompt: string): string {
  // 1. 向量检索相关记忆
  const relevantMemories = vectorSearch(userInput, { limit: 5 });
  
  // 2. 检索活跃任务
  const activeTasks = getActiveTasks();
  
  // 3. 构建记忆上下文
  const memoryContext = formatMemories(relevantMemories, activeTasks);
  
  // 4. 注入到System Prompt
  return `${basePrompt}

=== 用户相关记忆 (自动检索) ===
${memoryContext}

=== 当前活跃任务 ===
${formatActiveTasks(activeTasks)}

=== 指令 ===
以上信息是程序根据用户输入自动检索的相关上下文。
请基于这些信息回答问题。如有冲突，以最新信息为准。
`;
}

// 格式化记忆
function formatMemories(memories: MemoryEvent[], tasks: TaskState[]): string {
  const sections = [];
  
  // 用户偏好
  const preferences = memories.filter(m => m.event_type === "preference");
  if (preferences.length > 0) {
    sections.push("【用户偏好】\n" + preferences.map(p => `- ${p.payload.key}: ${p.payload.value}`).join("\n"));
  }
  
  // 重要事实
  const facts = memories.filter(m => m.event_type === "fact" && m.payload.confidence > 0.8);
  if (facts.length > 0) {
    sections.push("【重要信息】\n" + facts.map(f => `- ${f.payload.key}: ${f.payload.value}`).join("\n"));
  }
  
  // 近期决策
  const decisions = memories.filter(m => m.event_type === "decision");
  if (decisions.length > 0) {
    sections.push("【近期决策】\n" + decisions.map(d => `- ${d.payload.question} → ${d.payload.choice}`).join("\n"));
  }
  
  return sections.join("\n\n");
}
```

---

## 任务状态机实现

```typescript
class TaskStateMachine {
  private tasks: Map<string, TaskState> = new Map();
  private currentTaskId: string | null = null;
  
  // 自动检测任务开始
  detectTaskStart(userInput: string, systemPrompt: string): string | null {
    const taskIndicators = [
      /帮我(.*)/,
      /给我(.*)/,
      /能不能(.*)/,
      /请(.*)/,
      /我需要(.*)/
    ];
    
    for (const pattern of taskIndicators) {
      const match = userInput.match(pattern);
      if (match) {
        return this.createTask(match[1].trim());
      }
    }
    
    return null;
  }
  
  // 创建任务
  createTask(goal: string): string {
    const taskId = generateUUID();
    const task: TaskState = {
      task_id: taskId,
      created_at: Date.now(),
      updated_at: Date.now(),
      status: "active",
      original_goal: goal,
      progress: {
        current_step: 0,
        total_steps: 0,
        steps: []
      },
      key_decisions: [],
      context_summary: "",
      pending_items: []
    };
    
    this.tasks.set(taskId, task);
    this.currentTaskId = taskId;
    
    // 持久化到文件
    this.saveTask(task);
    
    return taskId;
  }
  
  // 自动更新进度（从工具调用和对话中推断）
  updateProgress(toolCalls: ToolCallContext[], conversation: Message[]): void {
    if (!this.currentTaskId) return;
    
    const task = this.tasks.get(this.currentTaskId);
    if (!task) return;
    
    // 从工具调用推断进度
    for (const call of toolCalls) {
      if (call.success) {
        task.progress.steps.push({
          index: task.progress.steps.length,
          description: `${call.tool_name} 执行完成`,
          status: "done",
          tool_calls: [call.call_id],
          output: call.output_summary
        });
      }
    }
    
    task.progress.current_step = task.progress.steps.length;
    task.updated_at = Date.now();
    
    this.saveTask(task);
  }
  
  // 检测任务完成
  detectTaskCompletion(assistantResponse: string): boolean {
    const completionIndicators = [
      "完成了",
      "搞定了",
      "已经",
      "done",
      "completed",
      "finished"
    ];
    
    return completionIndicators.some(indicator => 
      assistantResponse.includes(indicator)
    );
  }
  
  // 归档任务
  archiveTask(taskId: string): void {
    const task = this.tasks.get(taskId);
    if (!task) return;
    
    task.status = "completed";
    task.updated_at = Date.now();
    
    // 移动到归档目录
    fs.renameSync(
      `memory/tasks/active/${taskId}.json`,
      `memory/tasks/archive/${taskId}.json`
    );
    
    this.tasks.delete(taskId);
  }
  
  private saveTask(task: TaskState): void {
    fs.writeFileSync(
      `memory/tasks/active/${task.task_id}.json`,
      JSON.stringify(task, null, 2)
    );
  }
}
```

---

## 后台压缩进程

```typescript
// 独立进程，定期运行
class MemoryCompressor {
  async run(): Promise<void> {
    const events = await this.loadAllEvents();
    
    // 规则1：删除低置信度旧事件
    const lowConfidenceOld = events.filter(e => 
      e.payload.confidence < 0.5 && 
      (Date.now() - e.timestamp) > 7 * 24 * 60 * 60 * 1000
    );
    await this.deleteEvents(lowConfidenceOld);
    
    // 规则2：合并重复偏好
    const preferences = events.filter(e => e.event_type === "preference");
    const groupedByKey = groupBy(preferences, "payload.key");
    
    for (const [key, group] of Object.entries(groupedByKey)) {
      if (group.length > 1) {
        // 保留最新，标记历史
        const latest = group.sort((a, b) => b.timestamp - a.timestamp)[0];
        latest.history = group.slice(1).map(e => e.event_id);
        await this.updateEvent(latest);
        await this.deleteEvents(group.slice(1));
      }
    }
    
    // 规则3：归档完成的老任务
    const oldCompletedTasks = await this.loadTasks({
      status: "completed",
      older_than_days: 30
    });
    
    for (const task of oldCompletedTasks) {
      await this.archiveTask(task);
    }
    
    // 规则4：更新向量索引
    await this.rebuildVectorIndex();
  }
}

// 配置为cron job或独立服务
// */30 * * * * node memory-engine/compressor.js
```

---

## 与OpenClaw的集成接口

```typescript
// OpenClaw启动时初始化
export function initializeMemoryEngine(config: MemoryConfig): MemoryEngine {
  return new MemoryEngine(config);
}

// Hook注册
export function registerHooks(engine: MemoryEngine): void {
  // 用户输入前 - 检索记忆
  onEvent("pre_user_input", async (context) => {
    const memories = await engine.retrieve(context.userInput);
    context.systemPrompt = injectMemories(context.systemPrompt, memories);
  });
  
  // 工具调用后 - 记录上下文
  onEvent("post_tool_call", async (context) => {
    engine.recordToolCall(context.toolCall);
  });
  
  // LLM响应后 - 提取记忆
  onEvent("post_response", async (context) => {
    const events = engine.extractMemories(
      context.userInput,
      context.assistantResponse
    );
    
    for (const event of events) {
      await engine.write(event);
    }
    
    // 更新任务状态
    engine.updateTaskProgress(context.toolCalls);
  });
}

// 显式API（供Skill调用）
export const memoryAPI = {
  // LLM主动调用（显式声明）
  remember: async (key: string, value: any, context?: string) => {
    return engine.write({
      event_type: "explicit",
      payload: { key, value, context, confidence: 1.0 }
    });
  },
  
  // 检索记忆
  recall: async (query: string, options?: RetrieveOptions) => {
    return engine.retrieve(query, options);
  },
  
  // 任务管理
  startTask: async (goal: string) => {
    return engine.taskManager.createTask(goal);
  },
  
  updateTask: async (taskId: string, update: TaskUpdate) => {
    return engine.taskManager.updateTask(taskId, update);
  },
  
  // 状态报告
  status: async () => {
    return {
      totalEvents: await engine.countEvents(),
      activeTasks: engine.taskManager.getActiveTasks().length,
      storageSize: await engine.getStorageSize()
    };
  }
};
```

---

## 配置示例

```yaml
# memory-engine.yaml
engine:
  storage:
    events_path: "memory/events.jsonl"
    tasks_path: "memory/tasks/"
    vector_db_path: "memory/vectors/"
  
  hooks:
    pre_user_input:
      enabled: true
      max_memories: 10
      min_relevance: 0.7
    
    post_tool_call:
      enabled: true
      record_all: true
    
    post_response:
      enabled: true
      extract_explicit: true
      extract_implicit: true
  
  retrieval:
    vector_search:
      top_k: 5
      min_score: 0.6
    keyword_search:
      enabled: true
      boost_exact_match: 2.0
  
  compression:
    enabled: true
    schedule: "*/30 * * * *"  # 每30分钟
    rules:
      - name: "delete_low_confidence_old"
        confidence_threshold: 0.5
        age_threshold_days: 7
      
      - name: "merge_duplicate_preferences"
        event_types: ["preference"]
        keep: "latest"
      
      - name: "archive_completed_tasks"
        status: "completed"
        age_threshold_days: 30
```