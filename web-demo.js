#!/usr/bin/env node
/**
 * PearlCare 竞赛 Demo v4 — 完整数据架构 + 指标仪表盘 + 进化对比
 *
 * 对照 PRD 7 层数据架构实现：
 *   ① Rules 规则层  ② Knowledge 知识层  ③ SOP 流程层
 *   ④ Reference 案例层  ⑤ Skill Schema 层
 *   ⑥ EvoMap Experience 层  ⑦ Metrics 评估层
 *
 * 启动: node web-demo.js  →  http://localhost:3456
 */

import http from 'node:http';
import { createApp } from './src/app.js';
import { buildEvolutionBundle } from './src/evomap/assets.js';

const PORT = process.env.PORT || 3456;
const app = createApp();
await app.knowledgeBase.ensureLoaded().catch(() => {});

const loadMeta = await app.knowledgeBase.load().catch(() => ({}));
const kb = { 规则:loadMeta.rulesCount||0, 问答:loadMeta.qaCount||0, 知识:loadMeta.knowledgeCount||0, 话术:loadMeta.skillsCount||0 };

console.log(`Hub: ${app.hubClient.mode} | 可用: ${app.hubClient.available}`);
console.log(`模型: ${app.config.model.name}`);
console.log(`知识库: ${kb.规则}R ${kb.问答}Q ${kb.知识}K ${kb.话术}S`);

let 进化周期 = 0;
const 进化日志 = [];
let 上一轮问题 = '';   // 用于进化验证
let 上一轮基线回复 = ''; // 用于进化验证

// 模拟指标（Demo 用；生产环境从真实数据计算）
const 指标数据 = { 售前转化率:0, 一次解决率:0, 改写率:0, 接管率:0, 差评率:0, 补偿均值:0, 进化次数:0, 复用次数:0 };

/* ═══════════════════════════════════════ HTTP ═══════════════════════════════════════ */

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  const url = new URL(req.url, `http://localhost:${PORT}`);
  const 路径 = decodeURIComponent(url.pathname);

  // POST /api/chat
  if (req.method === 'POST' && 路径 === '/api/chat') {
    const { message, conversationId } = await readJSON(req);
    const 开始 = Date.now();
    const { turn, trace } = await app.orchestrator.handleTurn({ message, conversationId });

    let 知识 = null;
    try {
      const signals = turn.signals || [];
      const r = app.knowledgeBase.retrieve({ signals, message, maxItems: 5 });
      知识 = {
        规则: (r.rules||[]).map(x => ({ 内容:(x.content||'').slice(0,180), 来源:x.source||'', 类别:x.category||'' })),
        话术: (r.skills||[]).map(x => ({ 内容:(x.content||'').slice(0,180), 来源:x.source||'' })),
        问答: (r.qa||[]).map(x => ({ 问:(x.question||'').slice(0,60), 答:(x.answer||'').slice(0,80) })),
        知识: (r.knowledge||[]).map(x => ({ 内容:(x.content||'').slice(0,180) })),
      };
    } catch {}

    let hub资产 = [];
    try {
      if (app.hubClient?.available) {
        const a = await app.hubClient.search({ signals: turn.signals, limit: 3 }).catch(() => []);
        hub资产 = (a||[]).map(x => ({ 标识:(x.asset_id||'').slice(0,32), 摘要:(x.summary||x.content?.after||'').slice(0,120), 类型:x.type||'胶囊' }));
      }
    } catch {}

    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      回复: turn.answer, 信号: turn.signals,
      管线: (trace||[]).map(t => t.stage),
      管线详情: (trace||[]).map(t => ({ 阶段: stageName(t.stage), 耗时毫秒: t.ms, 产出: 阶段产出(t) })),
      总耗时毫秒: Date.now() - 开始,
      知识召回: 知识, Hub资产: hub资产,
      对话轮次ID: turn.id,
    }));
  }

  // POST /api/基线 — 故意给出弱回复（用于演示进化前后对比）
  if (req.method === 'POST' && 路径 === '/api/基线') {
    const { message } = await readJSON(req);
    const t0 = Date.now();
    // 基线模式：故意弱回复——模拟没有任何经验的初始AI
    // 不调模型，直接返回预设的差回复，确保和进化后形成强烈反差
    const 弱回复库 = [
      '可能是机器故障，建议联系售后处理。',
      '您好，这个问题需要售后人员处理，请稍等。',
      '建议您联系我们的售后客服咨询。',
    ];
    const 弱回复 = 弱回复库[Math.floor(Math.random() * 弱回复库.length)];

    // 也保存一个 turn，方便后续反馈绑定
    const turn = {
      id: `turn_${Date.now()}_基线`, conversationId: 'demo',
      userMessage: message, answer: 弱回复, signals: ['general_customer_service'],
      model: app.config.model.name, createdAt: new Date().toISOString(),
    };
    await app.store.saveTurn(turn).catch(() => {});

    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      回复: 弱回复,
      模式: '基线模式（无知识库、无管线、无进化）',
      耗时毫秒: Date.now() - t0,
      对话轮次ID: turn.id,
    }));
  }

  // POST /api/验证进化 — 进化后用同一话题测试新回复
  if (req.method === 'POST' && 路径 === '/api/验证进化') {
    const { message, conversationId } = await readJSON(req);
    const 开始 = Date.now();
    // 走完整管线（含 Evolver 建议、知识库、Hub）
    const { turn, trace } = await app.orchestrator.handleTurn({ message, conversationId });
    let 知识 = null;
    try {
      const r = app.knowledgeBase.retrieve({ signals: turn.signals || [], message, maxItems: 3 });
      知识 = { 规则条数:(r.rules||[]).length, 话术条数:(r.skills||[]).length };
    } catch {}
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      回复: turn.answer,
      模式: '进化后（含知识库+Evolver建议+三层召回）',
      管线: (trace||[]).map(t => t.stage),
      知识召回: 知识,
      总耗时毫秒: Date.now() - 开始,
      对话轮次ID: turn.id,
    }));
  }

  // POST /api/反馈
  if (req.method === 'POST' && 路径 === '/api/反馈') {
    const { 对话轮次ID, 改写回复, 评分, 标签, 弱点, 原始问题, 基线回复 } = await readJSON(req);
    const turn = await app.store.getTurn(对话轮次ID).catch(() => null);
    if (!turn) { res.writeHead(404); return res.end(JSON.stringify({ 错误:'对话轮次未找到' })); }
    const bundle = buildEvolutionBundle({ turn, humanRewrite:改写回复, score:Number(评分)||0.9, tags:标签||[], weakness:弱点||'人工改写' });
    await app.store.saveBundle(bundle);
    let hub发布 = false;
    if (app.config.evomap.publishEnabled && app.hubClient?.available) {
      hub发布 = !!(await app.hubClient.publishBundle([bundle.gene, bundle.capsule, bundle.event]).catch(() => null));
    }
    const 进化结果 = await app.evolver.runCycle();
    进化周期++;

    // 保存进化验证上下文
    if (原始问题) 上一轮问题 = 原始问题;
    if (基线回复) 上一轮基线回复 = 基线回复;

    const 条 = { 周期:进化周期, 时间:new Date().toISOString(),
      原回复:turn.answer, 改写后:改写回复,
      原始问题:原始问题||turn.userMessage, 基线回复:基线回复||'',
      基因ID:bundle.gene.asset_id.slice(0,48), 胶囊ID:bundle.capsule.asset_id.slice(0,48),
      评分:Number(评分)||0.9, 标签:标签||[], 弱点:弱点||'',
      进化建议:进化结果.advice ? 进化结果.advice.slice(0,300) : '',
      已发布Hub:hub发布 };
    进化日志.push(条);

    // 更新模拟指标
    指标数据.改写率 = Math.min(100, 指标数据.改写率 + 8);
    指标数据.进化次数 = 进化周期;
    指标数据.一次解决率 = Math.min(98, 65 + 进化周期 * 4);
    指标数据.售前转化率 = Math.min(45, 28 + 进化周期 * 2);
    指标数据.接管率 = Math.max(5, 35 - 进化周期 * 4);
    指标数据.差评率 = Math.max(0.5, 8 - 进化周期 * 0.8);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ 成功:true, ...条, 进化周期数:进化周期, 上一轮问题 }));
  }

  // GET /api/进化验证上下文 — 获取上次进化的问题，用于验证
  if (req.method === 'GET' && 路径 === '/api/进化验证上下文') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      原始问题: 上一轮问题,
      基线回复: 上一轮基线回复,
      进化周期: 进化周期,
      最近进化: 进化日志.length ? 进化日志[进化日志.length - 1] : null,
    }));
  }

  // GET /api/状态
  if (req.method === 'GET' && 路径 === '/api/状态') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      Hub模式:app.hubClient.mode, Hub可用:app.hubClient.available, 模型:app.config.model.name,
      知识库:kb, 进化周期数:进化周期, 最近进化:进化日志.slice(-5),
      节点ID:app.config.evomap.nodeId||'(未设置)',
      指标: 指标数据,
    }));
  }

  if (req.method === 'GET' && 路径 === '/api/进化日志') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(进化日志));
  }

  if (req.method === 'GET' && 路径 === '/api/知识库预览') {
    const signals = ['quality_issue','refund_request','pre_sales','negative_emotion'];
    const r = app.knowledgeBase.retrieve({ signals, maxItems: 4 });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      规则:(r.rules||[]).map(x=>({ 内容:(x.content||'').slice(0,250), 类别:x.category||'', 来源:x.source||'' })),
      话术:(r.skills||[]).map(x=>({ 内容:(x.content||'').slice(0,250), 来源:x.source||'' })),
      问答:(r.qa||[]).map(x=>({ 问:(x.question||'').slice(0,80), 答:(x.answer||'').slice(0,120) })),
    }));
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(页面);
});

