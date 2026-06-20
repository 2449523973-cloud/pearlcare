import { randomUUID } from 'node:crypto';

const SIGNAL_RULES = [
  ['quality_issue', /坏|故障|质量|异响|漏水|不能用|不工作/],
  ['logistics_issue', /物流|快递|没收到|延迟|催发货|拒收/],
  ['refund_request', /退款|退货|退钱/],
  ['replacement_request', /换货|换新|补发/],
  ['negative_emotion', /投诉|差评|骗子|垃圾|生气|愤怒/],
  ['warranty', /保修|维修|师傅|上门/],
  ['pre_sales', /推荐|适合|尺寸|功率|多少钱|有货/],
];

export function extractSignals(message) {
  const found = SIGNAL_RULES.filter(([, re]) => re.test(message)).map(([name]) => name);
  return found.length ? found : ['general_customer_service'];
}

function formatAssets(assets) {
  if (!assets.length) return '无可复用经验。';
  return assets.map((a, i) => `${i + 1}. ${a.summary || a.content?.after || JSON.stringify(a).slice(0, 800)}`).join('\n');
}

export class PearlCareAgent {
  constructor({ config, model, proxy, store, evolver, knowledgeBase, orchestrator }) {
    this.config = config; this.model = model; this.proxy = proxy; this.store = store; this.evolver = evolver;
    this.knowledgeBase = knowledgeBase;
    this.orchestrator = orchestrator;
  }

  async runTurn({ message, conversationId = randomUUID(), orderContext = null }) {
    if (this.orchestrator) {
      const { turn } = await this.orchestrator.handleTurn({ message, conversationId, orderContext });
      return turn;
    }
    // 回退路径：orchestrator 不可用时，走原有单体逻辑
    return this._runTurnLegacy({ message, conversationId, orderContext });
  }

  async _runTurnLegacy({ message, conversationId, orderContext }) {
    const signals = extractSignals(message);
    await this.knowledgeBase?.ensureLoaded();
    const knowledgeResults = this.knowledgeBase
      ? this.knowledgeBase.retrieve({ signals, message, maxItems: this.config.knowledge.maxResults })
      : { rules: [], qa: [], knowledge: [], skills: [] };
    const [localAssets, remoteAssets, advice] = await Promise.all([
      this.store.recallLocal(signals),
      this.config.evomap.recallEnabled ? this.proxy.search({ query: message, signals }) : [],
      this.evolver.readAdvice(),
    ]);
    const recalled = [...localAssets, ...remoteAssets].slice(0, 5);
    const knowledgeText = this.knowledgeBase
      ? this.knowledgeBase.formatResults(knowledgeResults, this.config.knowledge.maxResultChars)
      : '';
    const instructions = [
      '你是 PearlCare 电商客服 Agent。先遵守平台规则和承诺边界，再解决问题。信息不足时明确追问；不得虚构订单状态、退款结果、补偿金额或时效。',
      '回答应可直接发给客户：先共情，再说明核实/处理步骤，最后给出下一步。遇到法律威胁、平台介入、高额赔付或高风险承诺时转人工。',
      `本轮信号：${signals.join(', ')}`,
      knowledgeText ? `参考知识（来自客服规则数据合集包）：\n${knowledgeText}` : '',
      `可复用的 GEP Capsules：\n${formatAssets(recalled)}`,
      advice ? `Evolver 对后续回合的进化建议：\n${advice}` : '',
    ].filter(Boolean).join('\n\n');
    const input = orderContext ? `订单上下文：${JSON.stringify(orderContext)}\n\n客户：${message}` : `客户：${message}`;
    const answer = await this.model.generate({ instructions, input });
    const turn = {
      id: `turn_${Date.now()}_${randomUUID().slice(0, 8)}`, conversationId, userMessage: message,
      orderContext, answer, signals, recalledAssetIds: recalled.map((a) => a.asset_id).filter(Boolean),
      model: this.config.model.name, createdAt: new Date().toISOString(),
    };
    await this.store.saveTurn(turn);
    return turn;
  }
}
