import { loadConfig } from './config.js';
import { ResponsesModel } from './model.js';
import { EvoMapProxyClient } from './evomap/proxy-client.js';
import { EvoMapHubClient } from './evomap/hub-client.js';
import { EvolutionStore } from './evomap/store.js';
import { EvolverRunner } from './evolver.js';
import { KnowledgeBase } from './knowledge.js';
import { Orchestrator } from './agents/orchestrator.js';
import { PearlCareAgent } from './agent.js';

export function createApp({ env = process.env, cwd = process.cwd(), fetchImpl = fetch, model, knowledgeBase, orchestrator, hubClient } = {}) {
  const config = loadConfig(env, cwd);
  const proxy = new EvoMapProxyClient({ proxyUrl: config.evomap.proxyUrl, fetchImpl });
  const resolvedHub = hubClient || new EvoMapHubClient({
    hubUrl: config.evomap.hubUrl,
    nodeSecret: config.evomap.nodeSecret,
    nodeId: config.evomap.nodeId,
    proxyUrl: config.evomap.proxyUrl,
    fetchImpl,
  });
  const store = new EvolutionStore(cwd);
  const evolver = new EvolverRunner({ cwd, ...config.evolver });
  const resolvedModel = model || new ResponsesModel(config.model, fetchImpl);
  const resolvedKB = knowledgeBase || new KnowledgeBase({ dataDir: config.knowledge.dataDir });
  const resolvedOrch = orchestrator || new Orchestrator({ config, model: resolvedModel, proxy, hubClient: resolvedHub, store, evolver, knowledgeBase: resolvedKB });
  const agent = new PearlCareAgent({ config, model: resolvedModel, proxy, store, evolver, knowledgeBase: resolvedKB, orchestrator: resolvedOrch });
  return { config, proxy, hubClient: resolvedHub, store, evolver, agent, knowledgeBase: resolvedKB, orchestrator: resolvedOrch };
}
