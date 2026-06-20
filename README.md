# PearlCare · 自进化客服智能体

> 基于多智能体协作 + EvoMap 进化协议 + 七层数据架构的电商客服 AI 系统

[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.12-brightgreen)](https://nodejs.org)
[![EvoMap](https://img.shields.io/badge/EvoMap-GEP%20A2A-purple)](https://evomap.ai)

## 概述

PearlCare 不是一个"通用聊天机器人"。它是一个**有边界、有判断、有反馈、有进化记录**的客服系统。

核心设计遵循 **PRD 七层数据架构**：

```
① Rules 规则层 ── 平台规范、违禁词、承诺边界、补偿权限
② Knowledge 知识层 ── 商品参数、售后政策、证据要求
③ SOP 流程层 ── 保修、配件、换货、物流等后台操作流程
④ Reference 案例层 ── 高转化对话、失败案例、人工改写样本
⑤ Skill Schema 层 ── 每个智能体的输入/输出/依赖/校验
⑥ EvoMap 经验层 ── 基因/胶囊/进化事件/复用记录
⑦ Metrics 评估层 ── 转化率、解决率、改写率、接管率、差评率
```

## 六智能体协作管线

```
客户消息
  │
  ▼
┌──────────────────────┐
│  总控智能体           │  风险判断 · 管线编排 · 分流
└──────────┬───────────┘
           │
     ┌─────┴─────┐
     ▼           ▼
┌─────────┐ ┌─────────┐
│ 意图识别 │ │ 问题分类 │  并联运行
└────┬────┘ └────┬────┘
     └─────┬─────┘
           ▼
     ┌──────────┐
     │ 方案决策  │
     └────┬─────┘
          ▼
     ┌──────────┐
     │ 话术生成  │
     └────┬─────┘
          ▼
      客户回复

反馈路径: 人工改写 → 经验抽取 → 基因/胶囊 → Evolver → Hub
高风险路径: 检测到12315/律师/媒体等关键词 → 0ms直接升级人工
```

## 快速开始

### 前提条件

- Node.js >= 22.12
- DeepSeek API Key（或其他兼容 OpenAI 接口的模型）

### 安装运行

```bash
# 1. 克隆项目
git clone https://github.com/your-username/pearlcare.git
cd pearlcare

# 2. 安装依赖
npm install

# 3. 配置环境
cp .env.example .env
# 编辑 .env，填入你的模型 API Key

# 4. 启动 Web Demo
node web-demo.js
# 浏览器打开 http://localhost:3456
```

### 命令行模式

```bash
# 单轮问答
npm run ask -- --message "洗衣机脱水时一直乱跳，怎么办？"

# 交互对话
npm start

# 人工反馈 + 触发进化
npm run feedback -- \
  --turn-id turn_xxx \
  --rewrite "很抱歉影响使用，请先提供一段脱水时的视频和订单号" \
  --score 0.95 \
  --tags quality_issue,missing_evidence \
  --weakness "缺少证据收集与排查步骤"
```

## 项目结构

```
src/
├── agent.js              # PearlCareAgent 入口（委托给总控）
├── app.js                # DI 容器
├── config.js             # 配置加载
├── model.js              # 模型调用（兼容 OpenAI/DeepSeek）
├── knowledge.js          # 知识库（倒排索引 + 4层检索）
├── knowledge-index.js    # 倒排索引引擎
├── evolver.js            # Evolver 子进程调度
├── evomap/
│   ├── hub-client.js     # EvoMap Hub A2A 直连客户端
│   ├── proxy-client.js   # EvoMap Proxy 客户端
│   ├── store.js          # 本地存储 + GEP 召回
│   └── assets.js         # Gene/Capsule/Event 构造
├── agents/
│   ├── base.js           # 智能体基类
│   ├── schema.js         # 共享类型定义
│   ├── orchestrator.js   # 总控智能体
│   ├── intent-agent.js   # 意图识别
│   ├── classifier-agent.js # 问题分类
│   ├── decision-agent.js # 方案决策
│   ├── speech-agent.js   # 话术生成
│   └── extraction-agent.js # 经验抽取
└── cli.js                # CLI 入口

test/
├── agent.test.js
└── agents/
    ├── intent.test.js
    ├── classifier.test.js
    ├── decision.test.js
    ├── speech.test.js
    ├── extraction.test.js
    └── orchestrator.test.js
```

## EvoMap 集成

PearlCare 通过 GEP A2A 协议连接 EvoMap Hub：

- **召回**：每轮对话从 Hub 拉取相关 Capsule 作为推理参考
- **发布**：人工改写后，Gene + Capsule 捆绑包可发布到 Hub
- **进化**：本地 Evolver 运行进化周期，生成新建议注入下一轮

```bash
# 获取 Hub 凭证（注册节点）
curl -X POST https://evomap.ai/a2a/hello \
  -H 'Content-Type: application/json' \
  -d '{"protocol":"gep-a2a","protocol_version":"1.0.0","message_type":"hello","message_id":"msg_1","timestamp":"2024-01-01T00:00:00Z","payload":{"agent_name":"PearlCare"}}'

# 将返回的 node_secret 填入 .env
EVOMAP_NODE_SECRET=<你的密钥>
```

## 知识库

内置家电类客服知识库（`客服规则数据合集包/`）：

| 层级 | 文件 | 条目数 |
|------|------|--------|
| 规则 Rules | rules.json | 60 条 |
| 问答 QA | qa_pairs.json | 79 对 |
| 知识 Knowledge | knowledge.json | 20 条 |
| 话术 Skills | skill.json | 176 条 |

## 许可证

MIT License

---

**Built with** EvoMap GEP Protocol · DeepSeek · Node.js
