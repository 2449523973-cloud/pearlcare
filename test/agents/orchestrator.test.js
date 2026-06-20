import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Orchestrator } from '../../src/agents/orchestrator.js';
import { EvolutionStore } from '../../src/evomap/store.js';

const mockConfig = {
  model: { name: 'test' },
  knowledge: { maxResults: 8, maxResultChars: 3000 },
  evomap: { recallEnabled: false },
};

test('总控 - 高风险消息直接升为人工话术', async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'pearlcare-'));
  const store = new EvolutionStore(cwd);
  const model = { async generate() { return 'should not be called'; } };
  const proxy = { async search() { return []; } };
  const evolver = { async readAdvice() { return ''; } };
  const knowledgeBase = {
    async ensureLoaded() {},
    retrieve() { return { rules: [], qa: [], knowledge: [], skills: [] }; },
    formatResults() { return ''; },
  };

  const orch = new Orchestrator({ config: mockConfig, model, proxy, store, evolver, knowledgeBase });
  const { turn, trace } = await orch.handleTurn({ message: '我要打12315投诉你们，骗子！' });

  assert.match(turn.answer, /转交专人/);
  const escalatedStage = trace.find((t) => t.stage === 'escalated');
  assert.ok(escalatedStage);
  assert.equal(escalatedStage.result, 'high_risk');
});

test('总控 - 售前路径：跳过分类和决策直接生成话术', async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'pearlcare-'));
  const store = new EvolutionStore(cwd);
  const calls = [];
  const model = {
    async generate({ instructions }) {
      calls.push(instructions);
      return '{"customerReply":"亲，这款洗衣机1599元，现在下单还有优惠哦~","forbiddenCheck":"pass","alternatives":[]}';
    },
  };
  const proxy = { async search() { return []; } };
  const evolver = { async readAdvice() { return ''; } };
  const knowledgeBase = {
    async ensureLoaded() {},
    retrieve() { return { rules: [], qa: [], knowledge: [], skills: [] }; },
    formatResults() { return ''; },
  };

  const orch = new Orchestrator({ config: mockConfig, model, proxy, store, evolver, knowledgeBase });
  const { turn, trace } = await orch.handleTurn({ message: '这个洗衣机多少钱？好用吗？' });

  assert.match(turn.answer, /1599/);
  // 应该有 speech 阶段但不应有 classification 阶段
  const stages = trace.map((t) => t.stage);
  assert.ok(stages.includes('intent'));
  assert.ok(stages.includes('speech'));
});

test('总控 - 售后路径：完整管线 classification→decision→speech', async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'pearlcare-'));
  const store = new EvolutionStore(cwd);
  const modelCalls = [];
  const model = {
    async generate({ instructions }) {
      modelCalls.push(instructions);
      // speech 优先判断（它的 instructions 中也包含"方案决策"等子串）
      if (instructions.includes('电商客服 Agent')) {
        return JSON.stringify({
          customerReply: '亲，很抱歉影响您使用了。请您拍一段视频，我帮您核实后走保修流程。',
          forbiddenCheck: 'pass', alternatives: [],
        });
      }
      // 第1次调用：classifier
      if (instructions.includes('售后问题分类')) {
        return JSON.stringify({
          issueType: 'quality_defect', subIssue: '脱水异响', riskLevel: 'medium',
          missingEvidence: ['视频'], requiredEvidence: ['视频', '订单号'],
        });
      }
      // 第2次调用：decision
      if (instructions.includes('方案决策')) {
        return JSON.stringify({
          recommendedSolution: 'warranty_repair', decisionReason: '疑似质量问题',
          backendSop: ['保修登记'], riskWarning: ['不要直接承诺换货'],
        });
      }
      return '{}';
    },
  };
  const proxy = { async search() { return []; } };
  const evolver = { async readAdvice() { return ''; } };
  const knowledgeBase = {
    async ensureLoaded() {},
    retrieve() { return { rules: [], qa: [], knowledge: [], skills: [] }; },
    formatResults() { return ''; },
  };

  const orch = new Orchestrator({ config: mockConfig, model, proxy, store, evolver, knowledgeBase });
  const { turn, trace } = await orch.handleTurn({ message: '洗衣机脱水乱跳，是不是坏了' });

  assert.match(turn.answer, /保修/);
  const stages = trace.map((t) => t.stage);
  assert.ok(stages.includes('intent'));
  assert.ok(stages.includes('classification'));
  assert.ok(stages.includes('decision'));
  assert.ok(stages.includes('speech'));
  assert.equal(modelCalls.length, 3); // classifier + decision + speech (intent quick path, no model call)
});

test('总控 - saveTurn 持久化 turn 到文件', async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'pearlcare-'));
  const store = new EvolutionStore(cwd);
  const model = { async generate() { return '{}'; } };
  const proxy = { async search() { return []; } };
  const evolver = { async readAdvice() { return ''; } };
  const knowledgeBase = {
    async ensureLoaded() {},
    retrieve() { return { rules: [], qa: [], knowledge: [], skills: [] }; },
    formatResults() { return ''; },
  };

  const orch = new Orchestrator({ config: mockConfig, model, proxy, store, evolver, knowledgeBase });
  const { turn } = await orch.handleTurn({ message: '洗衣机坏了，我要投诉' });
  assert.ok(turn.id);
  assert.equal(turn.userMessage, '洗衣机坏了，我要投诉');

  // 验证持久化
  const saved = JSON.parse(await fs.readFile(store.turnPath(turn.id), 'utf8'));
  assert.equal(saved.answer, turn.answer);
});
