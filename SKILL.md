---
name: memory-engine
description: 自动记忆管理系统。每次响应前检索相关记忆，响应后提取重要信息存储。解决context window爆炸问题。
metadata: {"openclaw": {"emoji": "🧠", "requires": {"env": []}, "always": true}}
---

# 🧠 Memory Engine —— 自动记忆管理

## ⚠️ 强制执行规则

**每次收到用户消息时，按以下顺序执行：**

### 1️⃣ 响应前：检索相关记忆
```bash
node {baseDir}/cli.js read --query "用户消息关键词" --limit 5
```

### 2️⃣ 正常响应用户

### 3️⃣ 响应后：提取并存储重要信息

检测以下模式并存储：
- 用户说 "记住..." → `explicit_memory`
- 用户表达偏好 → `preference`  
- 做出决策 → `decision`
- 解决问题 → `error_learned`
- 任务完成 → `task_state`

```bash
node {baseDir}/cli.js write --type TYPE --key "KEY" --value "VALUE" --confidence 0.9
```

---

## CLI 命令

### 读取记忆
```bash
node {baseDir}/cli.js read --query "关键词" --limit 5
```

### 写入记忆
```bash
node {baseDir}/cli.js write --type preference --key "framework" --value "React" --confidence 0.95 --tags "tech,frontend"
```

Event Types: `preference`, `fact`, `decision`, `task_state`, `error_learned`, `explicit_memory`

### 查看状态
```bash
node {baseDir}/cli.js status
```

### 任务管理
```bash
# 创建任务
node {baseDir}/cli.js task-create --goal "完成数据库设计"

# 查看任务
node {baseDir}/cli.js task-get --id TASK_ID

# 更新任务
node {baseDir}/cli.js task-update --id TASK_ID --status completed
```

---

## 自动提取规则

| 用户说的话 | 类型 | 示例 |
|-----------|------|------|
| "记住..." | explicit_memory | "记住我的生日是1月28日" |
| "我喜欢/偏好..." | preference | "我喜欢用React" |
| "决定/选择..." | decision | "我们决定用方案A" |
| "问题解决了" | error_learned | 问题+解决方案 |
| "任务完成" | task_state | 任务进度 |

---

## 存储位置

记忆存储在 workspace 的 `memory/` 目录：
- `memory/events.jsonl` - 事件流
- `memory/tasks/` - 任务状态  
- `memory/vector-index.json` - 向量索引

---

## 示例

**用户：** 记住我喜欢用 TypeScript

**执行：**
1. 检索：`node {baseDir}/cli.js read --query "TypeScript"`
2. 回复："好的，记住了！"
3. 存储：`node {baseDir}/cli.js write --type preference --key "language" --value "TypeScript" --confidence 1.0 --tags "explicit,tech"`

**下次对话：**

**用户：** 帮我写个前端项目

**执行：**
1. 检索：`node {baseDir}/cli.js read --query "前端 项目"`
2. 发现偏好：TypeScript
3. 回复："用 TypeScript 给你搭建..."
