/**
 * 售后问题分类 Skill
 *
 * 输入：userMessage, productCategory?, orderStatus?, signals
 * 输出：{ issueType, subIssue, riskLevel, missingEvidence, requiredEvidence }
 */

import { BaseAgent } from './base.js';
import { validateClassification, ISSUE_TYPES, RISK_LEVELS } from './schema.js';

export class ClassifierAgent extends BaseAgent {
  buildInstructions({ signals, knowledgeContext }) {
    return [
      '你是家电售后问题分类专家。根据客户描述判断问题类型、风险、需要什么证据。',
      `问题类别: ${ISSUE_TYPES.join(' | ')}`,
      `风险级别: ${RISK_LEVELS.join(' | ')}`,
      '',
      knowledgeContext ? `领域知识参考：\n${knowledgeContext}` : '',
      '',
      '输出纯 JSON（不要 markdown 代码块）：',
      '{',
      '  "issueType": "<类别>",',
      '  "subIssue": "<子问题描述>",',
      '  "riskLevel": "<风险级别>",',
      '  "missingEvidence": ["缺什么证据"],',
      '  "requiredEvidence": ["需要什么证据"]',
      '}',
      '',
      '关键指引：',
      '- 无法判断问题性质 → missingEvidence 至少包含 "视频"',
      '- 涉及安全/漏电/起火 → riskLevel=high',
      '- 描述不清晰 → riskLevel=medium，追问细节',
      '- 已有明确证据(照片/视频/订单号) → riskLevel=low',
    ].filter(Boolean).join('\n');
  }

  buildInput({ userMessage, productCategory, orderStatus, signals }) {
    return [
      `本轮信号: ${(signals || []).join(', ')}`,
      productCategory ? `商品类目: ${productCategory}` : '',
      orderStatus ? `订单状态: ${orderStatus}` : '',
      `客户消息: ${userMessage}`,
    ].filter(Boolean).join('\n');
  }

  async run({ userMessage, productCategory, orderStatus, signals }) {
    // 从知识库检索相关售后问题知识
    let knowledgeContext = '';
    if (this.knowledgeBase) {
      try {
        await this.knowledgeBase.ensureLoaded();
        const results = this.knowledgeBase.retrieve({ signals: signals || [], maxItems: 3 });
        knowledgeContext = this.knowledgeBase.formatResults(results, 1500);
      } catch { /* 知识不可用则跳过 */ }
    }

    try {
      const raw = await this.callModel({
        instructions: this.buildInstructions({ signals, knowledgeContext }),
        input: this.buildInput({ userMessage, productCategory, orderStatus, signals }),
      });
      return validateClassification(raw);
    } catch (err) {
      // 回退：推断基本分类
      const msg = userMessage || '';
      let issueType = 'other';
      if (/坏|故障|不工作|不好使|异响|漏水/.test(msg)) issueType = 'quality_defect';
      else if (/破损|碎了|裂了|压坏/.test(msg)) issueType = 'damaged_in_transit';
      else if (/发错|不是.*买的|跟.*不一样/.test(msg)) issueType = 'wrong_item';
      else if (/少|漏|缺/.test(msg)) issueType = 'missing_parts';
      else if (/安装|怎么装|不会装/.test(msg)) issueType = 'installation_issue';
      else if (/怎么用|不会用|说明书/.test(msg)) issueType = 'usage_question';
      else if (/大了|小了|不合适|尺寸/.test(msg)) issueType = 'size_fit_issue';

      return {
        issueType,
        subIssue: '',
        riskLevel: 'medium',
        missingEvidence: ['视频', '订单号'],
        requiredEvidence: ['视频', '订单号', '型号'],
      };
    }
  }
}