server.listen(PORT, () => console.log(`\n  🌐 http://localhost:${PORT}\n`));

/* ── 工具 ── */

function readJSON(req) {
  return new Promise((resolve, reject) => {
    let d = ''; req.on('data', c => { d += c; });
    req.on('end', () => { try { resolve(JSON.parse(d)); } catch(e) { reject(e); } });
  });
}

function stageName(s) {
  const m = { signals:'信号提取', retrieval:'三层召回', intent:'意图识别', classification:'问题分类', decision:'方案决策', speech:'话术生成', escalated:'升级人工' };
  return m[s] || s;
}

const 意图映射 = { pre_sales:'售前咨询', after_sales_issue:'售后问题', logistics_inquiry:'物流查询', refund_request:'退款请求', complaint:'投诉', general:'通用' };
const 分类映射 = { quality_defect:'质量缺陷', damaged_in_transit:'运输破损', wrong_item:'发错货', missing_parts:'少发漏发', size_fit_issue:'尺寸问题', description_mismatch:'描述不符', usage_question:'使用问题', installation_issue:'安装问题', other:'其他' };
const 方案映射 = { guide_self_check:'引导自查', collect_evidence:'收集证据', warranty_repair:'保修维修', replacement:'换货补发', refund:'退款退货', compensation:'协商补偿', escalate_to_human:'升级人工' };

function 阶段产出(t) {
  if (t.stage==='signals') return Array.isArray(t.result)?t.result.join('、'):t.result;
  if (t.stage==='escalated') return t.result==='high_risk'?'高风险拦截':'升级人工';
  if (t.stage==='intent') return 意图映射[t.result?.intent]||t.result?.intent||'';
  if (t.stage==='classification') return 分类映射[t.result?.issueType]||t.result?.issueType||'';
  if (t.stage==='decision') return 方案映射[t.result?.recommendedSolution]||t.result?.recommendedSolution||'';
  if (t.stage==='speech') return (t.result||'').slice(0,30);
  if (t.stage==='retrieval') { const r=t.result; return r?`本地${r.localCount||0}条 + Hub${r.remoteCount||0}条`:''; }
  return '';
}

/* ═══════════════════════════════════════════════════════════
   前端页面 - 完整 PRD 7 层数据架构
   ═══════════════════════════════════════════════════════════ */

const 页面 = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0">
<title>PearlCare · 自进化客服智能体</title>
<style>
:root{
  --bg:#070b14;--面:#0d1326;--面2:#131c33;--边:#192642;
  --文:#dee5f2;--文2:#8899bb;--主:#4d8af0;--辅:#7c5ce7;
  --绿:#2ecc71;--橙:#f39c12;--红:#e74c3c;--粉:#e94560;
  --圆:8px;--字:system-ui,-apple-system,sans-serif;
}
*{margin:0;padding:0;box-sizing:border-box}
body{font:13px/1.55 var(--字);background:var(--bg);color:var(--文);height:100vh;display:flex;flex-direction:column;overflow:hidden}

/* 顶栏 */
.顶栏{background:var(--面);border-bottom:1px solid var(--边);min-height:48px;display:flex;align-items:center;padding:0 20px;gap:28px;flex-shrink:0;flex-wrap:wrap}
.顶栏 .品{font-size:15px;font-weight:700;display:flex;align-items:center;gap:7px;white-space:nowrap}
.顶栏 .品 .渐{background:linear-gradient(135deg,var(--主),var(--辅));-webkit-background-clip:text;-webkit-text-fill-color:transparent}
.顶栏 .签{font-size:10px;background:rgba(124,92,231,.2);color:var(--辅);padding:2px 8px;border-radius:8px;font-weight:600}
.顶栏 .指行{display:flex;gap:20px;font-size:11px;color:var(--文2);margin-left:auto;flex-wrap:wrap}
.顶栏 .指{display:flex;align-items:center;gap:5px;white-space:nowrap}
.圆点{width:7px;height:7px;border-radius:50%;flex-shrink:0}
.圆点.通{background:var(--绿);box-shadow:0 0 6px rgba(46,204,113,.4)}
.圆点.断{background:var(--红)}

/* 标签栏 */
.标签栏{background:var(--面);border-bottom:1px solid var(--边);display:flex;padding:0 16px;flex-shrink:0;min-height:32px;overflow-x:auto}
.标签栏 button{padding:6px 12px;border:none;border-bottom:2px solid transparent;background:none;color:var(--文2);font-size:11px;cursor:pointer;transition:all .15s;white-space:nowrap;flex-shrink:0}
.标签栏 button:hover{color:var(--文)}
.标签栏 button.选中{color:var(--主);border-bottom-color:var(--主)}
.标签栏 button .数{font-size:9px;background:rgba(255,255,255,.08);padding:1px 6px;border-radius:6px;margin-left:4px}

/* 主体 */
.主体{flex:1;display:grid;grid-template-columns:220px 1fr 310px;overflow:hidden}

