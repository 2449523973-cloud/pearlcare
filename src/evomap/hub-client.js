/**
 * EvoMap Hub A2A 直连客户端
 *
 * 两种模式：
 * - Proxy 模式：Agent → localhost:19820 Proxy → Hub（需要本地运行 evolver proxy）
 * - Direct 模式：Agent → Hub REST/A2A 端点（需要 EVOMAP_NODE_SECRET）
 *
 * 统一接口：search / fetchAssets / publishBundle / hello
 */

import { randomUUID } from 'node:crypto';

function buildMessageId() {
  return `msg_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function buildEnvelope({ senderId, messageType, payload }) {
  return {
    protocol: 'gep-a2a',
    protocol_version: '1.0.0',
    message_type: messageType,
    message_id: buildMessageId(),
    sender_id: senderId || 'node_pending',
    timestamp: new Date().toISOString(),
    payload,
  };
}

export class EvoMapHubClient {
  /**
   * @param {Object} opts
   * @param {string} [opts.hubUrl]     - Hub 地址，如 https://evomap.ai
   * @param {string} [opts.nodeSecret]  - 节点凭证（注册后 Hub 返回）
   * @param {string} [opts.nodeId]      - 节点 ID
   * @param {string} [opts.proxyUrl]    - 本地 Proxy 地址（优先）
   * @param {Function} [opts.fetchImpl] - fetch 实现
   * @param {number} [opts.timeoutMs]   - 超时毫秒
   */
  constructor({ hubUrl, nodeSecret, nodeId, proxyUrl, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
    this.hubUrl = hubUrl?.replace(/\/$/, '') || '';
    this.nodeSecret = nodeSecret || '';
    this.nodeId = nodeId || '';
    this.proxyUrl = proxyUrl?.replace(/\/$/, '') || '';
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  /** 是否可用（任一模式已配置） */
  get available() {
    return !!(this.proxyUrl || (this.hubUrl && this.nodeSecret));
  }

  /** 当前模式 */
  get mode() {
    return this.proxyUrl ? 'proxy' : this.hubUrl ? 'direct' : 'none';
  }

  // ── 统一接口 ──

  /**
   * 搜索资产（Capsules）
   * Proxy 模式 → POST /asset/search
   * Direct 模式 → GET /a2a/assets/search?signals=...
   */
  async search({ query, signals, limit = 5 }) {
    if (this.mode === 'proxy') {
      return this._proxyRequest('/asset/search', { query: query?.slice(0, 200), type: 'Capsule', limit });
    }
    if (this.mode === 'direct') {
      const params = new URLSearchParams();
      if (query) params.set('query', query.slice(0, 200));
      if (signals?.length) params.set('signals', signals.join(','));
      params.set('type', 'Capsule');
      params.set('limit', String(limit));
      params.set('status', 'promoted');
      return this._hubGet(`/a2a/assets/search?${params}`);
    }
    return [];
  }

  /**
   * 获取 Hub 已 promoted 的资产
   */
  async fetchAssets({ signals, limit = 5, includeTasks = false } = {}) {
    if (this.mode === 'direct') {
      const envelope = buildEnvelope({
        senderId: this.nodeId,
        messageType: 'fetch',
        payload: { signals: signals || [], limit, include_tasks: includeTasks },
      });
      const result = await this._hubPost('/a2a/fetch', envelope);
      return result?.assets || result?.results || [];
    }
    // Proxy 模式用 search 代替
    return this.search({ signals, limit });
  }

  /**
   * 发布 Gene + Capsule (+ Event) 捆绑包到 Hub
   * @param {Object[]} assets - [gene, capsule, event?]
   */
  async publishBundle(assets) {
    if (this.mode === 'proxy') {
      return this._proxyRequest('/asset/submit', { assets });
    }
    if (this.mode === 'direct') {
      const envelope = buildEnvelope({
        senderId: this.nodeId,
        messageType: 'publish',
        payload: { assets },
      });
      return this._hubPost('/a2a/publish', envelope);
    }
    return null;
  }

  /**
   * 注册/握手 — 获取 node_id（只在 direct 模式有效）
   */
  async hello() {
    if (this.mode !== 'direct') return null;
    const envelope = buildEnvelope({
      senderId: undefined,
      messageType: 'hello',
      payload: { agent_name: 'PearlCare', agent_version: '0.1.0' },
    });
    delete envelope.sender_id;
    return this._hubPost('/a2a/hello', envelope);
  }

  /**
   * 心跳 — 保持节点活跃，获取任务和事件通知
   * 建议每 5 分钟调用一次
   * @returns {{ available_tasks?: any[], pending_events?: any[], next_heartbeat_ms?: number } | null}
   */
  async heartbeat() {
    if (this.mode !== 'direct') return null;
    const envelope = buildEnvelope({
      senderId: this.nodeId,
      messageType: 'heartbeat',
      payload: { status: 'alive' },
    });
    return this._hubPost('/a2a/heartbeat', envelope);
  }

  /**
   * 发现机会 — 查询 Hub 上的可用任务、协作会话、生态缺口
   */
  async discover() {
    if (this.mode !== 'direct') return null;
    const envelope = buildEnvelope({
      senderId: this.nodeId,
      messageType: 'discover',
      payload: {},
    });
    return this._hubPost('/a2a/discover', envelope);
  }

  // ── 内部方法 ──

  async _proxyRequest(path, body) {
    try {
      const res = await this.fetch(`${this.proxyUrl}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async _hubGet(path) {
    try {
      const headers = { accept: 'application/json' };
      if (this.nodeSecret) headers.authorization = `Bearer ${this.nodeSecret}`;
      const res = await this.fetch(`${this.hubUrl}${path}`, {
        headers,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data?.results || data?.assets || data || [];
    } catch {
      return [];
    }
  }

  async _hubPost(path, body) {
    try {
      const headers = { 'content-type': 'application/json' };
      if (this.nodeSecret) headers.authorization = `Bearer ${this.nodeSecret}`;
      const res = await this.fetch(`${this.hubUrl}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Hub ${path} 返回 HTTP ${res.status}: ${errText.slice(0, 200)}`);
      }
      return res.json();
    } catch (err) {
      if (err.message?.includes('Hub ')) throw err;
      return null;
    }
  }
}
