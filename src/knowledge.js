import fs from 'node:fs/promises';
import path from 'node:path';
import { buildIndex, queryIndex } from './knowledge-index.js';

/**
 * 信号 → 关键词字典
 * 用于在倒排索引中检索，比信号正则更细粒度。
 */
const SIGNAL_KEYWORDS = {
  quality_issue: ['坏', '故障', '质量', '异响', '漏水', '不能用', '不工作', '损坏', '不好使', '破损', '脱胶', '印刷', '开线'],
  logistics_issue: ['物流', '快递', '没收到', '延迟', '发货', '催', '拒收', '包裹', '丢件', '延误', '揽收'],
  refund_request: ['退款', '退货', '退钱', '运费', '邮费', '退款金额', '退款流程', '到付'],
  replacement_request: ['换货', '换新', '补发', '重新发', '换'],
  negative_emotion: ['投诉', '差评', '骗子', '垃圾', '生气', '愤怒', '差劲', '维权', '举报', '客服介入'],
  warranty: ['保修', '维修', '师傅', '上门', '安装', '售后', '维保', '三包'],
  pre_sales: ['推荐', '适合', '尺寸', '功率', '多少钱', '有货', '功能', '价格', '优惠', '打折', '活动', '促销'],
  general_customer_service: ['客服', '服务', '退换', '处理', '帮助', '售后'],
};

function collectKeywords(signals) {
  const kwSet = new Set();
  for (const sig of signals) {
    const kws = SIGNAL_KEYWORDS[sig];
    if (kws) for (const kw of kws) kwSet.add(kw);
  }
  // 兜底：至少用通用关键词
  if (kwSet.size === 0) {
    for (const kw of SIGNAL_KEYWORDS.general_customer_service) kwSet.add(kw);
  }
  return [...kwSet];
}

function flattenRules(json) {
  const entries = [];
  const categories = json?.categories || {};
  for (const [catName, items] of Object.entries(categories)) {
    for (const item of items) {
      entries.push({ ...item, category: catName });
    }
  }
  return entries;
}

function flattenQA(json) {
  return (json?.pairs || []).map((p) => ({
    question: p.question || '',
    answer: p.answer || '',
    source: p.source || '',
  }));
}

function flattenKnowledge(json) {
  return (json?.entries || []).map((e) => ({
    content: e.content || '',
    source: e.source || '',
  }));
}

function flattenSkills(json) {
  return (json?.scenarios || []).map((s) => ({
    content: s.content || '',
    source: s.source || '',
  }));
}

async function readJSON(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export class KnowledgeBase {
  #loaded = false;
  #loadPromise = null;
  #indexRules = null;
  #indexQA = null;
  #indexKnowledge = null;
  #indexSkills = null;

  /**
   * @param {Object} opts
   * @param {string} opts.dataDir              - JSON 数据目录路径
   * @param {Object} [opts.preloadedData]      - 预加载数据（测试用，跳过文件读取）
   */
  constructor({ dataDir, preloadedData } = {}) {
    this.dataDir = dataDir;
    this.preloadedData = preloadedData;
  }

  async ensureLoaded() {
    if (this.#loaded) return;
    if (this.#loadPromise) {
      await this.#loadPromise;
      return;
    }
    this.#loadPromise = this.load();
    await this.#loadPromise;
  }

  async load() {
    let rulesData, qaData, knowledgeData, skillsData;

    if (this.preloadedData) {
      rulesData = this.preloadedData.rules || null;
      qaData = this.preloadedData.qa || null;
      knowledgeData = this.preloadedData.knowledge || null;
      skillsData = this.preloadedData.skills || null;
    } else {
      const dir = this.dataDir;
      const [rules, qa, knowledge, skills] = await Promise.all([
        readJSON(path.join(dir, 'rules.json')),
        readJSON(path.join(dir, 'qa_pairs.json')),
        readJSON(path.join(dir, 'knowledge.json')),
        readJSON(path.join(dir, 'skill.json')),
      ]);
      rulesData = rules;
      qaData = qa;
      knowledgeData = knowledge;
      skillsData = skills;
    }

    const rulesEntries = rulesData ? flattenRules(rulesData) : [];
    const qaEntries = qaData ? flattenQA(qaData) : [];
    const knowledgeEntries = knowledgeData ? flattenKnowledge(knowledgeData) : [];
    const skillsEntries = skillsData ? flattenSkills(skillsData) : [];

    this.#indexRules = buildIndex(rulesEntries, (r) => `${r.category} ${r.content}`);
    this.#indexQA = buildIndex(qaEntries, (q) => `${q.question} ${q.answer}`);
    this.#indexKnowledge = buildIndex(knowledgeEntries, (k) => k.content);
    this.#indexSkills = buildIndex(skillsEntries, (s) => s.content);

    this.#loaded = true;
    return {
      rulesCount: rulesEntries.length,
      qaCount: qaEntries.length,
      knowledgeCount: knowledgeEntries.length,
      skillCount: skillsEntries.length,
    };
  }

  /**
   * 根据信号检索 4 层知识。
   *
   * @param {Object} opts
   * @param {string[]} opts.signals
   * @param {number} [opts.maxItems=8]  - 每层最多返回条目数
   * @returns {{ rules: any[], qa: any[], knowledge: any[], skills: any[] }}
   */
  retrieve({ signals, maxItems = 8 }) {
    const keywords = collectKeywords(signals);
    return {
      rules: this.#searchLayer('rules', keywords, maxItems),
      qa: this.#searchLayer('qa', keywords, maxItems),
      knowledge: this.#searchLayer('knowledge', keywords, maxItems),
      skills: this.#searchLayer('skills', keywords, maxItems),
    };
  }

  #searchLayer(layer, keywords, limit) {
    const idx =
      layer === 'rules' ? this.#indexRules :
      layer === 'qa' ? this.#indexQA :
      layer === 'knowledge' ? this.#indexKnowledge :
      this.#indexSkills;
    if (!idx?.entries?.length) return [];
    return queryIndex(idx, keywords).slice(0, limit)
      .map(r => ({ ...r.entry, _relevance: r.relevance }));
  }

  /**
   * 将检索结果格式化为可注入 instructions 的文本。
   *
   * @param {Object} results  - retrieve() 的返回值
   * @param {number} [maxChars=3000] - 最大字符数
   * @returns {string}
   */
  formatResults(results, maxChars = 3000) {
    const sections = [];
    let remaining = maxChars;

    const configs = [
      { key: 'rules', title: '适用规则/红线', fmt: (r) => `· ${(r.content || '').slice(0, 200)}` },
      { key: 'skills', title: '建议话术/技巧', fmt: (r) => `· ${(r.content || '').slice(0, 250)}` },
      { key: 'qa', title: '参考问答范例', fmt: (r) => `Q: ${(r.question || '').slice(0, 100)}\nA: ${(r.answer || '').slice(0, 200)}` },
      { key: 'knowledge', title: '领域知识', fmt: (r) => `· ${(r.content || '').slice(0, 200)}` },
    ];

    for (const { key, title, fmt } of configs) {
      const items = results[key];
      if (!items?.length) continue;
      const header = `【${title}】`;
      let body = header;
      let count = 0;
      for (const item of items) {
        const line = `\n${fmt(item)}`;
        if (body.length + line.length > remaining) break;
        body += line;
        count++;
      }
      if (count > 0) {
        sections.push(body);
        remaining -= body.length;
      }
    }

    return sections.length ? sections.join('\n') : '';
  }
}
