/**
 * 总控 Agent
 *
 * 职责：
 * 1. 风险判断：高风险消息直接转人工话术
 * 2. 管线编排：意图识别 → 问题分类 → 方案决策 → 话术生成
 * 3. 记录 pipelineTrace
 * 4. 调用 store.saveTurn() 持久化
 */

import { randomUUID } from 'node:crypto';
import { extractSignals } from '../agent.js';
import { IntentAgent } from './intent-agent.js';
import { ClassifierAgent } from './classifier-agent.js';
import { DecisionAgent } from './decision-agent.js';
import { SpeechAgent } from './speech-agent.js';

/**
 * 高风险关键词：匹配则直接转人工话术，不走完整管线。
 */
const HIGH_RISK_PATTERNS = [
  /律师/,
  /法院/,
  /起诉/,
  /12315/,
  /工商/,
  /媒体/,
  /曝光/,
  /举报/,
  /维权/,
  /诈骗/,
  /报警/,
  /人身攻击/,
];

function isHighRisk(message) {
  return HIGH_RISK_PATTERNS.some((re) => re.test(message));
}

function formatAssets(assets) {
  if (!assets.length) return '无可复用经验。';
  return assets
    .map((a, i) => `${i + 1}. ${a.summary || a.content?.after || JSON.stringify(a).slice(0, 800)}`)
    .join('\n');
}

export class Orchestrator {
  /**
   * @param {Object} opts
   * @param {Object} opts.config
   * @param {Object} opts.model
   * @param {Object} opts.proxy
   * @param {Object} opts.store
   * @param {Object} opts.evolver
   * @param {Object} opts.knowledgeBase
   */
  constructor({ config, model, proxy, hubClient, store, evolver, knowledgeBase }) {
    this.config = config;
    this.model = model;
    this.proxy = proxy;
    this.hubClient = hubClient;  // EvoMapHubClient（直连Hub或Proxy）
    this.store = store;
    this.evolver = evolver;

    this.intentAgent = new IntentAgent({ config, model, knowledgeBase });
    this.classifierAgent = new ClassifierAgent({ config, model, knowledgeBase });
    this.decisionAgent = new DecisionAgent({ config, model, knowledgeBase });
    this.speechAgent = new SpeechAgent({ config, model, knowledgeBase });
  }

