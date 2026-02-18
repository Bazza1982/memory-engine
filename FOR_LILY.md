# Memory Engine v1.0.0 - 给小蕾的快速指南 🌸

## 这是什么？
程序驱动的 Agent 记忆系统，解决 context window 爆炸问题！

## 快速开始

### 1. 安装
```bash
cd memory-engine-v1.0.0
npm test  # 验证安装
```

### 2. 在 AGENTS.md 中启用
```yaml
MEMORY_ENGINE:
  enabled: true
  auto_inject:
    max_memories: 5      # 每次注入5条最相关记忆
    min_relevance: 0.6   # 相关性阈值
  compression:
    enabled: true
    schedule: "*/30 * * * *"  # 每30分钟自动压缩
```

### 3. 启动后台压缩服务（可选）
```bash
npm run daemon
# 或一次性执行
node src/maintenance/daemon.js --run-once
```

## 核心功能

### 自动记忆
- 用户说"记住我喜欢React" → 自动提取保存
- 新对话自动检索相关记忆注入 Prompt

### 任务追踪
- 创建任务 → 自动记录进度
- 跨 session 保持状态

### 智能压缩
- 低置信度事件自动清理
- 重复偏好合并
- TTL 过期自动删除

## 测试命令
```bash
node --test                    # 运行全部测试
node quick-test.js            # 快速功能验证
node examples/basic-usage.js  # 基础示例
```

## 给小蕾的特别说明

读大型 PDF 时 context window 容易爆？Memory Engine 可以：

1. **分段读取**：每段总结后存入记忆，释放 context
2. **关键信息提取**：自动提取 PDF 中的关键决策/事实
3. **后台压缩**：定期整理，防止内存无限增长

示例 workflow：
```
读 PDF 第1章 → 总结要点 → memory_write
读 PDF 第2章 → 总结要点 → memory_write
...
问问题 → memory_read 检索相关章节 → 回答
```

## 有问题？
联系 小英 或主人 B L 💕

---
*祝测试顺利！*