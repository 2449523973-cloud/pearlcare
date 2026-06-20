/**
 * 意图识别 Skill
 *
 * 输入：userMessage, conversationContext?, orderContext?
 * 输出：{ intent, confidence, reason, nextAgent, riskLevel }
 *
 * 快速路径：复用 agent.js 的 extractSignals 正则匹配
 * 模型路径：消息模糊或匹配冲突时调模型分类
 */

import { BaseAgent } from './base.js';
import { validateIntent, INTENTS, RISK_LEVELS } from './schema.js';

/**
 * 与 agent.js 保持一致的信号正则（复用快速路径）
 * 返回标准 intent 名称而非 signal 标签。
 */
const INTENT_REGEX = [
  ['complaint', /投诉|维权|举报|平台介入|法律|律师|法院|工商|12315|媒体|曝光/],
  ['refund_request', /退款|退货退款|退钱|退差价|仅退款/],
  ['logistics_inquiry', /物流|快递|没收到|延迟|催发货|拒收|丢件|查件|改地址/],
  ['after_sales_issue', /坏|故障|质量|异响|漏水|不能用|不工作|破损|发错|少发|漏发|维修|保修|换货|换新|补发/],
  ['pre_sales', /推荐|适合|尺寸|功率|多少钱|有货|有没有|哪个好|功能|参数|规格|安装|配送范围/],
];

export class IntentAgent extends BaseAgent {
  /** 快速路径：正则匹配 */
  quickClassify(userMessage) {
    const hits = [];
    for (const [intent, re] of INTENT_REGEX) {
      if (re.test(userMessage)) hits.push(intent);
    }
    if (hits.length === 1) {
      const intent = hits[0];
      return {
        intent,
        confidence: 0.85,
        reason: `正则匹配: ${intent}`,
        nextAgent: intent === 'pre_sales' ? 'speech' : 'classifier',
        riskLevel: intent === 'complaint' ? 'high' : 'low',
      };
    }
    if (hits.length > 1) {
      // 多信号冲突，取第一个，降置信度
      return {
        intent: hits[0],
        confidence: 0.5,
        reason: `多信号冲突: ${hits.join(', ')}，取首信号`,
        nextAgent: 'classifier',
        riskLevel: hits.includes('complaint') ? 'high' : 'medium',
      };
    }
    // 无匹配 → 通用，走模型
    return null;
  }

  buildInstructions({ userMessage }) {
    return [
      '你是电商客服意图分类器。根据客户消息判断意图类别。',
      `意图类别: ${INTENTS.join(' | ')}`,
      `风险级别: ${RISK_LEVELS.join(' | ')}`,
      '',
      '输出纯 JSON（不要 markdown 代码块）：',
      '{"intent":"<类别>","confidence":<0-1>,"reason":"<一句话理由>","nextAgent":"<建议下一个skill>","riskLevel":"<风险级别>"}',
      '',
      '规则：',
      '- 涉及法律威胁/平台介入/媒体曝光 → riskLevel=critical, intent=complaint',
      '- 涉及退款/退货/退钱 → intent=refund_request',
      '- 涉及物流/快递/催发货 → intent=logistics_inquiry',
      '- 涉及故障/质量/破损/保修 → intent=after_sales_issue',
      '- 涉及推荐/尺寸/价格/功能咨询 → intent=pre_sales',
      '- 其余 → intent=general',
    ].join('\n');
  }

  buildInput({ userMessage, conversationContext }) {
    const parts = [];
    if (conversationContext) parts.push(`对话上下文：${conversationContext}`);
    parts.push(`客户消息：${userMessage}`);
    return parts.join('\n');
  }

  async run({ userMessage, conversationContext, orderContext }) {
    // 快速路径
    const quick = this.quickClassify(userMessage);
    if (quick && quick.confidence >= 0.8 && quick.intent !== 'general') {
      return quick;
    }
    // 模型路径
    try {
      const raw = await this.callModel({
        instructions: this.buildInstructions({ userMessage }),
        input: this.buildInput({ userMessage, conversationContext, orderContext }),
      });
      return validateIntent(raw);
    } catch {
      // 模型失败回退到快速路径（如果quick为null则给默认值）
      return quick || {
        intent: 'general',
        confidence: 0.3,
        reason: '分类模型调用失败，回退通用',
        nextAgent: 'classifier',
        riskLevel: 'low',
      };
    }
  }
}