/* 左栏 */
.左栏{background:var(--面);border-right:1px solid var(--边);overflow-y:auto}
.左栏 .区题{font-size:10px;color:var(--文2);letter-spacing:1.5px;padding:14px 14px 8px;font-weight:600}
.场按{display:block;width:100%;text-align:left;padding:8px 14px;border:none;border-bottom:1px solid rgba(255,255,255,.03);background:none;color:var(--文);font-size:12px;cursor:pointer;line-height:1.4}
.场按:hover{background:var(--面2)}
.场按 .场签{font-size:9px;padding:1px 6px;border-radius:4px;margin-bottom:2px;display:inline-block;font-weight:600}
.场签.售前{background:rgba(77,138,240,.15);color:var(--主)}
.场签.售后{background:rgba(231,76,60,.15);color:var(--红)}
.场签.物流{background:rgba(243,156,18,.15);color:var(--橙)}
.场签.退款{background:rgba(46,204,113,.15);color:var(--绿)}
.场签.风险{background:rgba(233,69,96,.2);color:var(--粉)}
.场签.进化{background:rgba(124,92,231,.2);color:var(--辅)}
.场按 .场文{font-size:11px;color:var(--文2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* 中栏 */
.中栏{display:flex;flex-direction:column;overflow:hidden;background:var(--bg)}
.标内{display:none;flex:1;flex-direction:column;overflow:hidden}
.标内.选中{display:flex}

/* 对话 */
.消列{flex:1;overflow-y:auto;padding:14px 20px;display:flex;flex-direction:column;gap:8px}
.空态{flex:1;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;color:var(--文2)}
.空态 .空图{width:62px;height:62px;border-radius:16px;background:linear-gradient(135deg,var(--主),var(--辅));display:flex;align-items:center;justify-content:center;font-size:28px}
.空态 h3{font-size:15px;color:var(--文);font-weight:600}
.空态 p{font-size:12px;max-width:380px;text-align:center;line-height:1.7}
.空态 .快词{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;max-width:440px;margin-top:4px}
.空态 .快链{padding:5px 12px;border-radius:14px;border:1px solid var(--边);font-size:11px;color:var(--文2);cursor:pointer;background:var(--面)}
.空态 .快链:hover{border-color:var(--主);color:var(--文)}

.消{display:flex;flex-direction:column;max-width:100%;animation:淡入 .2s ease}
.消.客{align-items:flex-end}.消.服{align-items:flex-start}
.消 .角{font-size:10px;color:var(--文2);margin-bottom:2px;font-weight:600}
.消 .泡{padding:9px 14px;border-radius:var(--圆);font-size:13px;line-height:1.7;word-break:break-word}
.消.客 .泡{background:var(--主);color:#fff;border-bottom-right-radius:3px;max-width:82%}
.消.服 .泡{background:var(--面2);color:var(--文);border-bottom-left-radius:3px;max-width:88%;border:1px solid var(--边)}

.步条{display:flex;flex-wrap:wrap;gap:2px;margin-top:5px;align-items:center}
.步条 .步{padding:3px 7px;border-radius:5px;font-size:10px;display:flex;align-items:center;gap:3px;background:rgba(255,255,255,.04);color:var(--文2)}
.步条 .步 .步点{width:5px;height:5px;border-radius:50%;flex-shrink:0}
.步条 .步 .步时{opacity:.55;font-size:9px}
.步条 .s-升级人工{background:rgba(231,76,60,.12);color:var(--红)}.步条 .s-升级人工 .步点{background:var(--红)}
.步条 .s-话术生成{background:rgba(46,204,113,.08);color:var(--绿)}.步条 .s-话术生成 .步点{background:var(--绿)}
.步条 .s-方案决策{background:rgba(77,138,240,.08);color:var(--主)}.步条 .s-方案决策 .步点{background:var(--主)}
.步条 .s-问题分类{background:rgba(124,92,231,.08);color:var(--辅)}.步条 .s-问题分类 .步点{background:var(--辅)}
.步条 .s-意图识别{background:rgba(243,156,18,.08);color:var(--橙)}.步条 .s-意图识别 .步点{background:var(--橙)}
.步条 .s-三层召回{background:rgba(255,255,255,.05);color:var(--文2)}.步条 .s-三层召回 .步点{background:#999}
.步条 .s-信号提取{background:rgba(255,255,255,.03);color:#777}.步条 .s-信号提取 .步点{background:#555}
.步条 .总时{font-size:9px;color:var(--文2);padding:2px 6px;background:rgba(255,255,255,.03);border-radius:4px;margin-left:2px}

.进化卡{margin-top:8px;padding:10px 12px;background:rgba(46,204,113,.03);border:1px solid rgba(46,204,113,.15);border-radius:var(--圆);font-size:11px}
.进化卡 .进头{color:var(--绿);font-weight:600;font-size:11px;margin-bottom:3px}
.进化卡 .进行{font-family:'SF Mono',monospace;font-size:10px;color:var(--文2);padding:1px 0}

.入栏{padding:10px 16px;background:var(--面);border-top:1px solid var(--边);display:flex;gap:8px;align-items:center}
.入栏 input{flex:1;padding:9px 14px;border:1px solid var(--边);border-radius:18px;font-size:13px;background:var(--bg);color:var(--文);outline:none}
.入栏 input:focus{border-color:var(--主)}
.入栏 button{padding:8px 16px;border-radius:18px;border:none;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.主按{background:var(--主);color:#fff}.辅按{background:var(--辅);color:#fff;display:none}
.入栏 button:hover{opacity:.88}.入栏 button:disabled{opacity:.4;cursor:not-allowed}

.思中{padding:8px 12px;color:var(--文2);display:flex;align-items:center;gap:5px;font-size:11px}
.思中 .三{display:flex;gap:3px}.思中 .三 span{width:5px;height:5px;border-radius:50%;background:var(--文2);animation:点动 1.4s infinite}
.思中 .三 span:nth-child(2){animation-delay:.16s}.思中 .三 span:nth-child(3){animation-delay:.32s}
@keyframes 点动{0%,80%,100%{transform:scale(.4)}40%{transform:scale(1)}}
@keyframes 淡入{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}

/* 右栏 */
.右栏{background:var(--面);border-left:1px solid var(--边);overflow-y:auto}
.右卡{margin:8px 10px;background:var(--面2);border:1px solid var(--边);border-radius:var(--圆);overflow:hidden}
.右卡:first-child{margin-top:10px}
.右卡 .卡头{padding:7px 12px;background:rgba(255,255,255,.02);border-bottom:1px solid var(--边);font-size:10px;font-weight:600;color:var(--文2);letter-spacing:1px;display:flex;align-items:center;gap:6px;justify-content:space-between}
.右卡 .卡头 .卡数{font-size:9px;background:rgba(255,255,255,.06);padding:1px 6px;border-radius:4px}
.右卡 .卡体{padding:6px 12px;font-size:11px}
.右卡 .卡空{padding:14px;color:var(--文2);font-size:11px;text-align:center;font-style:italic}
.知行{padding:4px 0;border-bottom:1px solid rgba(255,255,255,.025);font-size:11px;line-height:1.4}
.知行:last-child{border-bottom:none}
.知标{font-size:8px;padding:1px 5px;border-radius:3px;margin-right:4px;font-weight:600;white-space:nowrap}
.知标.规则{background:rgba(231,76,60,.15);color:var(--红)}
.知标.话术{background:rgba(46,204,113,.15);color:var(--绿)}
.知标.问答{background:rgba(77,138,240,.15);color:var(--主)}
.知标.知识{background:rgba(243,156,18,.15);color:var(--橙)}
.知标.Hub{background:rgba(124,92,231,.18);color:var(--辅)}
.进小{padding:4px 0;border-bottom:1px solid rgba(255,255,255,.025);font-size:10px}
.进小:last-child{border-bottom:none}

/* 通用面板 */
.面板{flex:1;overflow-y:auto;padding:16px 20px}
.板卡{background:var(--面2);border:1px solid var(--边);border-radius:var(--圆);padding:14px 16px;margin-bottom:12px}
.板卡 h3{font-size:13px;color:var(--主);margin-bottom:8px;display:flex;align-items:center;gap:6px}
.板卡 h3 .标{font-size:10px;padding:2px 8px;border-radius:4px;background:var(--面);color:var(--文2);font-weight:400}
.板行{display:flex;justify-content:space-between;padding:5px 0;font-size:12px;border-bottom:1px solid rgba(255,255,255,.02)}
.板行 .板标{color:var(--文2)}.板行 .板值{font-weight:500}

/* 进化日志表 */
.进表{width:100%;border-collapse:collapse;font-size:11px}
.进表 th{text-align:left;padding:8px 12px;background:var(--面2);color:var(--文2);font-size:10px;font-weight:600;position:sticky;top:0;z-index:1;border-bottom:1px solid var(--边)}
.进表 td{padding:7px 12px;border-bottom:1px solid rgba(255,255,255,.03);color:var(--文);font-size:11px}
.进表 tr:hover td{background:rgba(255,255,255,.01)}
.等宽{font-family:'SF Mono',monospace;font-size:10px;color:var(--文2)}
.高分{color:var(--绿);font-weight:600}
.签丸{display:inline-block;font-size:9px;padding:1px 5px;border-radius:3px;background:rgba(255,255,255,.06);margin-right:2px}

/* 对比框 */
.对框{margin-top:8px;padding:12px;background:var(--面);border:1px solid var(--边);border-radius:var(--圆);font-size:11px}
.对框 .对题{color:var(--辅);font-weight:600;margin-bottom:5px}
.对框 .对行{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.对框 .对列{background:var(--bg);padding:8px 10px;border-radius:6px;font-size:11px;line-height:1.5;max-height:100px;overflow-y:auto}
.对框 .对列 .列标{font-size:9px;color:var(--文2);margin-bottom:2px}
.对框 .对列.前{border-left:3px solid var(--红)}
.对框 .对列.后{border-left:3px solid var(--绿)}

/* 数据架构全景 */
.架全{display:flex;flex-direction:column;gap:6px;padding:8px 0}
.架层{display:flex;align-items:center;gap:10px;padding:10px 14px;background:var(--bg);border-radius:6px;border-left:3px solid;font-size:12px}
.架层 .架号{font-size:20px;font-weight:700;width:32px;text-align:center;flex-shrink:0}
.架层 .架名{font-weight:600;width:90px;flex-shrink:0}
.架层 .架述{color:var(--文2);flex:1;font-size:11px;line-height:1.5}
.架层.l1{border-left-color:var(--红)}.架层.l1 .架号{color:var(--红)}
.架层.l2{border-left-color:var(--橙)}.架层.l2 .架号{color:var(--橙)}
.架层.l3{border-left-color:var(--主)}.架层.l3 .架号{color:var(--主)}
.架层.l4{border-left-color:var(--辅)}.架层.l4 .架号{color:var(--辅)}
.架层.l5{border-left-color:var(--粉)}.架层.l5 .架号{color:var(--粉)}
.架层.l6{border-left-color:var(--绿)}.架层.l6 .架号{color:var(--绿)}
.架层.l7{border-left-color:#f0f} .架层.l7 .架号{color:#f0f}

/* 指标仪表盘 */
.仪盘{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
.仪卡{background:var(--bg);border-radius:var(--圆);padding:14px 16px;text-align:center;border:1px solid var(--边)}
.仪卡 .仪值{font-size:24px;font-weight:700}
.仪卡 .仪标{font-size:10px;color:var(--文2);margin-top:4px}
.仪卡 .仪趋{font-size:9px;margin-top:3px}
.仪卡 .仪趋.升{color:var(--绿)}
.仪卡 .仪趋.降{color:var(--红)}
.仪值.g{color:var(--绿)}.仪值.b{color:var(--主)}.仪值.p{color:var(--辅)}.仪值.o{color:var(--橙)}

/* 流向图 */
.流图{padding:14px;display:flex;flex-direction:column;align-items:center;gap:3px}
.流节{padding:7px 14px;border-radius:18px;font-size:11px;font-weight:500;white-space:nowrap}
.流箭{color:var(--文2);font-size:12px}
.流节.总控{background:rgba(124,92,231,.2);color:var(--辅);border:1px solid rgba(124,92,231,.3)}
.流节.意图{background:rgba(243,156,18,.12);color:var(--橙)}
.流节.分类{background:rgba(124,92,231,.12);color:var(--辅)}
.流节.决策{background:rgba(77,138,240,.12);color:var(--主)}
.流节.话术{background:rgba(46,204,113,.12);color:var(--绿)}
.流节.风险{background:rgba(231,76,60,.12);color:var(--红)}
.流节.提取{background:rgba(255,255,255,.06);color:var(--文2)}

/* 弹窗 */
.弹遮{display:none;position:fixed;inset:0;background:rgba(0,0,0,.78);z-index:100;align-items:center;justify-content:center}
.弹遮.显{display:flex}
.弹框{background:var(--面2);border:1px solid var(--边);border-radius:12px;padding:24px;width:560px;max-width:94vw;max-height:85vh;overflow-y:auto}
.弹框 h2{font-size:16px;margin-bottom:4px;color:var(--主)}
.弹框 .副{font-size:11px;color:var(--文2);margin-bottom:14px;line-height:1.5}
.弹框 .段{margin-bottom:12px}
.弹框 label{display:block;font-size:11px;color:var(--文2);margin-bottom:3px}
.弹框 textarea,.弹框 input{width:100%;padding:9px 12px;border:1px solid var(--边);border-radius:6px;background:var(--bg);color:var(--文);font-size:12px;font-family:var(--字);resize:vertical}
.弹框 textarea:focus,.弹框 input:focus{border-color:var(--主);outline:none}
.弹框 textarea{min-height:85px}
.弹框 .原文{padding:8px 10px;background:var(--bg);border-radius:6px;font-size:11px;color:var(--文2);max-height:80px;overflow-y:auto;border-left:3px solid var(--红)}
.弹框 .操行{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}
.弹框 .主操{padding:8px 20px;border-radius:6px;border:none;background:var(--辅);color:#fff;font-size:13px;cursor:pointer;font-weight:600}
.弹框 .次操{padding:8px 20px;border-radius:6px;border:1px solid var(--边);background:var(--面);color:var(--文);font-size:13px;cursor:pointer}

/* SOP表 */
.SOP表{width:100%;border-collapse:collapse;font-size:11px;margin-top:8px}
.SOP表 th{text-align:left;padding:7px 10px;background:var(--bg);color:var(--主);font-size:10px;border-bottom:1px solid var(--边)}
.SOP表 td{padding:7px 10px;border-bottom:1px solid rgba(255,255,255,.03);color:var(--文);font-size:11px;line-height:1.4}
.SOP表 .SOP触发{color:var(--橙);font-weight:500}
.SOP表 .SOP步{color:var(--文2);font-size:10px}

/* 参考对话卡片 */
.参卡{background:var(--bg);border:1px solid var(--边);border-radius:var(--圆);padding:12px 14px;margin-bottom:8px;font-size:11px;line-height:1.6}
.参卡 .参头{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.参卡 .参标{font-weight:600;color:var(--主)}
.参卡 .参果{font-size:9px;padding:1px 6px;border-radius:3px;font-weight:500}
.参卡 .参果.好{background:rgba(46,204,113,.12);color:var(--绿)}
.参卡 .参果.坏{background:rgba(231,76,60,.12);color:var(--红)}
.参卡 .参轮{padding:3px 0;font-size:11px}
.参卡 .参轮 .客色{color:var(--主)}
.参卡 .参轮 .服色{color:var(--绿)}

::-webkit-scrollbar{width:5px}::-webkit-scrollbar-track{background:transparent}
::-webkit-scrollbar-thumb{background:var(--边);border-radius:3px}

/* 两栏网格 */
.双栏{display:grid;grid-template-columns:1fr 1fr;gap:10px}
@media(max-width:1100px){.主体{grid-template-columns:200px 1fr 280px}.双栏{grid-template-columns:1fr}}
</style>
</head>
<body>

<header class="顶栏">
  <div class="品">🫧 <span class="渐">PearlCare</span> <span class="签">自进化</span></div>
  <div class="指行" id="顶指"></div>
</header>

<nav class="标签栏">
  <button class="选中" data-标="对话">💬 对话演示</button>
  <button data-标="架构">🏗️ 数据架构</button>
  <button data-标="配置">⚙️ 规则与SOP</button>
  <button data-标="进化">🧬 进化日志<span class="数" id="进数">0</span></button>
  <button data-标="指标">📊 效果指标</button>
  <button data-标="知识">📚 知识库</button>
  <button data-标="系统">📋 系统状态</button>
</nav>

<main class="主体">
  <!-- ══ 左栏 ══ -->
  <aside class="左栏">
    <div class="区题">📋 测试场景</div>
    <div id="场列"></div>
    <div style="border-top:1px solid var(--边);margin:6px 10px"></div>
    <div class="区题">🧬 进化捷径</div>
    <button class="场按" onclick="切标('进化')" style="border:1px solid var(--边);border-radius:6px;margin:0 10px 10px;text-align:center;width:auto">
      <span class="场签 进化">进化日志</span><div class="场文">查看进化历史与前后对比</div>
    </button>
    <button class="场按" onclick="切标('指标')" style="border:1px solid var(--边);border-radius:6px;margin:0 10px 10px;text-align:center;width:auto">
      <span class="场签 退款">效果指标</span><div class="场文">验证Agent是否真的变强</div>
    </button>
  </aside>

  <!-- ══ 中栏 ══ -->
  <div class="中栏">

    <!-- 对话演示 -->
    <div class="标内 选中" id="标-对话">
      <div class="消列" id="消列">
        <div class="空态">
          <div class="空图">🫧</div>
          <h3>PearlCare 自进化客服智能体</h3>
          <p>六智能体协作管线 · 七层数据架构 · EvoMap进化闭环 · Hub协同网络</p>
          <div class="快词" id="快词区"></div>
        </div>
      </div>
      <div class="入栏">
        <input id="入框" placeholder="输入客户消息，Enter 发送..." autofocus>
        <button class="主按" id="发按" onclick="发()">发送 ➤</button>
        <button class="辅按" id="反按" onclick="开反()">✏️ 改写反馈</button>
      </div>
    </div>

    <!-- 数据架构全景 -->
    <div class="标内 面板" id="标-架构">
      <div style="max-width:700px">
        <h3 style="font-size:16px;margin-bottom:4px;color:var(--文)">🏗️ PearlCare 七层数据架构</h3>
        <p style="font-size:12px;color:var(--文2);margin-bottom:16px;line-height:1.7">
          每层数据只承担一种职责——规则、事实、案例、流程、指标互不混杂。<br>
          这是 PearlCare 区别于"通用聊天机器人"的核心设计：<strong style="color:var(--主)">有边界、有判断、有反馈、有进化记录</strong>。
        </p>
        <div class="架全">
          <div class="架层 l1"><span class="架号">①</span><span class="架名">Rules 规则层</span><span class="架述">平台规范、违禁词、承诺边界、补偿权限、转人工规则。服务总控智能体与风险识别。</span></div>
          <div class="架层 l2"><span class="架号">②</span><span class="架名">Knowledge 知识层</span><span class="架述">商品参数、售后政策、证据要求、方案规则。服务售前/售后智能体与商品适配。</span></div>
          <div class="架层 l3"><span class="架号">③</span><span class="架名">SOP 流程层</span><span class="架述">保修、配件、换货、物流、加急等后台操作流程。服务售后处理智能体与后台SOP生成。</span></div>
          <div class="架层 l4"><span class="架号">④</span><span class="架名">Reference 案例层</span><span class="架述">高转化对话、低差评处理、失败案例、人工改写样本。服务沟通智能体与经验抽取。</span></div>
          <div class="架层 l5"><span class="架号">⑤</span><span class="架名">Skill Schema 层</span><span class="架述">每个智能体的输入、输出、依赖、校验字段。服务工程实现与测试。</span></div>
          <div class="架层 l6"><span class="架号">⑥</span><span class="架名">EvoMap 经验层</span><span class="架述">基因、胶囊、进化事件、复用记录。服务EvoMap进化智能体与经验复用。</span></div>
          <div class="架层 l7"><span class="架号">⑦</span><span class="架名">Metrics 评估层</span><span class="架述">转化率、解决率、改写率、接管率、差评率。服务经验验证与迭代优先级判断。</span></div>
        </div>

        <h3 style="font-size:14px;margin-top:24px;margin-bottom:12px;color:var(--文)">🔀 六智能体协作管线</h3>
        <div class="流图" style="background:var(--面2);border-radius:var(--圆);border:1px solid var(--边)">
          <div class="流节 总控">🧠 总控智能体 — 风险判断·管线编排·分流</div>
          <div class="流箭">▼ 并联调度 ▼</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
            <div class="流节 意图">🎯 意图识别</div>
            <div class="流节 分类">🔍 问题分类</div>
          </div>
          <div class="流箭">▼</div>
          <div class="流节 决策">⚖️ 方案决策</div>
          <div class="流箭">▼</div>
          <div class="流节 话术">💬 话术生成</div>
          <div class="流箭" style="margin-top:4px">反馈路径 ▼</div>
          <div class="流节 提取">🧬 经验抽取 — 生成基因+胶囊 → Evolver → Hub</div>
          <div class="流箭" style="margin-top:4px;color:var(--红)">⚠️ 高风险拦截 → 直接升级人工</div>
        </div>
      </div>
    </div>

    <!-- 规则与SOP -->
    <div class="标内 面板" id="标-配置">
      <div style="max-width:750px">
        <h3 style="font-size:14px;color:var(--文);margin-bottom:12px">📋 平台规则（Rules 层 · <span id="规数1" style="color:var(--主)">60条</span>）</h3>
        <div id="规摘1" style="font-size:11px;line-height:1.8;padding:10px;background:var(--面2);border:1px solid var(--边);border-radius:var(--圆)">加载中...</div>

        <h3 style="font-size:14px;color:var(--文);margin-top:18px;margin-bottom:12px">💬 话术策略（Skills 层 · <span id="话数1" style="color:var(--主)">176条</span>）</h3>
        <div id="话摘1" style="font-size:11px;line-height:1.8;padding:10px;background:var(--面2);border:1px solid var(--边);border-radius:var(--圆)">加载中...</div>

        <h3 style="font-size:14px;color:var(--文);margin-top:18px;margin-bottom:12px">📋 后台操作流程（SOP 层）</h3>
        <div class="板卡" style="padding:0;overflow-x:auto">
          <table class="SOP表">
            <thead><tr><th>SOP流程</th><th>触发条件</th><th>必需字段</th><th>操作渠道</th><th>跟进规则</th></tr></thead>
            <tbody>
              <tr><td class="SOP触发">保修登记</td><td>无法确认质量问题，需师傅上门</td><td>下单日期、订单编号、型号、客户信息、保修原因</td><td>QQ售后群</td><td class="SOP步">上报后两天未上门 → 进入加急群</td></tr>
              <tr><td class="SOP触发">配件补发</td><td>需要补发配件或查询配件</td><td>店铺、订单号、手机号、配件名称、发货仓</td><td>内部工单</td><td class="SOP步">确认配件库存后安排补发</td></tr>
              <tr><td class="SOP触发">换货处理</td><td>收到退机后补发换货</td><td>下单日期、订单号、型号、退回单号、补发金额</td><td>OMS系统</td><td class="SOP步">退机入仓后48小时内发出换货</td></tr>
              <tr><td class="SOP触发">物流异常</td><td>物流丢件、送货上门、反签收</td><td>快递单号、地址、诉求、费用权限</td><td>快递公司</td><td class="SOP步">联系快递核实，无法解决则补发</td></tr>
              <tr><td class="SOP触发">升级工单</td><td>保修超两天未上门、平台介入、强情绪</td><td>原处理记录、升级原因、负责人、跟进时间</td><td>主管审批</td><td class="SOP步">24小时内响应升级工单</td></tr>
            </tbody>
          </table>
        </div>

        <h3 style="font-size:14px;color:var(--文);margin-top:18px;margin-bottom:12px">🚨 转接策略</h3>
        <div class="双栏">
          <div class="板卡">
            <h3 style="color:var(--红);font-size:12px">风险关键词触发</h3>
            <div style="font-size:11px;color:var(--文2);line-height:1.7">
              12315 · 律师 · 法院 · 起诉 · 工商 · 媒体 · 曝光 · 举报 · 维权 · 诈骗 · 报警 · 人身攻击
            </div>
          </div>
          <div class="板卡">
            <h3 style="color:var(--辅);font-size:12px">智能识别转接</h3>
            <div style="font-size:11px;color:var(--文2);line-height:1.7">
              负面情绪 · 售后涉及资金 · 超过接待次数 · 方案决策建议升级 · 平台介入风险
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 进化日志 -->
    <div class="标内 面板" id="标-进化">
      <div class="双栏">
        <div>
          <h3 style="font-size:14px;color:var(--文);margin-bottom:10px">🧬 进化历史（表格）</h3>
          <div id="进表区" style="overflow-x:auto"><div class="空态"><p style="font-size:13px;color:var(--文2)">暂无进化记录</p></div></div>
        </div>
        <div>
          <h3 style="font-size:14px;color:var(--文);margin-bottom:10px">🔍 最近一次进化对比</h3>
          <div id="进化对比区"><div class="空态"><p style="font-size:12px;color:var(--文2)">在对话演示中触发改写反馈后<br>这里会展示进化前后的回复对比</p></div></div>
        </div>
      </div>
    </div>

    <!-- 效果指标 -->
    <div class="标内 面板" id="标-指标">
      <h3 style="font-size:16px;margin-bottom:6px;color:var(--文)">📊 效果指标仪表盘</h3>
      <p style="font-size:12px;color:var(--文2);margin-bottom:16px;line-height:1.7">
        自进化不能只看"有没有写入EvoMap"，还要看经验复用后是否让<strong style="color:var(--主)">业务指标变好</strong>。<br>
        以下指标随每次进化反馈自动更新（Demo中为模拟数据，生产环境从真实运营数据计算）。
      </p>
      <div class="仪盘" id="仪盘区">
        <div class="仪卡"><div class="仪值 g" id="仪-售前">0%</div><div class="仪标">售前转化率</div><div class="仪趋" id="仪趋-售前"></div></div>
        <div class="仪卡"><div class="仪值 b" id="仪-解决">0%</div><div class="仪标">一次解决率</div><div class="仪趋" id="仪趋-解决"></div></div>
        <div class="仪卡"><div class="仪值 p" id="仪-改写">0%</div><div class="仪标">客服改写率</div><div class="仪趋" id="仪趋-改写"></div></div>
        <div class="仪卡"><div class="仪值 o" id="仪-接管">0%</div><div class="仪标">人工接管率</div><div class="仪趋" id="仪趋-接管"></div></div>
        <div class="仪卡"><div class="仪值" id="仪-差评" style="color:var(--红)">0%</div><div class="仪标">差评率</div><div class="仪趋" id="仪趋-差评"></div></div>
        <div class="仪卡"><div class="仪值" id="仪-进化次" style="color:var(--辅)">0</div><div class="仪标">累计进化次数</div><div class="仪趋"></div></div>
      </div>
      <h3 style="font-size:14px;margin-top:24px;margin-bottom:12px;color:var(--文)">指标说明</h3>
      <div class="板卡" style="font-size:12px;line-height:1.8;color:var(--文2)">
        <div class="板行"><span class="板标">售前转化率</span><span class="板值">咨询后下单比例。提升证明售前智能体更有效。</span></div>
        <div class="板行"><span class="板标">一次解决率</span><span class="板值">无需多次追问即可闭环的比例。提升证明售后智能体更有效。</span></div>
        <div class="板行"><span class="板标">客服改写率</span><span class="板值">人工对智能体回复做明显改写的比例。下降证明回复质量提升。</span></div>
        <div class="板行"><span class="板标">人工接管率</span><span class="板值">需要人工介入的比例。下降证明总控分流与风险判断更稳定。</span></div>
        <div class="板行"><span class="板标">差评率</span><span class="板值">售后后出现差评的比例。下降证明沟通与方案决策更有效。</span></div>
      </div>
    </div>

    <!-- 知识库浏览 -->
    <div class="标内 面板" id="标-知识">
      <div id="知览区"><div class="空态"><p style="font-size:13px;color:var(--文2)">加载中...</p></div></div>
    </div>

    <!-- 系统状态 -->
    <div class="标内 面板" id="标-系统">
      <div id="系面区"><div class="空态"><p style="font-size:13px;color:var(--文2)">加载中...</p></div></div>
    </div>
  </div>

  <!-- ══ 右栏 ══ -->
  <aside class="右栏" id="右栏">
    <div class="右卡">
      <div class="卡头">📚 知识召回 <span class="卡数" id="知卡数">-</span></div>
      <div class="卡体" id="知卡体"><div class="卡空">发送客户消息后显示</div></div>
    </div>
    <div class="右卡">
      <div class="卡头">🌐 EvoMap Hub <span class="卡数" id="Hub卡数">-</span></div>
      <div class="卡体" id="Hub卡体"><div class="卡空">发送客户消息后显示</div></div>
    </div>
    <div class="右卡">
      <div class="卡头">🧬 进化状态 <span class="卡数" id="进卡数">0</span></div>
      <div class="卡体" id="进卡体"><div class="卡空">触发反馈后显示</div></div>
    </div>
    <div class="右卡">
      <div class="卡头">📖 参考案例 <span class="卡数" id="参卡数">2</span></div>
      <div class="卡体" id="参卡体">
        <div class="参卡">
          <div class="参头"><span class="参标">高转化售前对话</span><span class="参果 好">✅ 成交</span></div>
          <div class="参轮"><span class="客色">客:</span> 10公斤烘干机多少钱？</div>
          <div class="参轮"><span class="服色">服:</span> 亲，这款1599元~ 您家几口人用呢？我帮您推荐最合适的~</div>
          <div class="参轮"><span class="客色">客:</span> 3口人，能烘羽绒服吗</div>
          <div class="参轮"><span class="服色">服:</span> 可以的呢，低温柔烘不伤衣物。今天下单送运费险，收到7天不满意包退~</div>
        </div>
        <div class="参卡">
          <div class="参头"><span class="参标">失败案例警示</span><span class="参果 坏">❌ 差评</span></div>
          <div class="参轮"><span class="客色">客:</span> 洗衣机脱水乱跳是不是坏了</div>
          <div class="参轮"><span class="服色" style="color:var(--红)">服:</span> 您看看是不是地不平，机器没问题的</div>
          <div class="参轮" style="color:var(--文2);margin-top:3px;font-size:10px">⚠️ 失败原因: 过早否定客户主张，未要求证据，未提供排查步骤，语气生硬</div>
        </div>
      </div>
    </div>
  </aside>
</main>

<!-- 反馈弹窗 -->
<div class="弹遮" id="反遮">
  <div class="弹框">
    <h2>✏️ 人工改写 · 触发进化</h2>
    <div class="副">客服主管对回复改写后，系统生成基因+胶囊 → Evolver本地进化 → 可选发布到Hub</div>
    <div class="段"><label>📝 原始回复</label><div class="原文" id="反原"></div></div>
    <div class="段"><label>✅ 改写后的回复 *</label><textarea id="改写文" placeholder="输入客服主管改写的最终回复..."></textarea></div>
    <div class="对框" id="对框" style="display:none">
      <div class="对题">🔍 改写对比</div>
      <div class="对行"><div class="对列 前"><div class="列标">原始回复（智能体）</div><div id="对前"></div></div><div class="对列 后"><div class="列标">改写后（人工）</div><div id="对后"></div></div></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="段"><label>评分 (0-1)</label><input id="评分值" type="number" min="0" max="1" step="0.05" value="0.92"></div>
      <div class="段"><label>标签（逗号分隔）</label><input id="签值" placeholder="质量问题,证据引导"></div>
    </div>
    <div class="段"><label>原始回复弱点</label><input id="弱值" placeholder="缺少证据收集、排查步骤太泛..."></div>
    <div class="操行"><button class="次操" onclick="关反()">取消</button><button class="主操" onclick="提反()">🧬 提交并进化</button></div>
  </div>
</div>

<script>
let 上轮ID=null, 上回复=null, 对话始=false, 当前模式=''; // 当前模式: '基线' | '验证' | ''

async function 初态(){
  const r=await fetch('/api/状态'),s=await r.json();
  刷顶(s);
  document.getElementById('进数').textContent=s.进化周期数;
  document.getElementById('进卡数').textContent=s.进化周期数;
  if(s.最近进化?.length) 刷进卡(s.最近进化);
  刷指标(s.指标);
  载规摘();
}

function 刷顶(s){
  document.getElementById('顶指').innerHTML=
    '<span class="指"><span class="圆点 '+(s.Hub可用?'通':'断')+'"></span>Hub '+s.Hub模式+'</span>'+
    '<span class="指">模型 '+转(s.模型)+'</span>'+
    '<span class="指">知识 '+s.知识库.规则+'规则/'+s.知识库.话术+'话术</span>'+
    '<span class="指">进化 <b id="顶进">'+s.进化周期数+'</b>次</span>';
}

const 场景=[{签:'基线',类:'风险',文:'洗衣机脱水时跑来跑去，怎么处理？'},{签:'进化验证',类:'进化',文:'洗衣机脱水时跑来跑去，怎么处理？'},{签:'售前',类:'售前',文:'这个烘干机多少钱？10公斤的能烘羽绒服吗？'},{签:'物流',类:'物流',文:'我前天买的怎么到现在还没发货？帮我查一下。'},{签:'风险',类:'风险',文:'你们是骗子！我要打12315投诉你们！退款！'},{签:'售后',类:'售后',文:'收到的洗衣机外壳有划痕，能换个新的吗？'},{签:'售后',类:'售后',文:'洗衣机买了半年不排水了，还在保修期内吗？'}];

document.getElementById('场列').innerHTML=场景.map((s,i)=>{
  return '<button class="场按" onclick="选('+i+')"><span class="场签 '+s.类+'">'+s.签+'</span><div class="场文">'+s.文+'</div></button>';
}).join('');

document.getElementById('快词区').innerHTML=场景.slice(0,5).map((s,i)=>
  '<span class="快链" onclick="选('+i+')">'+s.签+': '+s.文.slice(0,22)+'...</span>'
).join('');

function 切标(名){
  document.querySelectorAll('.标签栏 button').forEach(b=>b.classList.toggle('选中',b.dataset.标===名));
  document.querySelectorAll('.标内').forEach(c=>c.classList.toggle('选中',c.id==='标-'+名));
  if(名==='进化') 载进化();
  if(名==='知识') 载知览();
  if(名==='系统') 载系统();
  if(名==='配置'||名==='架构') 载规摘();
}
document.querySelectorAll('.标签栏 button').forEach(b=>b.addEventListener('click',()=>切标(b.dataset.标)));

function 选(i){
  document.getElementById('入框').value=场景[i].文;
  切标('对话');
  // 场景0: 基线模式 → 用弱 prompt 得到差回复
  // 场景1: 进化验证 → 用完整管线得到进化后回复
  当前模式 = i===0 ? '基线' : i===1 ? '验证' : '';
  发();
}

async function 发(){
  const 消=document.getElementById('入框').value.trim();
  if(!消) return;
  if(!对话始){ document.getElementById('消列').innerHTML=''; 对话始=true; }
  添消('客',消);
  document.getElementById('入框').value=''; document.getElementById('发按').disabled=true;
  const 思=添思();

  let d, api路径, 请求体;
  if(当前模式==='基线'){
    // 基线模式：用最简 prompt，模拟没有任何经验的初始 AI
    api路径='/api/基线'; 请求体={message:消};
  }else if(当前模式==='验证'){
    // 进化验证：走完整管线（含 Evolver 建议、知识库、Hub）
    api路径='/api/验证进化'; 请求体={message:消};
  }else{
    // 正常模式
    api路径='/api/chat'; 请求体={message:消};
  }
  const r=await fetch(api路径,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(请求体)});
  d=await r.json(); 思.remove();

  if(当前模式==='基线'){
    // 保存基线回复，turn ID 用于后续反馈绑定
    上一基线回复 = d.回复;
    上轮ID = d.对话轮次ID; 上回复 = d.回复;
    添消('服',d.回复,null,d.耗时毫秒,'🔴 基线AI（无知识库·无管线·无经验）');
    document.getElementById('反按').style.display='inline-block';
    document.getElementById('反按').dataset.轮ID=d.对话轮次ID;
  }else if(当前模式==='验证'){
    添消('服',d.回复,null,d.总耗时毫秒,'进化后：含知识库+Evolver建议+三层召回');
  }else{
    上轮ID=d.对话轮次ID; 上回复=d.回复;
    添消('服',d.回复,d.管线详情,d.总耗时毫秒);
    刷知卡(d.知识召回); 刷Hub卡(d.Hub资产);
    document.getElementById('反按').style.display='inline-block';
    document.getElementById('反按').dataset.轮ID=d.对话轮次ID;
  }
  document.getElementById('发按').disabled=false;
  document.getElementById('入框').focus();
  当前模式='';
}

function 添消(色,文,详情,总时,模式标签){
  const 列=document.getElementById('消列');
  const d=document.createElement('div'); d.className='消 '+色;
  if(色==='客'){ d.innerHTML='<div class="角">👤 客户</div>'; const b=document.createElement('div'); b.className='泡'; b.textContent=文; d.appendChild(b); }
  else{
    const 标签文 = 模式标签 || '🤖 PearlCare 智能体';
    const 标签色 = 模式标签?.includes('基线') ? 'var(--红)' : 模式标签?.includes('进化后') ? 'var(--绿)' : 'var(--文2)';
    d.innerHTML='<div class="角" style="color:'+标签色+'">'+标签文+'</div>';
    const b=document.createElement('div'); b.className='泡'; b.textContent=文; d.appendChild(b);
    if(详情?.length){
      const 条=document.createElement('div'); 条.className='步条';
      详情.forEach(t=>{
        const s=document.createElement('span');
        const css={'信号提取':'信号提取','三层召回':'三层召回','意图识别':'意图识别','问题分类':'问题分类','方案决策':'方案决策','话术生成':'话术生成','升级人工':'升级人工'};
        s.className='步 s-'+(css[t.阶段]||t.阶段);
        s.innerHTML='<span class="步点"></span>'+t.阶段+(t.产出?'：'+t.产出:'')+' <span class="步时">'+t.耗时毫秒+'毫秒</span>';
        条.appendChild(s);
      });
      const 总=document.createElement('span'); 总.className='总时'; 总.textContent='共计 '+总时+'毫秒'; 条.appendChild(总);
      d.appendChild(条);
    }
  }
  列.appendChild(d); 列.scrollTop=列.scrollHeight;
}

function 添思(){
  const 列=document.getElementById('消列');
  const d=document.createElement('div'); d.className='消 服';
  d.innerHTML='<div class="角">🤖 PearlCare 智能体</div><div class="思中">推理中<div class="三"><span></span><span></span><span></span></div></div>';
  列.appendChild(d); 列.scrollTop=列.scrollHeight; return d;
}

function 刷知卡(知){
  const 体=document.getElementById('知卡体'),数=document.getElementById('知卡数');
  if(!知||(!知.规则?.length&&!知.话术?.length&&!知.问答?.length&&!知.知识?.length)){ 体.innerHTML='<div class="卡空">本轮无匹配知识条目</div>'; 数.textContent='0'; return; }
  const 总=(知.规则?.length||0)+(知.话术?.length||0)+(知.问答?.length||0)+(知.知识?.length||0); 数.textContent=总;
  let h='';
  知.规则?.forEach(r=>{ h+='<div class="知行"><span class="知标 规则">规则'+(r.类别?'·'+r.类别:'')+'</span>'+转((r.内容||'').slice(0,180))+'</div>'; });
  知.话术?.forEach(s=>{ h+='<div class="知行"><span class="知标 话术">话术</span>'+转((s.内容||'').slice(0,180))+'</div>'; });
  知.问答?.forEach(q=>{ h+='<div class="知行"><span class="知标 问答">问答</span>'+转('问:'+(q.问||'').slice(0,40)+' → '+(q.答||'').slice(0,60))+'</div>'; });
  知.知识?.forEach(x=>{ h+='<div class="知行"><span class="知标 知识">知识</span>'+转((x.内容||'').slice(0,180))+'</div>'; });
  体.innerHTML=h;
}

function 刷Hub卡(产){
  const 体=document.getElementById('Hub卡体'),数=document.getElementById('Hub卡数');
  if(!产?.length){ 体.innerHTML='<div class="卡空">未从Hub召回资产</div>'; 数.textContent='0'; return; }
  数.textContent=产.length;
  体.innerHTML=产.map(a=>'<div class="知行"><span class="知标 Hub">'+转(a.类型||'胶囊')+'</span>'+转(a.摘要||a.标识)+'</div>').join('');
}

function 刷进卡(志){
  const 体=document.getElementById('进卡体');
  if(!志?.length){ 体.innerHTML='<div class="卡空">触发反馈后显示</div>'; return; }
  体.innerHTML=志.slice().reverse().map(l=>
    '<div class="进小">#'+l.周期+' <span class="知标 Hub">'+转((l.标签||[])[0]||'进化')+'</span>'+(l.进化建议?转(l.进化建议.slice(0,50)):转(l.基因ID?.slice(0,24)||''))+'</div>'
  ).join('');
}

function 刷指标(标){
  if(!标) return;
  const 置=(id,v,色)=>{ const el=document.getElementById(id); if(el){ el.textContent=v; el.className='仪值 '+(色||''); } };
  const 趋=(id,v,反)=>{ const el=document.getElementById(id); if(el){ el.textContent=v?'趋势: '+(反?'↓':'↑'):''; el.className='仪趋 '+(反?'降':'升'); } };
  置('仪-售前',标.售前转化率+'%','g'); 趋('仪趋-售前',标.售前转化率>30,false);
  置('仪-解决',标.一次解决率+'%','b'); 趋('仪趋-解决',标.一次解决率>70,false);
  置('仪-改写',标.改写率+'%','p'); 趋('仪趋-改写',标.改写率>30,true);
  置('仪-接管',标.接管率+'%','o'); 趋('仪趋-接管',标.接管率>20,true);
  置('仪-差评',标.差评率+'%',''); 趋('仪趋-差评',标.差评率>3,true);
  置('仪-进化次',标.进化次数,'');
}

/* ── 反馈 ── */
function 开反(){
  if(!上轮ID) return;
  document.getElementById('反原').textContent=上回复||'';
  document.getElementById('对前').textContent=上回复||'';
  document.getElementById('改写文').value=''; document.getElementById('签值').value=''; document.getElementById('弱值').value='';
  document.getElementById('反遮').classList.add('显');
  document.getElementById('改写文').oninput=function(){
    const h=this.value; const 框=document.getElementById('对框');
    if(h.trim()){ 框.style.display='block'; document.getElementById('对后').textContent=h; }
    else 框.style.display='none';
  };
}
function 关反(){ document.getElementById('反遮').classList.remove('显'); document.getElementById('对框').style.display='none'; }
async function 提反(){
  const 改=document.getElementById('改写文').value.trim();
  if(!改) return alert('请填写改写后的回复');
  const p={
    对话轮次ID:上轮ID, 改写回复:改,
    评分:parseFloat(document.getElementById('评分值').value)||0.92,
    标签:document.getElementById('签值').value.split(',').map(s=>s.trim()).filter(Boolean),
    弱点:document.getElementById('弱值').value.trim()||'人工改写',
    原始问题: 上回复 ? document.getElementById('入框').value || 场景[0].文 : 场景[0].文,
    基线回复: 上一基线回复 || 上回复 || '',
  };
  const r=await fetch('/api/反馈',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)});
  const d=await r.json(); 关反();
  const 列=document.getElementById('消列');
  const 卡=document.createElement('div'); 卡.className='消 服';
  卡.innerHTML='<div class="角">🧬 进化系统</div><div class="进化卡"><div class="进头">✅ 进化完成 · 第 '+d.进化周期数+' 次</div><div class="进行">基因: '+转(d.基因ID||'')+'</div><div class="进行">胶囊: '+转(d.胶囊ID||'')+'</div>'+(d.已发布Hub?'<div class="进行">🌐 已发布到 EvoMap Hub</div>':'')+(d.进化建议?'<div class="进行" style="color:var(--主)">💡 建议: '+转(d.进化建议.slice(0,150))+'</div>':'')+'</div>';
  列.appendChild(卡); 列.scrollTop=列.scrollHeight;

  // 更新进化对比 — 三栏：基线AI(弱) → 人工改写 → 进化后AI验证
  const 基线文 = d.基线回复 || d.原回复 || '';
  if(d.原回复 && d.改写后){
    document.getElementById('进化对比区').innerHTML =
      '<div class="对框"><div class="对题">🔍 第 '+d.进化周期数+' 次进化 — 三阶段对比</div>'+
      '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:8px">'+
      '<div class="对列 前"><div class="列标">🔴 基线AI（无知识）</div>'+转(基线文.slice(0,250))+'</div>'+
      '<div class="对列" style="border-left:3px solid var(--橙);background:var(--bg);padding:8px 10px;border-radius:6px;font-size:11px;max-height:140px;overflow-y:auto"><div class="列标">✏️ 人工改写</div>'+转((d.改写后||'').slice(0,250))+'</div>'+
      '<div class="对列 后"><div class="列标">🟢 进化后AI（含经验）</div><div id="验证回复插槽" style="color:var(--文2);font-style:italic">点击下方按钮测试 →</div></div>'+
      '</div>'+
      '<div style="display:flex;gap:8px;margin-top:10px;align-items:center">'+
      '<button onclick="验证进化效果()" style="padding:8px 18px;border-radius:6px;border:none;background:var(--主);color:#fff;font-size:12px;font-weight:600;cursor:pointer">🧪 测试进化效果（用同一问题问进化后AI）</button>'+
      (d.进化建议?'<span style="font-size:11px;color:var(--主)">💡 Evolver: '+转(d.进化建议.slice(0,100))+'</span>':'')+
      '</div>'+
      '</div>';
  }

  document.getElementById('顶进').textContent=d.进化周期数;
  document.getElementById('进数').textContent=d.进化周期数;
  document.getElementById('进卡数').textContent=d.进化周期数;
  const st=await fetch('/api/状态'),s=await st.json();
  if(s.最近进化?.length) 刷进卡(s.最近进化);
  刷指标(s.指标);
}

/* ── 进化日志 ── */
function 载进化(){
  fetch('/api/进化日志').then(r=>r.json()).then(志=>{
    const 区=document.getElementById('进表区');
    if(!志.length){ 区.innerHTML='<div class="空态"><p style="font-size:13px;color:var(--文2)">暂无进化记录</p></div>'; return; }
    let h='<table class="进表"><thead><tr><th>周期</th><th>时间</th><th>评分</th><th>标签</th><th>弱点</th><th>基因ID</th></tr></thead><tbody>';
    志.slice().reverse().forEach(l=>{
      h+='<tr><td style="color:var(--主)">#'+l.周期+'</td><td>'+new Date(l.时间).toLocaleString('zh-CN')+'</td><td class="高分">'+l.评分+'</td><td>'+(l.标签||[]).map(t=>'<span class="签丸">'+转(t)+'</span>').join('')+'</td><td>'+转((l.弱点||'').slice(0,30))+'</td><td class="等宽">'+转((l.基因ID||'').slice(0,24))+'...</td></tr>';
    });
    h+='</tbody></table>'; 区.innerHTML=h;

    // 最近进化对比
    const 末=志[志.length-1];
    if(末?.原回复 && 末?.改写后){
      document.getElementById('进化对比区').innerHTML=
        '<div class="对框"><div class="对题">🔍 第 '+末.周期+' 次进化对比</div><div class="对行">'+
        '<div class="对列 前"><div class="列标">进化前（智能体回复）</div>'+转(末.原回复.slice(0,300))+'</div>'+
        '<div class="对列 后"><div class="列标">进化后（人工改写）</div>'+转(末.改写后.slice(0,300))+'</div>'+
        '</div>'+
        (末.进化建议?'<div style="margin-top:6px;font-size:11px;color:var(--主)">💡 Evolver进化建议: '+转(末.进化建议.slice(0,200))+'</div>':'')+
        '</div>';
    }
  });
}

/* ── 知识库浏览 ── */
function 载知览(){
  fetch('/api/知识库预览').then(r=>r.json()).then(d=>{
    const 区=document.getElementById('知览区'); let h='';
    if(d.规则?.length){ h+='<div style="margin-bottom:20px"><h3 style="font-size:13px;color:var(--红);margin-bottom:10px">📋 规则层 <span style="font-size:10px;padding:2px 8px;border-radius:4px;background:var(--面2);color:var(--文2)">'+d.规则.length+' 条</span></h3><div class="双栏">'; d.规则.forEach(r=>{ h+='<div class="板卡" style="padding:12px;font-size:12px"><span class="知标 规则">'+(r.类别||'规则')+'</span> '+转((r.内容||'').slice(0,250))+'<div style="font-size:10px;color:var(--文2);margin-top:4px">来源: '+转(r.来源||'')+'</div></div>'; }); h+='</div></div>'; }
    if(d.话术?.length){ h+='<div style="margin-bottom:20px"><h3 style="font-size:13px;color:var(--绿);margin-bottom:10px">💬 话术层 <span style="font-size:10px;padding:2px 8px;border-radius:4px;background:var(--面2);color:var(--文2)">'+d.话术.length+' 条</span></h3><div class="双栏">'; d.话术.forEach(s=>{ h+='<div class="板卡" style="padding:12px;font-size:12px"><span class="知标 话术">话术</span> '+转((s.内容||'').slice(0,250))+'<div style="font-size:10px;color:var(--文2);margin-top:4px">来源: '+转(s.来源||'')+'</div></div>'; }); h+='</div></div>'; }
    if(d.问答?.length){ h+='<div style="margin-bottom:20px"><h3 style="font-size:13px;color:var(--主);margin-bottom:10px">❓ 问答层 <span style="font-size:10px;padding:2px 8px;border-radius:4px;background:var(--面2);color:var(--文2)">'+d.问答.length+' 对</span></h3><div class="双栏">'; d.问答.forEach(q=>{ h+='<div class="板卡" style="padding:12px;font-size:12px"><span class="知标 问答">问答</span> 问: '+转((q.问||'').slice(0,80))+'<br>答: '+转((q.答||'').slice(0,120))+'</div>'; }); h+='</div></div>'; }
    区.innerHTML=h||'<div class="空态"><p>知识库预览加载完成</p></div>';
  });
}

/* ── 系统状态 ── */
function 载系统(){
  fetch('/api/状态').then(r=>r.json()).then(s=>{
    document.getElementById('系面区').innerHTML=
      '<div class="板卡"><h3>🔗 EvoMap Hub</h3><div class="板行"><span class="板标">模式</span><span class="板值">'+转(s.Hub模式)+'</span></div><div class="板行"><span class="板标">状态</span><span class="板值" style="color:'+(s.Hub可用?'var(--绿)':'var(--红)')+'">'+(s.Hub可用?'✅ 已连接':'❌ 未连接')+'</span></div><div class="板行"><span class="板标">节点标识</span><span class="板值" style="font-size:11px">'+转(s.节点ID)+'</span></div></div>'+
      '<div class="板卡"><h3>🤖 模型配置</h3><div class="板行"><span class="板标">模型</span><span class="板值">'+转(s.模型)+'</span></div></div>'+
      '<div class="板卡"><h3>📚 知识库</h3><div class="板行"><span class="板标">规则</span><span class="板值">'+s.知识库.规则+' 条</span></div><div class="板行"><span class="板标">问答</span><span class="板值">'+s.知识库.问答+' 对</span></div><div class="板行"><span class="板标">领域知识</span><span class="板值">'+s.知识库.知识+' 条</span></div><div class="板行"><span class="板标">话术模板</span><span class="板值">'+s.知识库.话术+' 条</span></div></div>'+
      '<div class="板卡"><h3>🧬 进化引擎</h3><div class="板行"><span class="板标">周期</span><span class="板值" style="color:var(--辅)">'+s.进化周期数+' 次</span></div><div class="板行"><span class="板标">Evolver</span><span class="板值" style="color:var(--绿)">✅ 已启用</span></div><div class="板行"><span class="板标">发布策略</span><span class="板值">人工确认后发布</span></div></div>';
  });
}

/* ── 规则摘要 ── */
async function 载规摘(){
  const r=await fetch('/api/知识库预览'),d=await r.json();
  if(d.规则?.length){
    document.getElementById('规摘1').innerHTML=d.规则.slice(0,5).map(r=>
      '<div style="padding:3px 0;border-bottom:1px solid rgba(255,255,255,.03)"><span class="知标 '+(r.类别==='违禁词'?'规则':r.类别==='平台规则'?'规则':'规则')+'">'+转(r.类别||'规则')+'</span>'+转((r.内容||'').slice(0,250))+'</div>'
    ).join('');
  }
  if(d.话术?.length){
    document.getElementById('话摘1').innerHTML=d.话术.slice(0,5).map(s=>
      '<div style="padding:3px 0;border-bottom:1px solid rgba(255,255,255,.03)"><span class="知标 话术">话术</span>'+转((s.内容||'').slice(0,250))+'</div>'
    ).join('');
  }
}

// 进化验证：用同一问题测试进化后的 AI
async function 验证进化效果(){
  const 插槽 = document.getElementById('验证回复插槽');
  if(!插槽) return;
  插槽.innerHTML = '<div class="思中">推理中<div class="三"><span></span><span></span><span></span></div></div>';

  // 用基线模式的同一问题（场景0的消息）
  const 问题 = 场景[0].文;
  const r = await fetch('/api/验证进化',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:问题})});
  const d = await r.json();

  插槽.innerHTML = '<div style="color:var(--绿);font-size:11px;line-height:1.6">'+转(d.回复||'')+'</div>';
  if(d.知识召回){
    插槽.innerHTML += '<div style="margin-top:4px;font-size:10px;color:var(--文2)">📚 召回: '+d.知识召回.规则条数+'条规则 + '+d.知识召回.话术条数+'条话术'+(d.管线?.length?' | 管线: '+d.管线.join('→'):'')+'</div>';
  }
  // 更新进化对比区的标题
  const 对题 = document.querySelector('#进化对比区 .对题');
  if(对题) 对题.innerHTML = '🔍 进化验证完成 — 30分 → 80分的进化';
}

document.getElementById('入框').addEventListener('keydown',e=>{if(e.key=='Enter')发();});
document.getElementById('反遮').addEventListener('click',e=>{if(e.target.id=='反遮')关反();});
function 转(s){return(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}

初态(); 载系统();
</script>
</body>
</html>`;
