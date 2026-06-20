import test from 'node:test';
import assert from 'node:assert/strict';
import { ClassifierAgent } from '../../src/agents/classifier-agent.js';

test('问题分类 - 模型路径：质量问题', async () => {
  const model = {
    async generate() {
      return JSON.stringify({
        issueType: 'quality_defect',
        subIssue: '洗衣机脱水异响',
        riskLevel: 'medium',
        missingEvidence: ['视频'],
        requiredEvidence: ['视频', '订单号', '型号'],
      });
    },
  };
  const agent = new ClassifierAgent({ model });
  const result = await agent.run({ userMessage: '洗衣机脱水时乱跳', signals: ['quality_issue'] });
  assert.equal(result.issueType, 'quality_defect');
  assert.ok(result.missingEvidence.includes('视频'));
});

test('问题分类 - 模型失败回退到正则推断', async () => {
  const model = { async generate() { throw new Error('fail'); } };
  const agent = new ClassifierAgent({ model });
  const result = await agent.run({ userMessage: '收到的东西碎了，什么破玩意', signals: ['quality_issue'] });
  assert.equal(result.issueType, 'damaged_in_transit');
  assert.equal(result.riskLevel, 'medium');
});

test('问题分类 - 安装问题', async () => {
  const model = { async generate() { throw new Error('fail'); } };
  const agent = new ClassifierAgent({ model });
  const result = await agent.run({ userMessage: '这个怎么装啊不会装', signals: ['general_customer_service'] });
  assert.equal(result.issueType, 'installation_issue');
});

test('问题分类 - 使用问题', async () => {
  const model = { async generate() { throw new Error('fail'); } };
  const agent = new ClassifierAgent({ model });
  const result = await agent.run({ userMessage: '说明书看不懂，怎么用', signals: ['general_customer_service'] });
  assert.equal(result.issueType, 'usage_question');
});

test('问题分类 - 少发漏发', async () => {
  const model = { async generate() { throw new Error('fail'); } };
  const agent = new ClassifierAgent({ model });
  const result = await agent.run({ userMessage: '少了一个配件', signals: ['quality_issue'] });
  assert.equal(result.issueType, 'missing_parts');
});

test('问题分类 - 发错货', async () => {
  const model = { async generate() { throw new Error('fail'); } };
  const agent = new ClassifierAgent({ model });
  const result = await agent.run({ userMessage: '发错了，不是我买的那款', signals: ['quality_issue'] });
  assert.equal(result.issueType, 'wrong_item');
});
