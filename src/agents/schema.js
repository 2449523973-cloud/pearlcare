/**
 * PearlCare 多 Agent 共享类型定义与校验
 *
 * 每个 Skill 的 input/output schema 对齐 PRD
 * "PearlCare自进化客服Agent数据结构设计" 第六节。
 */

/* ── 意图识别 ── */

/** 合法意图枚举 */
export const INTENTS = [
  'pre_sales',
  'after_sales_issue',
  'logistics_inquiry',
  'refund_request',
  'complaint',
  'general',
];

export const RISK_LEVELS = ['low', 'medium', 'high', 'critical'];

/**
 * @returns {{ intent: string, confidence: number, reason: string, nextAgent: string, riskLevel: string }}
 */
export function validateIntent(output) {
  const o = ensureObject(output);
  if (!INTENTS.includes(o.intent)) throw new Error(`无效 intent: ${o.intent}`);
  if (typeof o.confidence !== 'number' || o.confidence < 0 || o.confidence > 1) o.confidence = 0.5;
  if (!RISK_LEVELS.includes(o.riskLevel)) o.riskLevel = 'low';
  return {
    intent: o.intent,
    confidence: o.confidence,
    reason: String(o.reason || ''),
    nextAgent: String(o.nextAgent || 'classifier'),
    riskLevel: o.riskLevel,
  };
}

/* ── 问题分类 ── */

export const ISSUE_TYPES = [
  'quality_defect',
  'damaged_in_transit',
  'wrong_item',
  'missing_parts',
  'size_fit_issue',
  'description_mismatch',
  'usage_question',
  'installation_issue',
  'other',
];

/**
 * @returns {{ issueType: string, subIssue: string, riskLevel: string, missingEvidence: string[], requiredEvidence: string[] }}
 */
export function validateClassification(output) {
  const o = ensureObject(output);
  if (!ISSUE_TYPES.includes(o.issueType)) o.issueType = 'other';
  if (!RISK_LEVELS.includes(o.riskLevel)) o.riskLevel = 'low';
  return {
    issueType: o.issueType,
    subIssue: String(o.subIssue || ''),
    riskLevel: o.riskLevel,
    missingEvidence: arrayField(o.missingEvidence),
    requiredEvidence: arrayField(o.requiredEvidence),
  };
}

/* ── 方案决策 ── */

export const SOLUTIONS = [
  'guide_self_check',
  'collect_evidence',
  'warranty_repair',
  'replacement',
  'refund',
  'compensation',
  'escalate_to_human',
];

/**
 * @returns {{ recommendedSolution: string, decisionReason: string, backendSop: string[], riskWarning: string[] }}
 */
export function validateDecision(output) {
  const o = ensureObject(output);
  if (!SOLUTIONS.includes(o.recommendedSolution)) o.recommendedSolution = 'collect_evidence';
  return {
    recommendedSolution: o.recommendedSolution,
    decisionReason: String(o.decisionReason || ''),
    backendSop: arrayField(o.backendSop || o.backend_sop), // 兼容 snake_case
    riskWarning: arrayField(o.riskWarning || o.risk_warning),
  };
}

/* ── 话术生成 ── */

/**
 * @returns {{ customerReply: string, forbiddenCheck: string, alternatives: string[] }}
 */
export function validateSpeech(output) {
  const o = ensureObject(output);
  return {
    customerReply: String(o.customerReply || o.reply || ''),
    forbiddenCheck: String(o.forbiddenCheck || o.forbidden_check || ''),
    alternatives: arrayField(o.alternatives),
  };
}

/* ── Gene/Capsule 抽取 ── */

export const ASSET_TYPES = ['Gene', 'Capsule', 'EvolutionEvent', 'strategy_card'];

/**
 * @returns {{ assetType: string, title: string, reusableStrategy: string, confidence: number }}
 */
export function validateExtraction(output) {
  const o = ensureObject(output);
  if (!ASSET_TYPES.includes(o.assetType)) o.assetType = 'strategy_card';
  if (typeof o.confidence !== 'number' || o.confidence < 0 || o.confidence > 1) o.confidence = 0.7;
  return {
    assetType: o.assetType,
    title: String(o.title || ''),
    reusableStrategy: String(o.reusableStrategy || o.reusable_strategy || ''),
    confidence: o.confidence,
  };
}

/* ── 工具函数 ── */

function ensureObject(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  if (typeof v === 'string') {
    try { return JSON.parse(v); } catch { /* fall through */ }
  }
  return {};
}

function arrayField(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') {
    try {
      const parsed = JSON.parse(v);
      return Array.isArray(parsed) ? parsed : [v];
    } catch {
      return v ? [v] : [];
    }
  }
  return [];
}
