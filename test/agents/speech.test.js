import test from 'node:test';
import assert from 'node:assert/strict';
import { SpeechAgent } from '../../src/agents/speech-agent.js';

test('话术生成 - 基本调用', async () => {
  const calls = [];
  const model = {
    async generate(req) {
      calls.push(req);
      return JSON.stringify({
        customerReply: '亲，很抱歉影响您使用了。请您先拍一段脱水时的视频，我帮您核实后尽快处理。',
        forbiddenCheck: 'pass',
        alternatives: ['建议您也检查一下地面是否平整哦'],
      });
    },
  };
  const agent = new SpeechAgent({ model });
  const result = await agent.run({
    userMessage: '洗衣机脱水乱跳',
    decision: { recommendedSolution: 'collect_evidence', decisionReason: '需要视频证据', backendSop: [], riskWarning: [] },
    signals: ['quality_issue'],
    knowledgeResults: '',
    recalledAssets: '',
  });
  assert.match(result.customerReply, /视频/);
  assert.equal(result.forbiddenCheck, 'pass');
  assert.equal(calls.length, 1);
});

test('话术生成 - 模型调用失败回退', async () => {
  const model = { async generate() { throw new Error('network error'); } };
  const agent = new SpeechAgent({ model });
  const result = await agent.run({
    userMessage: '坏了',
    decision: null,
    signals: ['quality_issue'],
    knowledgeResults: '',
    recalledAssets: '',
  });
  assert.ok(result.customerReply.length > 0);
  assert.equal(result.forbiddenCheck, 'unknown');
});

test('话术生成 - instructions 包含违禁词检查要求', async () => {
  const calls = [];
  const model = {
    async generate(req) {
      calls.push(req);
      return '{"customerReply":"好的","forbiddenCheck":"pass","alternatives":[]}';
    },
  };
  const agent = new SpeechAgent({ model });
  await agent.run({
    userMessage: '你好',
    decision: null,
    signals: [],
    knowledgeResults: '',
    recalledAssets: '',
  });
  assert.match(calls[0].instructions, /违禁词/);
  assert.match(calls[0].instructions, /100%/);
});

test('话术生成 - PlainText 模式直接返回文本', async () => {
  const model = {
    async generate() { return '亲，您好，请问有什么可以帮您的？'; },
  };
  const agent = new SpeechAgent({ model });
  const result = await agent.runPlainText({ userMessage: '你好', decision: null, signals: [], knowledgeResults: '', recalledAssets: '' });
  assert.match(result.customerReply, /亲/);
  assert.equal(result.forbiddenCheck, 'skipped');
});
