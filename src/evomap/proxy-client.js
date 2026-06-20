export class EvoMapProxyClient {
  constructor({ proxyUrl, fetchImpl = fetch, timeoutMs = 2500 } = {}) {
    this.proxyUrl = proxyUrl;
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  get available() { return Boolean(this.proxyUrl); }

  async request(path, body) {
    if (!this.proxyUrl) return null;
    const response = await this.fetch(`${this.proxyUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error(`EvoMap Proxy ${path} 返回 HTTP ${response.status}`);
    return response.json();
  }

  async search({ query, signals, limit = 3 }) {
    try {
      const body = query ? { query: query.slice(0, 200), type: 'Capsule', limit } : { signals, limit };
      const result = await this.request('/asset/search', body);
      return result?.results || result?.assets || [];
    } catch {
      return [];
    }
  }

  async submitBundle(assets) {
    if (!this.proxyUrl) throw new Error('EvoMap Proxy 未运行，无法发布。');
    return this.request('/asset/submit', { assets });
  }
}
