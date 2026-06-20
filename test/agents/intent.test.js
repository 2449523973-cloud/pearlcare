import test from 'node:test';
import assert from 'node:assert/strict';
import { IntentAgent } from '../../src/agents/intent-agent.js';

test('意图识别 - 快速路径：售前咨询', () => {
  const agent = new IntentAgent({ model: {} });
  const result = agent.quickClassify('这个洗衣机多少钱？有优惠吗？');
  assert.equal(result.intent, 'pre_sales');
  assert.ok(result.confidence >= 0.8);
});

test('意图识别 - 快速路径：退款', () => {
  const agent = new IntentAgent({ model: {} });
  const result = agent.quickClassify('我要退款，这个产品不好用');
  assert.equal(result.intent, 'refund_request');
});

test('意图识别 - 快速路径：物流查询', () => {
  const agent = new IntentAgent({ model: {} });
  const result = agent.quickClassify('快递到哪了，怎么还没到？');
  assert.equal(result.intent, 'logistics_inquiry');
});

test('意图识别 - 快速路径：售后问题', () => {
  const agent = new IntentAgent({ model: {} });
  const result = agent.quickClassify('洗衣机坏了不工作了，能保修吗？');
  assert.equal(result.intent, 'after_sales_issue');
});

test('意图识别 - 快速路径多信号冲突降置信度', () => {
  const agent = new IntentAgent({ model: {} });
  const result = agent.quickClassify('洗衣机坏了我要退款还要投诉你们');
  assert.ok(result.confidence < 0.8);
});

test('意图识别 - 无匹配走模型', async () => {
  const calls = [];
  const model = {
    async generate(req) {
      calls.push(req);
      return JSON.stringify({ intent: 'general', confidence: 0.9, reason: '普通问候', nextAgent: 'classifier', riskLevel: 'low' });
    },
  };
  const agent = new IntentAgent({ model });
  const result = await agent.run({ userMessage: '你好' });
  assert.equal(result.intent, 'general');
  assert.equal(calls.length, 1);
});

test('意图识别 - 模型失败回退到快速路径', async () => {
  const model = {
    async generate() { throw new Error('API down'); },
  };
  const agent = new IntentAgent({ model });
  const result = await agent.run({ userMessage: '我要退款' });
  assert.equal(result.intent, 'refund_request');
});

test('意图识别 - 完全无匹配回退 general', async () => {
  const model = {
    async generate() { throw new Error('API down'); },
  };
  const agent = new IntentAgent({ model });
  const result = await agent.run({ userMessage: '嗯' });
  assert.equal(result.intent, 'general');
});
