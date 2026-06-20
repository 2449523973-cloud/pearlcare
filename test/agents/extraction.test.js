import test from 'node:test';
import assert from 'node:assert/strict';
import { ExtractionAgent } from '../../src/agents/extraction-agent.js';

test('经验抽取 - 从人工改写提炼策略', async () => {
  const calls = [];
  const model = {
    async generate(req) {
      calls.push(req);
      return JSON.stringify({
        assetType: 'strategy_card',
        title: '先收证据再方案',
        reusableStrategy: '面对质量投诉，先要求客户提供视频证据，确认问题性质后再给出处理方案，避免过早承诺换货。',
        confidence: 0.85,
      });
    },
  };
  const agent = new ExtractionAgent({ model });
  const result = await agent.run({
    agentAnswer: '我们马上给您换货。',
    humanRewrite: '很抱歉影响使用，请先提供异响视频和订单号，我们核实后按规则处理。',
    tags: ['quality_issue', 'missing_evidence'],
    metrics: null,
  });
  assert.equal(result.assetType, 'strategy_card');
  assert.ok(result.confidence > 0.8);
  assert.match(result.reusableStrategy, /证据/);
  assert.equal(calls.length, 1);
});

test('经验抽取 - 空输入快速返回', async () => {
  const agent = new ExtractionAgent({ model: {} });
  const result = await agent.run({ agentAnswer: '', humanRewrite: '', tags: [] });
  assert.equal(result.confidence, 0);
  assert.equal(result.assetType, 'strategy_card');
});

test('经验抽取 - 模型失败回退', async () => {
  const model = { async generate() { throw new Error('fail'); } };
  const agent = new ExtractionAgent({ model });
  const result = await agent.run({
    agentAnswer: '我们给您退款。',
    humanRewrite: '您好，请您提供订单号，我们核实后为您办理退款。',
    tags: ['refund_request'],
  });
  assert.equal(result.assetType, 'strategy_card');
  assert.ok(result.reusableStrategy.length > 0);
});
