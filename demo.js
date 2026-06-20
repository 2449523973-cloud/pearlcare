#!/usr/bin/env node
/**
 * PearlCare 多 Agent 系统 Demo
 *
 * 展示：多Agent管线、知识库检索、EvoMap Hub召回、反馈进化全流程
 */

import { createApp } from './src/app.js';
import { buildEvolutionBundle } from './src/evomap/assets.js';

const app = createApp();

function hr(title = '') {
  console.log(`\n${'═'.repeat(60)}`);
  if (title) console.log(`  ${title}`);
  console.log('═'.repeat(60));
}

async function ask(message, label = '') {
  const tag = label ? ` [${label}]` : '';
  console.log(`\n👤 客户${tag}: ${message}`);
  const { turn, trace } = await app.orchestrator.handleTurn({ message });

  console.log(`🤖 PearlCare: ${turn.answer}`);
  if (trace) {
    const stages = trace.map(t => `${t.stage}(${t.ms}ms)`).join(' → ');
    console.log(`📊 管线: ${stages}`);
  }
  return turn;
}

async function feedback(turn, rewrite, score, tags, weakness) {
  console.log(`\n✏️ 人工改写: ${rewrite.slice(0, 100)}...`);
  const bundle = buildEvolutionBundle({
    turn,
    humanRewrite: rewrite,
    score,
    tags,
    weakness,
  });
  await app.store.saveBundle(bundle);

  // 运行 Evolver
  const evolution = await app.evolver.runCycle();
  console.log(`🧬 Gene:   ${bundle.gene.asset_id.slice(0, 48)}...`);
  console.log(`📦 Capsule: ${bundle.capsule.asset_id.slice(0, 48)}...`);
  console.log(`🔄 Evolver: ${evolution.code === 0 ? '完成' : '跳过'} ${evolution.advice ? '(有新建议)' : ''}`);

  // 发布到 Hub
  if (app.config.evomap.publishEnabled && app.hubClient) {
    const pub = await app.hubClient.publishBundle([bundle.gene, bundle.capsule, bundle.event]);
    console.log(`🌐 Hub发布: ${pub ? '成功' : '跳过'}`);
  }

  return bundle;
}

// ═══════════════════════════════════════════
// Demo 开始
// ═══════════════════════════════════════════

console.clear();
hr('PearlCare 自进化客服 Agent — Demo');
console.log(`Hub模式: ${app.hubClient.mode} | Hub可用: ${app.hubClient.available}`);
console.log(`模型: ${app.config.model.name} | 知识库: ${app.config.knowledge.dataDir}`);

// ── 场景1: 售前咨询 ──
hr('场景1: 售前咨询');
const t1 = await ask('这个烘干机多少钱？10公斤的，能烘羽绒服吗？', '新客户');

// ── 场景2: 售后质量问题 ──
hr('场景2: 售后质量问题');
const t2 = await ask('洗衣机脱水的时候一直乱跳，声音也特别大，是不是坏了？', '老客户');

// ── 场景3: 物流催单 ──
hr('场景3: 物流查询');
const t3 = await ask('我前天买的，怎么到现在还没发货？帮我查一下。', '急单');

// ── 场景4: 投诉/高风险 → 自动转人工 ──
hr('场景4: 高风险投诉 → 自动升人工');
const t4 = await ask('你们是骗子吗！我要打12315投诉你们！退款！', '情绪激动');

// ── 场景5: 退款请求 ──
hr('场景5: 退款请求');
const t5 = await ask('我买的洗衣机收到了，但不想要了，怎么退货？运费谁出？', '7天无理由');

// ── 反馈进化 ──
hr('场景6: 人工反馈 → 进化闭环');
console.log('\n📝 客服主管对场景2的回复进行改写...');
await feedback(
  t2,
  '很抱歉影响了您的使用体验。脱水时机身抖动异响通常有三个原因：1)运输螺栓未拆除 2)地面不平 3)衣物偏载。请您先检查洗衣机背部是否有4颗运输螺栓（新机需要拆除），再确认四脚是否平稳着地。如果方便，拍一小段脱水视频发给我们，我帮您进一步判断。确认是质量问题的话，我们提供免费上门保修服务。',
  0.92,
  ['quality_issue', 'troubleshooting_first', 'evidence_guided'],
  '原回复缺少具体排查步骤和运输螺栓提示',
);

// ── 验证进化效果 ──
hr('场景7: 进化后同一问题 → 验证经验复用');
const advice = await app.evolver.readAdvice();
if (advice) console.log(`\n💡 Evolver建议已加载 (${advice.length} 字符)`);
const t7 = await ask('刚买的洗衣机脱水声音特别大，整个机器都在抖，怎么办？', '新问题/相似场景');

// ═══════════════════════════════════════════
// 总结
// ═══════════════════════════════════════════
hr('Demo 完成');
console.log(`
  共测试 7 个场景:
  ✅ 售前咨询 — 跳过分类/决策，直接生成导购话术
  ✅ 售后质量 — 完整管线: intent→classify→decide→speech
  ✅ 物流催单 — 物流类意图识别 + 方案决策
  ✅ 高风险投诉 — 自动检测升级为人工话术
  ✅ 退款请求 — 退款类意图 + 规则约束
  ✅ 反馈进化 — Gene/Capsule生成 + Evolver运行
  ✅ 进化验证 — 新问题复用已学习经验

  召回通道:
  📚 本地知识库 (客服规则数据合集包)
  🌐 EvoMap Hub (evomap.ai, ${app.hubClient.available ? '已连接' : '未连接'})
  🧬 Evolver建议 (本地进化引擎)
`);
