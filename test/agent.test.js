import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { buildEvolutionBundle } from '../src/evomap/assets.js';
import { verifyAssetId } from '@evomap/gep-sdk';

test('主循环通过 orchestrator 生成回复并持久化 turn', async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'pearlcare-'));
  const seen = {};
  const model = { async generate(request) { Object.assign(seen, request); return '已为您记录，我先核实订单信息。'; } };
  const knowledgeBase = { ensureLoaded: async () => {}, retrieve: () => ({ rules: [], qa: [], knowledge: [], skills: [] }), formatResults: () => '' };
  // mock orchestrator：跳过完整管线，直接返回结果
  const orchestrator = {
    async handleTurn({ message, conversationId, orderContext }) {
      const signals = ['quality_issue', 'negative_emotion']; // 模拟 extractSignals 结果
      return {
        turn: {
          id: `turn_${Date.now()}_test`, conversationId,
          userMessage: message, orderContext,
          answer: '很抱歉影响使用，请先提供异响视频和订单号。',
          signals,
          recalledAssetIds: [],
          model: 'test',
          createdAt: new Date().toISOString(),
        },
        trace: [{ stage: 'signals', ms: 0 }, { stage: 'speech', ms: 1 }],
      };
    },
  };
  const app = createApp({ cwd, env: { EVOMAP_RECALL_ENABLED: 'false', EVOLVER_ENABLED: 'false' }, model, knowledgeBase, orchestrator });
  const turn = await app.agent.runTurn({ message: '洗衣机坏了，我要投诉', conversationId: 'c1' });
  assert.deepEqual(turn.signals, ['quality_issue', 'negative_emotion']);
  assert.match(turn.answer, /影响使用/);
  // 验证持久化
  await app.store.saveTurn(turn);
  assert.equal(JSON.parse(await fs.readFile(app.store.turnPath(turn.id))).answer, turn.answer);
});

test('人工反馈生成可验证的 Gene + Capsule + EvolutionEvent', () => {
  const bundle = buildEvolutionBundle({
    turn: { id: 'turn_12345678', userMessage: '机器异响', answer: '直接换货', conversationId: 'c1', model: 'test' },
    humanRewrite: '很抱歉影响使用，请先提供异响视频和订单号，我们核实后按规则处理。',
    score: 0.95, tags: ['quality_issue', 'missing_evidence'], weakness: '过早承诺换货',
  });
  assert.ok(verifyAssetId(bundle.gene)); assert.ok(verifyAssetId(bundle.capsule)); assert.ok(verifyAssetId(bundle.event));
  assert.equal(bundle.capsule.gene, bundle.gene.asset_id);
  assert.equal(bundle.event.capsule_id, bundle.capsule.asset_id);
});
