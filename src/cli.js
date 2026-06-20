#!/usr/bin/env node
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { createApp } from './app.js';
import { buildEvolutionBundle } from './evomap/assets.js';

function argsToObject(args) {
  const result = {};
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith('--')) continue;
    const [key, inline] = args[i].slice(2).split('=', 2);
    result[key] = inline ?? args[++i];
  }
  return result;
}

async function askOnce(app, options) {
  const message = options.message || options.m;
  if (!message) throw new Error('用法：npm run ask -- --message "客户问题"');
  const turn = await app.agent.runTurn({ message, conversationId: options.conversation });
  console.log(turn.answer); console.log(`\n[turn_id: ${turn.id}]`);
}

async function chat(app) {
  const rl = readline.createInterface({ input, output });
  const conversationId = `conv_${Date.now()}`;
  console.log('PearlCare 已启动。输入 /exit 退出。');
  while (true) {
    const message = (await rl.question('\n客户> ')).trim();
    if (!message || message === '/exit') break;
    try { const turn = await app.agent.runTurn({ message, conversationId }); console.log(`\nPearlCare> ${turn.answer}\n[turn_id: ${turn.id}]`); }
    catch (error) { console.error(`\n错误：${error.message}`); }
  }
  rl.close();
}

async function feedback(app, options) {
  if (!options['turn-id'] || !options.rewrite) throw new Error('用法：npm run feedback -- --turn-id <id> --rewrite "人工最终回复" [--score 0.9] [--tags quality_issue,warranty]');
  const turn = await app.store.getTurn(options['turn-id']);
  const bundle = buildEvolutionBundle({ turn, humanRewrite: options.rewrite, score: Number(options.score || 1), tags: (options.tags || '').split(',').filter(Boolean), weakness: options.weakness || '人工改写' });
  await app.store.saveBundle(bundle);
  let publication = null;
  const hubClient = app.hubClient || app.proxy;
  if (app.config.evomap.publishEnabled && hubClient) {
    publication = await hubClient.publishBundle([bundle.gene, bundle.capsule, bundle.event]);
  }
  const evolution = await app.evolver.runCycle();
  console.log(JSON.stringify({ saved: true, gene: bundle.gene.asset_id, capsule: bundle.capsule.asset_id, event: bundle.event.asset_id, publication, evolver: { code: evolution.code, adviceSaved: Boolean(evolution.advice) } }, null, 2));
}

const [command = 'chat', ...rest] = process.argv.slice(2);
const options = argsToObject(rest);
const app = createApp();
try {
  if (command === 'chat') await chat(app);
  else if (command === 'ask') await askOnce(app, options);
  else if (command === 'feedback') await feedback(app, options);
  else if (command === 'evolve') console.log(JSON.stringify(await app.evolver.runCycle(), null, 2));
  else throw new Error(`未知命令：${command}`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
