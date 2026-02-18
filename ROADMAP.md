# Memory Engine 开发路线图

## 当前状态：v1.0.0 (Soft Hook)

✅ **已完成：**
- EventStore (JSONL 事件流存储)
- VectorIndex (向量索引)
- HybridSearch (混合搜索)
- TaskStore (任务状态管理)
- CLI 工具 (read/write/status/task-*)
- SKILL.md 指令引导

⚠️ **限制：**
- 软 Hook 模式，依赖 LLM 遵守 SKILL.md 指令
- 不是程序强制执行，可能被跳过

---

## Milestone 1: Hard Hook 集成 (v2.0.0)

### 目标
实现程序级自动拦截，LLM 零负担，100% 可靠。

### 设计要求

#### 1. OpenClaw Gateway 需要新增的 Hook 事件

```typescript
// 新增事件类型
type MessageHookEventType = 
  | "message:pre_user_input"   // 用户消息到达后，发送给 LLM 前
  | "message:post_response"    // LLM 响应后，发送给用户前
  | "message:pre_tool_call"    // 工具调用前
  | "message:post_tool_call";  // 工具调用后

interface MessageHookEvent {
  type: MessageHookEventType;
  sessionKey: string;
  agentId: string;
  
  // 消息内容
  userInput?: string;           // pre_user_input 时可用
  assistantResponse?: string;   // post_response 时可用
  toolCall?: {                  // tool_call 事件时可用
    name: string;
    input: Record<string, unknown>;
    output?: unknown;
  };
  
  // Hook 可以修改的内容
  systemPromptInjection?: string;  // 注入到 system prompt
  
  timestamp: Date;
}
```

#### 2. Hook 注册机制

```typescript
// 在 plugin-sdk 中暴露
export function registerMessageHook(
  eventType: MessageHookEventType,
  handler: (event: MessageHookEvent) => Promise<MessageHookEvent | void>
): void;

// Memory Engine 使用示例
registerMessageHook("message:pre_user_input", async (event) => {
  // 检索相关记忆
  const memories = await memoryApi.memory_read({ query: event.userInput });
  
  // 注入到 system prompt
  return {
    ...event,
    systemPromptInjection: formatMemoryContext(memories)
  };
});

registerMessageHook("message:post_response", async (event) => {
  // 提取并存储记忆
  const extracted = extractMemories(event.userInput, event.assistantResponse);
  for (const mem of extracted) {
    await memoryApi.memory_write(mem);
  }
});
```

#### 3. Gateway 集成点

需要在 OpenClaw Gateway 的以下位置插入 Hook 触发：

```
src/gateway/
├── sessions/
│   └── agent-runner.ts (或类似文件)
│       ├── 接收用户消息后 → triggerHook("message:pre_user_input")
│       ├── 调用 LLM API 前 → 注入 systemPromptInjection
│       ├── 收到 LLM 响应后 → triggerHook("message:post_response")
│       └── 工具调用前后 → triggerHook("message:pre/post_tool_call")
```

#### 4. 配置方式

```json
// openclaw.json
{
  "plugins": {
    "entries": {
      "memory-engine": {
        "enabled": true,
        "hooks": {
          "pre_user_input": true,
          "post_response": true,
          "post_tool_call": true
        },
        "config": {
          "maxMemories": 5,
          "minRelevance": 0.6,
          "autoExtract": true
        }
      }
    }
  }
}
```

### 技术挑战

1. **性能影响**
   - Hook 执行增加延迟
   - 需要异步非阻塞设计
   - 考虑缓存热点记忆

2. **错误隔离**
   - Hook 失败不应阻断主流程
   - 需要 try-catch 包裹
   - 错误日志记录

3. **向后兼容**
   - 没有启用 Memory Engine 的 agent 不受影响
   - Hook 机制应该是可选的

### 实现步骤

1. [ ] Fork OpenClaw 或提交 PR
2. [ ] 在 Gateway 添加 MessageHookEvent 类型
3. [ ] 在 agent-runner 中插入 Hook 触发点
4. [ ] 在 plugin-sdk 中暴露 registerMessageHook
5. [ ] Memory Engine 注册为 Hook 处理器
6. [ ] 测试 & 文档

---

## Milestone 2: 后台压缩服务 (v2.1.0)

### 目标
自动清理低价值记忆，防止存储无限增长。

### 功能
- [ ] TTL 过期自动删除
- [ ] 低置信度事件清理
- [ ] 重复事件合并
- [ ] 冷数据归档

### 实现
- 独立 Node.js 服务或 OpenClaw cron job
- 可配置清理策略

---

## Milestone 3: 向量数据库集成 (v2.2.0)

### 目标
支持大规模记忆存储和高效检索。

### 选项
- LanceDB (本地，已有 extension)
- Qdrant (自托管)
- Pinecone (云服务)

---

## 贡献指南

1. 讨论设计 → GitHub Issues
2. 实现 → Fork + PR
3. 测试 → 本地验证
4. 文档 → 更新 README

---

## 联系

- 项目维护：OpenClaw Team
- 设计文档：本文件
- 问题反馈：GitHub Issues
