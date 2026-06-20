/**
 * 售后方案决策 Skill
 *
 * 输入：issueType, subIssue, evidenceStatus, machineUsable, timeRisk, costBoundary
 * 输出：{ recommendedSolution, decisionReason, backendSop, riskWarning }
 *
 * 偏规则化：优先用知识库检索 + 规则推导；
 * 仅在复杂边缘情况调模型。
 */

import { BaseAgent } from './base.js';
import { validateDecision, SOLUTIONS } from './schema.js';

/**
 * 基于规则的快速决策表
 * key: issueType, value: { 有证据方案, 无证据方案, SOP, 风险提示 }
 */
const RULE_TABLE = {
  quality_defect: {
    withEvidence: 'warranty_repair',
    withoutEvidence: 'collect_evidence',
    sop: ['保修登记：下单日期、订单编号、型号、客户信息、保修原因'],
    warning: ['不得直接承诺换货', '不得过早否定客户', '需师傅上门确认后再定方案'],
  },
  damaged_in_transit: {
    withEvidence: 'replacement',
    withoutEvidence: 'collect_evidence',
    sop: ['核实破损照片', '联系物流确认', '补发或退款'],
    warning: ['不得直接退款', '需确认物流责任'],
  },
  wrong_item: {
    withEvidence: 'replacement',
    withoutEvidence: 'collect_evidence',
    sop: ['核对发错商品信息', '安排换货或退货退款'],
    warning: ['不得让客户承担退货运费'],
  },
  missing_parts: {
    withEvidence: 'replacement',
    withoutEvidence: 'collect_evidence',
    sop: ['核实漏发配件', '安排补发'],
    warning: ['不得推卸责任给客户'],
  },
  size_fit_issue: {
    withEvidence: 'guide_self_check',
    withoutEvidence: 'guide_self_check',
    sop: ['确认退换货条件', '指导测量方法'],
    warning: ['避免直接说"是你买错了"', '强调7天无理由政策范围'],
  },
  description_mismatch: {
    withEvidence: 'refund',
    withoutEvidence: 'collect_evidence',
    sop: ['核实描述不符点', '协商补偿或退换'],
    warning: ['不得否认客户主张', '需以证据为准'],
  },
  usage_question: {
    withEvidence: 'guide_self_check',
    withoutEvidence: 'guide_self_check',
    sop: ['提供使用指南', '远程视频指导'],
    warning: ['不要假设客户不会用', '耐心引导'],
  },
  installation_issue: {
    withEvidence: 'guide_self_check',
    withoutEvidence: 'collect_evidence',
    sop: ['提供安装指导', '确认安装条件', '安排上门安装'],
    warning: ['不要推卸安装责任', '不要假设客户自己会装'],
  },
};

const DEFAULT_RULE = {
  withEvidence: 'collect_evidence',
  withoutEvidence: 'collect_evidence',
  sop: ['核实问题详情', '收集证据材料'],
  warning: ['信息不足，不要做出承诺', '先了解再处理'],
};

export class DecisionAgent extends BaseAgent {
  /**
   * 规则决策路径：根据 issueType + evidenceStatus 直接查表
   */
  ruleDecision({ issueType, evidenceStatus }) {
    const rule = RULE_TABLE[issueType] || DEFAULT_RULE;
    const hasEvidence = evidenceStatus === 'complete' || evidenceStatus === 'partial';
    return {
      recommendedSolution: hasEvidence ? rule.withEvidence : rule.withoutEvidence,
      decisionReason: hasEvidence
        ? `已有证据，可直接推进 ${rule.withEvidence}`
        : `证据不足，先收集再决策`,
      backendSop: rule.sop,
      riskWarning: rule.warning,
    };
  }

  buildInstructions({ issueType, subIssue, evidenceStatus, machineUsable, timeRisk, knowledgeContext }) {
    return [
      '你是家电售后方案决策专家。根据问题分类和证据状态推荐处理方案。',
      `可选方案: ${SOLUTIONS.join(' | ')}`,
      '',
      knowledgeContext ? `知识参考：\n${knowledgeContext}` : '',
      '',
      '输出纯 JSON（不要 markdown 代码块）：',
      '{',
      '  "recommendedSolution": "<方案>",',
      '  "decisionReason": "<决策理由>",',
      '  "backendSop": ["后台操作步骤"],',
      '  "riskWarning": ["风险提示"]',
      '}',
      '',
      '方案选择指引：',
      '- guide_self_check: 客户可自行排查（安装/使用问题）',
      '- collect_evidence: 信息不足，先收集证据',
      '- warranty_repair: 需走保修流程',
      '- replacement: 换货/补发',
      '- refund: 退货退款',
      '- compensation: 补偿/部分退款',
      '- escalate_to_human: 转人工（法律风险/高赔付/情绪失控）',
    ].filter(Boolean).join('\n');
  }

  buildInput({ issueType, subIssue, evidenceStatus, machineUsable, timeRisk, costBoundary }) {
    return [
      `问题类型: ${issueType}`,
      subIssue ? `子问题: ${subIssue}` : '',
      `证据状态: ${evidenceStatus || 'unknown'}`,
      `机器可用: ${machineUsable ?? 'unknown'}`,
      `时效风险: ${timeRisk || 'normal'}`,
      costBoundary ? `补偿上限(元): ${costBoundary}` : '',
    ].filter(Boolean).join('\n');
  }

  async run({ issueType, subIssue, evidenceStatus, machineUsable, timeRisk, costBoundary }) {
    // 简单场景走规则（不使用模型）
    const simpleTypes = [
      'usage_question', 'installation_issue', 'size_fit_issue',
      'missing_parts', 'wrong_item', 'damaged_in_transit',
    ];
    if (simpleTypes.includes(issueType) && evidenceStatus !== 'contested') {
      return this.ruleDecision({ issueType, evidenceStatus });
    }

    // 复杂场景（quality_defect、contested 证据、高风险）走模型
    let knowledgeContext = '';
    if (this.knowledgeBase) {
      try {
        await this.knowledgeBase.ensureLoaded();
        const results = this.knowledgeBase.retrieve({
          signals: [issueType, 'warranty', 'refund_request'].filter(Boolean),
          maxItems: 3,
        });
        knowledgeContext = this.knowledgeBase.formatResults(results, 1200);
      } catch { /* 跳过 */ }
    }

    try {
      const raw = await this.callModel({
        instructions: this.buildInstructions({ issueType, subIssue, evidenceStatus, machineUsable, timeRisk, knowledgeContext }),
        input: this.buildInput({ issueType, subIssue, evidenceStatus, machineUsable, timeRisk, costBoundary }),
      });
      return validateDecision(raw);
    } catch {
      // 回退到规则
      return this.ruleDecision({ issueType, evidenceStatus });
    }
  }
}
