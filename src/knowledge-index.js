/**
 * 倒排索引 — 中文关键词检索
 *
 * 与 store.recallLocal 的风格一致：关键词匹配，无外部依赖，
 * 可后续升级为向量检索而不影响调用方。
 */

const CJK_RE = /[一-鿿㐀-䶿]/;
const ALNUM_RE = /[a-zA-Z0-9]/;
const WORD_RE = /[一-鿿㐀-䶿]|[a-zA-Z0-9]+/g;

/**
 * 将文本拆分为检索 token 列表。
 * - 每个汉字独立为一个 token
 * - 连续的英文字母/数字保留为一个 token
 * - 过滤纯符号、空白、空 token
 */
export function tokenize(text) {
  if (!text) return [];
  const tokens = [];
  for (const match of text.matchAll(WORD_RE)) {
    const w = match[0];
    if (CJK_RE.test(w)) {
      tokens.push(w);
    } else if (ALNUM_RE.test(w)) {
      const lower = w.toLowerCase();
      if (lower.length >= 2) tokens.push(lower);
    }
  }
  return tokens;
}

/**
 * 为条目列表构建倒排索引。
 *
 * @param {Array} entries     - 知识条目数组
 * @param {Function} fieldFn  - (entry) => string，提取要索引的文本
 * @returns {{ entries: Array, index: Map<string, Set<number>> }}
 */
export function buildIndex(entries, fieldFn) {
  const index = new Map();
  for (let i = 0; i < entries.length; i++) {
    const text = fieldFn(entries[i]);
    const tokens = tokenize(text);
    const seen = new Set();
    for (const token of tokens) {
      if (seen.has(token)) continue;
      seen.add(token);
      let postings = index.get(token);
      if (!postings) {
        postings = new Set();
        index.set(token, postings);
      }
      postings.add(i);
    }
  }
  return { entries, index };
}

/**
 * 在倒排索引中查询关键词，返回命中条目及相关性。
 *
 * @param {{ entries: Array, index: Map<string, Set<number>> }} idxData
 * @param {string[]} keywords  - 要匹配的关键词列表
 * @returns {{ entry: any, relevance: number }[]}  按 relevance 降序排列
 */
export function queryIndex(idxData, keywords) {
  if (!keywords.length || !idxData.entries.length) return [];

  const { entries, index } = idxData;
  const scored = new Map();

  for (const kw of keywords) {
    const tokens = tokenize(kw);
    for (const token of tokens) {
      const postings = index.get(token);
      if (!postings) continue;
      for (const i of postings) {
        scored.set(i, (scored.get(i) || 0) + 1);
      }
    }
  }

  return [...scored.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([i, relevance]) => ({ entry: entries[i], relevance }));
}
