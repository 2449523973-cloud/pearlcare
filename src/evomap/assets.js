import { SCHEMA_VERSION, computeAssetId, verifyAssetId } from '@evomap/gep-sdk';

const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '_').replace(/^_|_$/g, '').slice(0, 48) || 'feedback';

function seal(asset) {
  asset.asset_id = computeAssetId(asset);
  if (!verifyAssetId(asset)) throw new Error(`GEP asset_id 校验失败：${asset.id}`);
  return asset;
}

export function buildEvolutionBundle({ turn, humanRewrite, score = 1, tags = [], weakness = '人工改写' }) {
  if (!turn?.id || !turn?.userMessage || !turn?.answer) throw new Error('反馈对应的 turn 不完整。');
  if (!humanRewrite?.trim()) throw new Error('humanRewrite 不能为空。');
  const timestamp = new Date().toISOString();
  const base = slug(tags[0] || weakness);
  const gene = seal({
    type: 'Gene', schema_version: SCHEMA_VERSION, id: `gene_pearlcare_${base}_${turn.id.slice(-8)}`,
    category: score >= 0.8 ? 'optimize' : 'repair',
    signals_match: [...new Set(tags.length ? tags : ['human_rewrite'])],
    preconditions: ['存在相似客服场景', '业务规则与订单上下文已完成校验'],
    strategy: [
      `识别并避免原回复弱点：${weakness}`,
      '先依据 Rules 与 SOP 确认承诺边界，再组织客户可见话术',
      `优先复用经人工确认的表达：${humanRewrite.trim().slice(0, 500)}`,
    ],
    constraints: { max_files: 20, forbidden_paths: ['.git', 'node_modules', '.env'] },
    validation: ['node --test test/'],
    summary: `由 PearlCare 人工改写反馈提炼：${weakness}`,
  });
  const capsule = seal({
    type: 'Capsule', schema_version: SCHEMA_VERSION, id: `capsule_pearlcare_${base}_${turn.id.slice(-8)}`,
    trigger: [...new Set(tags.length ? tags : ['human_rewrite'])], gene: gene.asset_id,
    summary: `客户问题：${turn.userMessage.slice(0, 300)}\n人工确认回复：${humanRewrite.trim().slice(0, 1000)}`,
    confidence: Math.max(0, Math.min(1, Number(score))), blast_radius: { files: 0, lines: 0 },
    outcome: { status: score >= 0.6 ? 'success' : 'failed', score: Math.max(0, Math.min(1, Number(score))) },
    source_type: 'user_authored', content: { before: turn.answer, after: humanRewrite.trim(), weakness, tags },
    trigger_context: { prompt: turn.userMessage.slice(0, 2000), context_signals: tags, session_id: turn.conversationId, agent_model: turn.model || 'unknown' },
    visibility: 'private', scope: ['pearlcare', 'customer_service'], cost_tier: 'cheap',
  });
  const event = seal({
    type: 'EvolutionEvent', schema_version: SCHEMA_VERSION, id: `event_${turn.id}`, parent: '',
    intent: score >= 0.8 ? 'optimize' : 'repair', signals: tags, genes_used: [gene.asset_id],
    mutation_id: `mutation_${turn.id}`, blast_radius: { files: 0, lines: 0 },
    outcome: capsule.outcome, capsule_id: capsule.asset_id, source_type: 'user_authored', reused_asset_id: '',
    env_fingerprint: {}, validation_report_id: '',
    meta: { timestamp, before: turn.answer, after: humanRewrite.trim(), weakness },
    trigger_context: capsule.trigger_context,
  });
  return { gene, capsule, event };
}
