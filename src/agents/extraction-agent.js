/**
 * Gene/Capsule 抽取 Skill
 *
 * 输入：agentAnswer, humanRewrite, finalResult?, tags, metrics
 * 输出：{ assetType, title, reusableStrategy, confidence, gene?, capsule? }
 *
 * 整合现有 buildEvolutionBundle() + 模型驱动的"策略提炼"。
 */

import { BaseAgent } from './base.js';
import { validateExtraction } from './schema.js';

export class ExtractionAgent extends BaseAgent {
  buildInstructions({ agentAnswer, humanRewrite, tags, metrics }) {
    return [
      '你是电商客服经验提炼专家。分析 Agent 原始回复与人工改写的差异，提炼可复用的策略。',

      '## Agent 原始回复',
      (agentAnswer || '').slice(0, 1000),

      '## 人工改写（最终发送）',
      (humanRewrite || '').slice(0, 1000),

      tags?.length ? `## 标签\n${tags.join(', ')}` : '',

      metrics ? `## 效果指标\n${typeof metrics === 'string' ? metrics : JSON.stringify(metrics)}` : '',

      '## 输出格式',
      '输出纯 JSON（不要 markdown 代码块）：',
      '{',
      '  "assetType": "strategy_card",',
      '  "title": "<10字以内的策略名称>",',
      '  "reusableStrategy": "<100字以内：改写的核心策略，下次遇到类似场景怎么复用>",',
      '  "confidence": <0-1>',
      '}',

      '## 提炼指引',
      '- 重点对比"改写改变了什么"：证据收集、话术柔和度、承诺边界、信息增量',
      '- 策略要具体可操作，不要泛泛的"优化话术"',
      '- 如果改写只是微调措辞（非策略性改变），confidence < 0.5',
      '- 如果改写弥补了明显的规则错误或补充了关键SOP，confidence > 0.8',
    ].filter(Boolean).join('\n');
  }

  async run({ agentAnswer, humanRewrite, finalResult, tags, metrics }) {
    if (!agentAnswer || !humanRewrite) {
      return {
        assetType: 'strategy_card',
        title: '',
        reusableStrategy: '',
        confidence: 0,
      };
    }

    try {
      const raw = await this.callModel({
        instructions: this.buildInstructions({ agentAnswer, humanRewrite, tags, metrics }),
        input: '请分析上述 Agent 原始回复与人工改写的差异，提炼可复用的策略。',
      });
      return validateExtraction(raw);
    } catch {
      // 回退：基于简单差异生成策略卡片
      const confidence = agentAnswer.length > 50 && humanRewrite.length > 50 ? 0.4 : 0.2;
      return {
        assetType: 'strategy_card',
        title: (tags || ['human_rewrite'])[0] || '人工改写',
        reusableStrategy: humanRewrite.slice(0, 200),
        confidence,
      };
    }
  }
}
