export class ResponsesModel {
  constructor(config, fetchImpl = fetch) {
    this.config = config;
    this.fetch = fetchImpl;
  }

  async generate({ instructions, input }) {
    if (!this.config.apiKey) {
      throw new Error('缺少 OPENAI_API_KEY；请复制 .env.example 并配置模型密钥。');
    }
    const messages = [];
    if (instructions) messages.push({ role: 'system', content: instructions });
    messages.push({ role: 'user', content: input });

    const response = await this.fetch(`${this.config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.config.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: this.config.name,
        messages,
        temperature: 0.7,
        max_tokens: 2048,
      }),
    });
    if (!response.ok) throw new Error(`模型请求失败：HTTP ${response.status} ${await response.text()}`);
    const body = await response.json();
    const text = body.choices?.[0]?.message?.content;
    if (!text) throw new Error('模型响应中没有内容。');
    return text;
  }
}
