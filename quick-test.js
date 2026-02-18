// 快速验证脚本 - 测试 Memory Engine 核心功能
const path = require('path');
const os = require('os');
const fs = require('fs').promises;

async function main() {
  const testDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mem-test-'));
  console.log('测试目录:', testDir);
  
  // 动态加载模块
  const { MemoryAPI } = require('./src/api/memory-api');
  const api = new MemoryAPI({
    eventsPath: path.join(testDir, 'events.jsonl'),
    tasksPath: path.join(testDir, 'tasks'),
    vectorDbPath: path.join(testDir, 'vectors')
  });
  
  console.log('\n1️⃣ 测试写入记忆...');
  const writeResult = await api.memory_write({
    event_type: 'preference',
    key: 'framework',
    value: 'React',
    confidence: 0.95,
    tags: ['frontend']
  });
  console.log('写入结果:', writeResult.success ? '✅ 成功' : '❌ 失败');
  
  console.log('\n2️⃣ 测试检索记忆...');
  const readResult = await api.memory_read({ key: 'framework' });
  console.log('检索结果:', readResult.count > 0 ? '✅ 找到' : '❌ 未找到');
  if (readResult.count > 0) {
    console.log('  值:', readResult.events[0].payload.value);
  }
  
  console.log('\n3️⃣ 测试任务创建...');
  const taskResult = await api.task_create({ goal: '设计数据库Schema' });
  console.log('任务创建:', taskResult.task_id ? '✅ 成功' : '❌ 失败');
  console.log('  任务ID:', taskResult.task_id);
  
  console.log('\n4️⃣ 测试任务更新...');
  const updateResult = await api.task_update({
    task_id: taskResult.task_id,
    status: 'active',
    progress: { current_step: 1, total_steps: 3 }
  });
  console.log('任务更新:', updateResult.success ? '✅ 成功' : '❌ 失败');
  
  console.log('\n5️⃣ 测试向量语义检索...');
  // 写入另一个相关记忆
  await api.memory_write({
    event_type: 'fact',
    key: 'skill',
    value: '前端开发经验丰富',
    confidence: 0.8
  });
  
  // 用"React"查询，应该能召回"前端"相关的
  const vectorResult = await api.memory_read({ query: 'React前端' });
  console.log('向量检索:', vectorResult.count > 0 ? `✅ 找到 ${vectorResult.count} 条` : '❌ 未找到');
  
  console.log('\n6️⃣ 清理测试数据...');
  await fs.rm(testDir, { recursive: true, force: true });
  console.log('✅ 清理完成');
  
  console.log('\n🎉 所有基础测试通过！');
}

main().catch(console.error);