/**
 * 客服话术生成 Skill
 *
 * 输入：userMessage, decision, signals, knowledgeResults, recalledAssets, evolAdvice, tone?
 * 输出：{ customerReply, forbiddenCheck, alternatives }
 *
 * 这是话术生成的核心模型调用——重组了原 agent.js 的 instructions 构建逻辑。
 */

import { BaseAgent } from './base.js';
import { validateSpeech } from './schema.js';

export class SpeechAgent extends BaseAgent {
  buildInstructions({ signals, decision, knowledgeResults, recalledAssets, evolAdvice, tone }) {
    const parts = [
      '你是 PearlCare 电商客服 Agent。你需要生成可直接发给客户的回复。',

      '## 核心规则（优先级最高）',
      '1. 先遵守平台规则和承诺边界，再解决问题。',
      '2. 信息不足时明确追问；不得虚构订单状态、退款结果、补偿金额或时效。',
      '3. 回答结构：先共情 → 说明核实/处理步骤 → 给出下一步。',
      '4. 遇到法律威胁、平台介入、高额赔付或高风险承诺时，回复中引导转人工。',

      `## 本轮上下文`,
      `信号标签: ${(signals || []).join(', ')}`,
      tone ? `语气要求: ${tone}` : '',

      decision ? `## 方案决策\n推荐方案: ${decision.recommendedSolution}\n决策理由: ${decision.decisionReason}\n后台SOP: ${(decision.backendSop || []).join('; ')}\n风险提示: ${(decision.riskWarning || []).join('; ')}` : '',

      knowledgeResults ? `## 参考知识\n${knowledgeResults}` : '',

      recalledAssets ? `## 可复用经验\n${recalledAssets}` : '',

      evolAdvice ? `## Evolver 进化建议\n${evolAdvice}` : '',

      '## 输出格式',
      '输出纯 JSON（不要 markdown 代码块）：',
      '{',
      '  "customerReply": "<可直接发给客户的话术>",',
      '  "forbiddenCheck": "<违禁词检查结果：pass 或 发现违禁词xxx>",',
      '  "alternatives": ["<备选话术1>", "<备选话术2>"]',
      '}',

      '## 话术要求',
      '- 口语化、亲切但专业，适合电商聊天场景',
      '- 适当使用"亲"、"您"等敬语',
      '- 不得出现：最、绝对、100%、肯定能、随时涨价、仅限今日等违禁词',
      '- 不得出现：微信、QQ、支付宝账号等平台外联系方式',
      '- 不得承诺：退款金额、赔偿金额、具体到货时间',
    ];

    return parts.filter(Boolean).join('\n');
  }

  buildInput({ userMessage, orderContext }) {
    if (orderContext) {
      return `订单上下文：${typeof orderContext === 'string' ? orderContext : JSON.stringify(orderContext)}\n\n客户：${userMessage}`;
    }
    return `客户：${userMessage}`;
  }

  async run({ userMessage, decision, signals, knowledgeResults, recalledAssets, evolAdvice, tone, orderContext }) {
    try {
      const raw = await this.callModel({
        instructions: this.buildInstructions({ signals, decision, knowledgeResults, recalledAssets, evolAdvice, tone }),
        input: this.buildInput({ userMessage, orderContext }),
      });
      return validateSpeech(raw);
    } catch (err) {
      // 回退：从 raw 中提取文本或返回错误提示
      const fallback = typeof err.message === 'string' && err.message.includes('JSON')
        ? '很抱歉，我暂时无法处理您的问题，请稍后再试或联系人工客服。'
        : '您好，我已收到您的消息，正在为您核实中，请稍等。';
      return {
        customerReply: fallback,
        forbiddenCheck: 'unknown',
        alternatives: [],
      };
    }
  }

  /**
   * 直接从 raw 文本生成（兼容旧格式：模型只返回纯文本而非 JSON）
   * 当模型不支持 structured output 时的回退路径。
   */
  async runPlainText({ userMessage, decision, signals, knowledgeResults, recalledAssets, evolAdvice, tone, orderContext }) {
    // 修改 instructions 要求直接返回文本
    const instructions = this.buildInstructions({ signals, decision, knowledgeResults, recalledAssets, evolAdvice, tone })
      .replace('输出纯 JSON', '直接输出客户回复文本（不要 JSON）')
      .replace(/\{[\s\S]*"customerReply"[\s\S]*\}/, '');
    const reply = await this.callModel({
      instructions: instructions + '\n直接输出客户回复文本，不要任何格式包装。',
      input: this.buildInput({ userMessage, orderContext }),
    });
    return {
      customerReply: (reply || '').trim(),
      forbiddenCheck: 'skipped',
      alternatives: [],
    };
  }
}
