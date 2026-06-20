import test from 'node:test';
import assert from 'node:assert/strict';
import { DecisionAgent } from '../../src/agents/decision-agent.js';

test('方案决策 - 简单场景走规则：质量问题+无证据', () => {
  const agent = new DecisionAgent({ model: {} });
  const result = agent.ruleDecision({ issueType: 'quality_defect', evidenceStatus: 'missing' });
  assert.equal(result.recommendedSolution, 'collect_evidence');
});

test('方案决策 - 简单场景走规则：质量问题+有证据', () => {
  const agent = new DecisionAgent({ model: {} });
  const result = agent.ruleDecision({ issueType: 'quality_defect', evidenceStatus: 'complete' });
  assert.equal(result.recommendedSolution, 'warranty_repair');
});

test('方案决策 - 破损+有证据应换货', () => {
  const agent = new DecisionAgent({ model: {} });
  const result = agent.ruleDecision({ issueType: 'damaged_in_transit', evidenceStatus: 'complete' });
  assert.equal(result.recommendedSolution, 'replacement');
});

test('方案决策 - 使用问题总是引导自查', () => {
  const agent = new DecisionAgent({ model: {} });
  let result = agent.ruleDecision({ issueType: 'usage_question', evidenceStatus: 'missing' });
  assert.equal(result.recommendedSolution, 'guide_self_check');
  result = agent.ruleDecision({ issueType: 'usage_question', evidenceStatus: 'complete' });
  assert.equal(result.recommendedSolution, 'guide_self_check');
});

test('方案决策 - run 对简单场景直接走规则(不调模型)', async () => {
  const calls = [];
  const model = { async generate(req) { calls.push(req); return '{}'; } };
  const agent = new DecisionAgent({ model });
  const result = await agent.run({ issueType: 'usage_question', subIssue: '', evidenceStatus: 'missing' });
  assert.equal(result.recommendedSolution, 'guide_self_check');
  assert.equal(calls.length, 0); // 没调模型
});

test('方案决策 - quality_defect 走模型路径', async () => {
  const model = {
    async generate() {
      return JSON.stringify({
        recommendedSolution: 'warranty_repair',
        decisionReason: '疑似质量问题，需师傅上门确认',
        backendSop: ['保修登记', '联系师傅'],
        riskWarning: ['不要直接承诺换货'],
      });
    },
  };
  const agent = new DecisionAgent({ model });
  const result = await agent.run({ issueType: 'quality_defect', subIssue: '脱水异响', evidenceStatus: 'missing' });
  assert.equal(result.recommendedSolution, 'warranty_repair');
});

test('方案决策 - 模型失败回退规则', async () => {
  const model = { async generate() { throw new Error('fail'); } };
  const agent = new DecisionAgent({ model });
  const result = await agent.run({ issueType: 'quality_defect', subIssue: '', evidenceStatus: 'missing' });
  assert.equal(result.recommendedSolution, 'collect_evidence');
});