  async handleTurn({ message, conversationId = randomUUID(), orderContext = null }) {
    const trace = [];
    const startedAt = Date.now();

    const signals = extractSignals(message);
    trace.push({ stage: 'signals', result: signals, ms: Date.now() - startedAt });

    // 高风险检测
    if (isHighRisk(message)) {
      trace.push({ stage: 'escalated', result: 'high_risk', ms: Date.now() - startedAt });
      const answer = '很抱歉给您带来不好的体验。您反映的问题我已经记录，会立即转交专人处理。如需进一步沟通，您也可以随时联系我们。';
      const turn = this._buildTurn({ message, conversationId, orderContext, signals, answer, trace });
      await this.store.saveTurn(turn);
      return { turn, trace };
    }

    // 并行：知识检索 + GEP召回（本地+Hub）+ Evolver建议
    const hubClient = this.hubClient || this.proxy;
    const [knowledgeResults, localAssets, remoteAssets, advice] = await Promise.all([
      this._retrieveKnowledge(signals, message),
      this.store.recallLocal(signals),
      this.config.evomap.recallEnabled && hubClient
        ? hubClient.search({ query: message, signals }).catch(() => [])
        : [],
      this.evolver.readAdvice(),
    ]);
    const recalled = [...localAssets, ...remoteAssets].slice(0, 5);
    const knowledgeText = this._formatKnowledge(knowledgeResults);
    trace.push({ stage: 'retrieval', result: { localCount: localAssets.length, remoteCount: remoteAssets.length, hasAdvice: !!advice }, ms: Date.now() - startedAt });

    // 步骤 1: 意图识别
    const intent = await this.intentAgent.run({ userMessage: message, conversationContext: orderContext ? JSON.stringify(orderContext) : '' });
    trace.push({ stage: 'intent', result: intent, ms: Date.now() - startedAt });

    let answer;

    // 售前路径：跳过问题分类和方案决策，直接生成话术
    if (intent.intent === 'pre_sales') {
      const preSalesDecision = {
        recommendedSolution: 'guide_self_check',
        decisionReason: '售前咨询，推荐 + 引导购买',
        backendSop: ['了解客户需求', '推荐适配商品', '引导下单'],
        riskWarning: ['不得过度承诺功能', '不得虚构优惠'],
      };
      const speech = await this.speechAgent.run({
        userMessage: message,
        decision: preSalesDecision,
        signals,
        knowledgeResults: knowledgeText,
        recalledAssets: formatAssets(recalled),
        evolAdvice: advice,
        tone: '热情、专业、引导成交',
        orderContext,
      });
      trace.push({ stage: 'speech', result: speech.customerReply.slice(0, 80), ms: Date.now() - startedAt });
      answer = speech.customerReply;
    } else {
      // 售后/投诉/物流路径：完整管线
      // 步骤 2: 问题分类
      const classification = await this.classifierAgent.run({
        userMessage: message,
        productCategory: orderContext?.productCategory,
        orderStatus: orderContext?.status,
        signals,
      });
      trace.push({ stage: 'classification', result: classification, ms: Date.now() - startedAt });

      // 步骤 3: 方案决策
      const decision = await this.decisionAgent.run({
        issueType: classification.issueType,
        subIssue: classification.subIssue,
        evidenceStatus: classification.missingEvidence?.length ? 'missing' : 'partial',
        machineUsable: orderContext?.machineUsable,
        timeRisk: orderContext?.timeRisk,
        costBoundary: orderContext?.costBoundary,
      });
      trace.push({ stage: 'decision', result: decision, ms: Date.now() - startedAt });

      // 风险升级：方案建议转人工
      if (decision.recommendedSolution === 'escalate_to_human' || classification.riskLevel === 'critical') {
        answer = '很抱歉给您带来困扰，您反映的情况我已记录并转交专人优先处理。我们会尽快与您联系，请您保持电话畅通。';
        trace.push({ stage: 'escalated', result: 'decision_risk', ms: Date.now() - startedAt });
      } else {
        // 步骤 4: 话术生成
        const speech = await this.speechAgent.run({
          userMessage: message,
          decision,
          signals,
          knowledgeResults: knowledgeText,
          recalledAssets: formatAssets(recalled),
          evolAdvice: advice,
          orderContext,
        });
        trace.push({ stage: 'speech', result: speech.customerReply.slice(0, 80), ms: Date.now() - startedAt });
        answer = speech.customerReply;
      }
    }

    const turn = this._buildTurn({ message, conversationId, orderContext, signals, answer, trace });
    await this.store.saveTurn(turn);
    return { turn, trace };
  }

  _buildTurn({ message, conversationId, orderContext, signals, answer, trace }) {
    return {
      id: `turn_${Date.now()}_${randomUUID().slice(0, 8)}`,
      conversationId,
      userMessage: message,
      orderContext,
      answer,
      signals,
      recalledAssetIds: [],
      model: this.config.model.name,
      createdAt: new Date().toISOString(),
      pipelineTrace: trace.map((t) => ({ stage: t.stage, ms: t.ms })),
    };
  }

  async _retrieveKnowledge(signals, message) {
    try {
      await this.intentAgent.knowledgeBase?.ensureLoaded();
      return this.intentAgent.knowledgeBase?.retrieve({ signals, message, maxItems: this.config.knowledge?.maxResults || 8 });
    } catch {
      return null;
    }
  }

  _formatKnowledge(results) {
    if (!results) return '';
    try {
      // knowledgeBase.formatResults 在 knowledge.js 上
      return this.intentAgent.knowledgeBase?.formatResults(results, this.config.knowledge?.maxResultChars || 3000) || '';
    } catch {
      return '';
    }
  }
}
