/**
 * Agent 基类
 *
 * 所有 Skill Agent 继承此类，获得：
 * - 统一的 model.generate() 封装
 * - 可选的 knowledgeBase 引用
 */

export class BaseAgent {
  /**
   * @param {Object} opts
   * @param {Object} opts.config     - 全局配置
   * @param {Object} opts.model      - 模型实例（ResponsesModel 或 mock）
   * @param {Object} [opts.knowledgeBase] - 知识库实例
   */
  constructor({ config, model, knowledgeBase } = {}) {
    this.config = config || {};
    this.model = model;
    this.knowledgeBase = knowledgeBase;
  }

  /** 调用模型，所有子类通过此方法发送请求 */
  async callModel({ instructions, input }) {
    return this.model.generate({ instructions, input });
  }
}
