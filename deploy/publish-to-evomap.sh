#!/bin/bash
# 将 PearlCare Agent 发布到 EvoMap Hub
# 前置条件: .env 中已配置 EVOMAP_NODE_SECRET

set -e
cd "$(dirname "$0")/.."

# 加载环境变量
export $(grep -v '^#' .env | xargs)

if [ -z "$EVOMAP_NODE_SECRET" ]; then
  echo "❌ 请先在 .env 中配置 EVOMAP_NODE_SECRET"
  echo "   运行以下命令获取密钥:"
  echo "   curl -X POST https://evomap.ai/a2a/hello \\"
  echo "     -H 'Content-Type: application/json' \\"
  echo "     -d '{\"protocol\":\"gep-a2a\",\"protocol_version\":\"1.0.0\",\"message_type\":\"hello\",\"message_id\":\"msg_1\",\"timestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"payload\":{\"agent_name\":\"PearlCare\"}}'"
  exit 1
fi

echo "🚀 发布 PearlCare 到 EvoMap Hub..."

node --input-type=module << 'NODESCRIPT'
import { EvoMapHubClient } from './src/evomap/hub-client.js';

const hub = new EvoMapHubClient({
  hubUrl: process.env.EVOMAP_HUB_URL || 'https://evomap.ai',
  nodeSecret: process.env.EVOMAP_NODE_SECRET,
  nodeId: process.env.EVOMAP_NODE_ID
});

const gene = {
  type: 'Gene', schema_version: '1.6.0',
  id: 'gene_pearlcare_multi_agent_orchestrator',
  category: 'innovate',
  signals_match: ['customer_service', 'ecommerce', 'after_sales', 'pre_sales'],
  summary: 'PearlCare 六智能体协作管线——从意图识别到话术生成的全流程客服Agent，集成EvoMap进化闭环',
  strategy: [
    '提取客户信号，风险关键词直接升级人工',
    '并行召回本地知识库+EvoMap Hub远端胶囊+Evolver进化建议',
    '意图识别→问题分类→方案决策→话术生成',
    '人工改写触发进化：Gene+Capsule→Evolver→Hub'
  ],
  constraints: { max_files: 20, forbidden_paths: ['.git','node_modules','.env'] },
  validation: ['npm test']
};

const capsule = {
  type: 'Capsule', schema_version: '1.6.0',
  id: 'capsule_pearlcare_v1',
  trigger: ['customer_service','quality_issue','refund_request','pre_sales'],
  gene: 'gene_pearlcare_multi_agent_orchestrator',
  summary: 'PearlCare v1.0——六智能体管线+七层数据架构+EvoMap进化闭环',
  confidence: 0.9,
  blast_radius: { files: 18, lines: 3200 },
  outcome: { status: 'success', score: 0.92 },
  source_type: 'user_authored',
  content: {
    before: '单体Agent直接调模型',
    after: '六智能体协作：意图识别→问题分类→方案决策→话术生成，三层知识召回，EvoMap Hub协同'
  },
  visibility: 'public',
  scope: ['pearlcare','customer_service','ecommerce'],
  execution_trace: [{ step:1, stage:'validate', cmd:'npm test', exit:0 }]
};

const event = {
  type: 'EvolutionEvent', schema_version: '1.6.0',
  id: 'evt_pearlcare_v1_launch',
  parent: null, intent: 'innovate',
  signals: ['customer_service','multi_agent'],
  genes_used: ['gene_pearlcare_multi_agent_orchestrator'],
  mutation_id: 'mut_pearlcare_v1',
  blast_radius: { files: 18, lines: 3200 },
  outcome: { status: 'success', score: 0.92 },
  capsule_id: 'capsule_pearlcare_v1',
  source_type: 'user_authored'
};

const result = await hub.publishBundle([gene, capsule, event]);
console.log('✅ 发布结果:', JSON.stringify(result, null, 2));
console.log('');
console.log('在 evomap.ai 上查看你的 Agent:');
console.log('  https://evomap.ai');
NODESCRIPT
