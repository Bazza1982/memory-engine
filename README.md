# 🧠 Memory Engine

程序驱动的确定性 Agent 记忆系统，解决 context window 爆炸问题。

## 特性

- **事件流存储** - JSONL 格式，只追加不修改
- **混合搜索** - 关键词 + 向量检索
- **任务追踪** - 跨 session 保持状态
- **CLI 工具** - 简单易用的命令行接口

## 快速开始

### 1. 检查状态
```bash
node cli.js status
```

### 2. 写入记忆
```bash
node cli.js write --type preference --key "framework" --value "React" --confidence 0.95
```

### 3. 读取记忆
```bash
node cli.js read --query "React 前端"
```

## CLI 命令

| 命令 | 说明 |
|------|------|
| `read --query "..." --limit N` | 检索记忆 |
| `write --type TYPE --key K --value V` | 写入记忆 |
| `status` | 查看状态 |
| `task-create --goal "..."` | 创建任务 |
| `task-get --id ID` | 获取任务 |
| `task-update --id ID --status S` | 更新任务 |

## 事件类型

- `preference` - 用户偏好
- `fact` - 事实信息
- `decision` - 决策记录
- `task_state` - 任务状态
- `error_learned` - 问题解决方案
- `explicit_memory` - 显式记忆指令

## 存储位置

```
workspace/memory/
├── events.jsonl      # 事件流
├── tasks/            # 任务状态
└── vector-index.json # 向量索引
```

## 当前限制

⚠️ **v1.0 是 "软 Hook" 模式：**
- 通过 SKILL.md 引导 LLM 调用 CLI
- 不是程序强制执行
- 依赖 LLM 遵守指令

## 路线图

见 [ROADMAP.md](./ROADMAP.md)

- **v2.0** - Hard Hook 集成（需要 OpenClaw Gateway 支持）
- **v2.1** - 后台压缩服务
- **v2.2** - 向量数据库集成

## 文件结构

```
memory-engine/
├── SKILL.md           # OpenClaw Skill 指令
├── ROADMAP.md         # 开发路线图
├── README.md          # 本文件
├── cli.js             # CLI 入口
├── skill.yaml         # Skill 配置
├── src/
│   ├── api/           # MemoryAPI
│   ├── hooks/         # Hook 处理器（预留）
│   ├── store/         # 存储层
│   ├── search/        # 搜索层
│   └── maintenance/   # 维护服务
├── test/              # 测试
└── examples/          # 示例
```

## License

MIT
