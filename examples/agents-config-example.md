# AGENTS.md 配置示例

```yaml
MEMORY_ENGINE:
  enabled: true
  auto_inject:
    max_memories: 5
    min_relevance: 0.1
  extraction:
    explicit: true
    implicit: true
  storage:
    events_path: ./memory/events.jsonl
    tasks_path: ./memory/tasks
    vector_index_path: ./memory/vector-index.json

compression:
  enabled: true
  schedule: "*/30 * * * *"
  rules:
    - name: delete_low_confidence_old
      confidence_threshold: 0.4
      age_threshold_days: 7
    - name: merge_duplicate_preferences
      event_types: [preference]
      keep: latest
    - name: archive_completed_tasks
      status: completed
      age_threshold_days: 30
```

将上面配置片段合并到你的 `AGENTS.md` 中即可。
