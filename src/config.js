import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function bool(value, fallback) {
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function discoverProxyUrl(env) {
  if (env.EVOMAP_PROXY_URL) return env.EVOMAP_PROXY_URL.replace(/\/$/, '');
  try {
    const settings = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.evolver', 'settings.json'), 'utf8'));
    return settings?.proxy?.url?.replace(/\/$/, '') || null;
  } catch {
    return null;
  }
}

function discoverNodeSecret() {
  try {
    const settings = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.evomap', 'auth.json'), 'utf8'));
    return settings?.node_secret || '';
  } catch {
    return '';
  }
}

export function loadConfig(env = process.env, cwd = process.cwd()) {
  return {
    cwd,
    model: {
      apiKey: env.OPENAI_API_KEY || '',
      baseUrl: (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
      name: env.OPENAI_MODEL || 'gpt-5-mini',
    },
    evomap: {
      hubUrl: (env.EVOMAP_HUB_URL || env.A2A_HUB_URL || 'https://evomap.ai').replace(/\/$/, ''),
      nodeSecret: env.EVOMAP_NODE_SECRET || env.A2A_NODE_SECRET || discoverNodeSecret(),
      nodeId: env.EVOMAP_NODE_ID || env.A2A_NODE_ID || '',
      proxyUrl: discoverProxyUrl(env),
      recallEnabled: bool(env.EVOMAP_RECALL_ENABLED, true),
      publishEnabled: bool(env.EVOMAP_PUBLISH_ENABLED, false),
    },
    evolver: {
      enabled: bool(env.EVOLVER_ENABLED, true),
      strategy: env.EVOLVE_STRATEGY || 'balanced',
      timeoutMs: Number(env.EVOLVER_TIMEOUT_MS || 90_000),
    },
    knowledge: {
      dataDir: env.KNOWLEDGE_DATA_DIR
        ? path.resolve(cwd, env.KNOWLEDGE_DATA_DIR)
        : path.join(cwd, '客服规则数据合集包'),
      enableMdLoad: bool(env.KNOWLEDGE_ENABLE_MD, false),
      maxResults: Number(env.KNOWLEDGE_MAX_RESULTS || 8),
      maxResultChars: Number(env.KNOWLEDGE_MAX_RESULT_CHARS || 3000),
    },
  };
}
