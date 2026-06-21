#!/usr/bin/env python3
"""PearlCare 路演 PPT 生成脚本"""

from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.oxml.ns import qn

# ── 配色 ──
BG    = RGBColor(0x0b, 0x0f, 0x19)
PANEL = RGBColor(0x13, 0x1a, 0x2b)
BDR   = RGBColor(0x1c, 0x2a, 0x45)
TEXT  = RGBColor(0xde, 0xe5, 0xf2)
TEXT2  = RGBColor(0x88, 0x99, 0xbb)
BLUE  = RGBColor(0x4d, 0x8a, 0xf0)
PURPLE = RGBColor(0x7c, 0x5c, 0xe7)
GREEN  = RGBColor(0x2e, 0xcc, 0x71)
ORANGE = RGBColor(0xf3, 0x9c, 0x12)
RED    = RGBColor(0xe7, 0x4c, 0x3c)
PINK   = RGBColor(0xe9, 0x45, 0x60)
WHITE  = RGBColor(0xff, 0xff, 0xff)

prs = Presentation()
prs.slide_width  = Inches(13.333)
prs.slide_height = Inches(7.5)
W = prs.slide_width
H = prs.slide_height

def bg(slide, color=BG):
    """设置幻灯片背景"""
    bg_obj = slide.background
    fill = bg_obj.fill
    fill.solid()
    fill.fore_color.rgb = color

def add_box(slide, left, top, width, height, fill=PANEL, border=None, radius=None):
    """添加矩形"""
    from pptx.enum.shapes import MSO_SHAPE
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left, top, width, height)
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    if border:
        shape.line.color.rgb = border
        shape.line.width = Pt(1)
    else:
        shape.line.fill.background()
    return shape

def add_text(slide, left, top, width, height, text, size=14, color=TEXT, bold=False, align=PP_ALIGN.LEFT, font='Arial'):
    """添加文本框"""
    txBox = slide.shapes.add_textbox(left, top, width, height)
    tf = txBox.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = text
    p.font.size = Pt(size)
    p.font.color.rgb = color
    p.font.bold = bold
    p.font.name = font
    p.alignment = align
    return txBox

def add_multiline(slide, left, top, width, height, lines, size=12, color=TEXT, line_spacing=1.5):
    """添加多行文本"""
    txBox = slide.shapes.add_textbox(left, top, width, height)
    tf = txBox.text_frame
    tf.word_wrap = True
    for i, line in enumerate(lines):
        if i == 0:
            p = tf.paragraphs[0]
        else:
            p = tf.add_paragraph()
        p.text = line
        p.font.size = Pt(size)
        p.font.color.rgb = color
        p.font.name = 'Arial'
        p.space_after = Pt(size * (line_spacing - 1))
    return txBox

# ═══════════════════════════════════════════════════════
# 第 1 页 · 封面
# ═══════════════════════════════════════════════════════
s1 = prs.slides.add_slide(prs.slide_layouts[6])  # blank
bg(s1)

# 渐变背景模拟：顶部深蓝，底部深紫
add_box(s1, 0, 0, W, H/2, RGBColor(0x0b, 0x17, 0x2e))
add_box(s1, 0, H/2, W, H/2, RGBColor(0x10, 0x0d, 0x25))

# 标题
add_text(s1, Inches(2), Inches(1.5), Inches(9.3), Inches(1.2),
    "PearlCare", size=60, color=WHITE, bold=True, align=PP_ALIGN.CENTER)
add_text(s1, Inches(2), Inches(2.7), Inches(9.3), Inches(0.7),
    "从流程化技能到策略基因", size=28, color=BLUE, align=PP_ALIGN.CENTER)
add_text(s1, Inches(2), Inches(3.4), Inches(9.3), Inches(0.5),
    "经验驱动的测试时进化", size=20, color=TEXT2, align=PP_ALIGN.CENTER)

# 分隔线
add_box(s1, Inches(4.5), Inches(4.3), Inches(4.3), Pt(2), BLUE)

# 副标题
add_text(s1, Inches(2), Inches(4.8), Inches(9.3), Inches(0.4),
    "六智能体协作管线  ·  七层数据架构  ·  EvoMap 进化闭环", size=14, color=TEXT2, align=PP_ALIGN.CENTER)
add_text(s1, Inches(2), Inches(5.5), Inches(9.3), Inches(0.4),
    "Beyond the Maze · 2026", size=14, color=PURPLE, align=PP_ALIGN.CENTER)

# ═══════════════════════════════════════════════════════
# 第 2 页 · 问题
# ═══════════════════════════════════════════════════════
s2 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s2)
add_text(s2, Inches(0.8), Inches(0.4), Inches(11), Inches(0.8),
    "客服 AI 的「迷宫」——经验复用为什么这么难？", size=28, color=WHITE, bold=True)

cards = [
    ("🔴 信息过载", "文档化 Skill 包约 2500 tokens\n有用信号稀疏\n论文发现：仅 Workflow 部分有效\n扩展 Skill 常降低性能", RED),
    ("🟡 控制不稳定", "同样的经验，不同包装方式\n效果差异巨大\nSkill 文档包: -1.1pp\nGene 紧凑编码: +3.0pp", ORANGE),
    ("🔵 无法进化", "经验只能存储，不能自我改进\n不能累积迭代\n失败信息无法提炼\n缺乏协议化进化机制", BLUE),
]
for i, (title, body, accent) in enumerate(cards):
    x = Inches(0.8 + i * 4.1)
    y = Inches(1.8)
    add_box(s2, x, y, Inches(3.8), Inches(4.2), PANEL, BDR)
    add_text(s2, x + Inches(0.2), y + Inches(0.15), Inches(3.4), Inches(0.5),
        title, size=16, color=accent, bold=True)
    add_multiline(s2, x + Inches(0.2), y + Inches(0.7), Inches(3.4), Inches(3.2),
        body.split('\n'), size=12, color=TEXT2)

# 底部引用
add_box(s2, Inches(0.8), Inches(6.3), Inches(12), Inches(0.7), RGBColor(0x18, 0x22, 0x38), BLUE)
add_text(s2, Inches(1), Inches(6.35), Inches(11.5), Inches(0.6),
    '「核心问题不是如何提供更多经验，而是如何将经验编码为紧凑、面向控制、可进化的对象。」  — Wang et al., arXiv 2604.15097',
    size=11, color=BLUE, align=PP_ALIGN.CENTER)

# ═══════════════════════════════════════════════════════
# 第 3 页 · 论文核心发现
# ═══════════════════════════════════════════════════════
s3 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s3)
add_text(s3, Inches(0.8), Inches(0.4), Inches(11), Inches(0.7),
    "论文核心发现：表示形式是第一性因素", size=26, color=WHITE, bold=True)
add_text(s3, Inches(0.8), Inches(1.1), Inches(11), Inches(0.3),
    "4590 次对照试验 · 45 个科学编码场景 · CritPt 基准", size=12, color=TEXT2)

# 左侧数据卡
add_box(s3, Inches(0.8), Inches(1.7), Inches(5.5), Inches(5.0), PANEL, BDR)
add_text(s3, Inches(1), Inches(1.8), Inches(5), Inches(0.5),
    "表示形式对比（相同经验来源）", size=14, color=BLUE, bold=True)

data_rows = [
    ("Gene 紧凑编码", "230 tokens", "54.0%", "+3.0pp"),
    ("无引导", "-", "51.0%", "基准"),
    ("Skill 文档包", "2500 tokens", "49.9%", "-1.1pp"),
]
for i, (name, tokens, score, delta) in enumerate(data_rows):
    y = Inches(2.5 + i * 0.75)
    c = GREEN if delta.startswith('+') else RED if delta.startswith('-') else TEXT2
    add_text(s3, Inches(1.2), y, Inches(2.5), Inches(0.35), name, size=13, color=TEXT)
    add_text(s3, Inches(3.8), y, Inches(1), Inches(0.35), tokens, size=11, color=TEXT2)
    add_text(s3, Inches(5), y, Inches(0.7), Inches(0.35), score, size=14, color=TEXT, bold=True)
    add_text(s3, Inches(5.7), y, Inches(0.6), Inches(0.35), delta, size=13, color=c, bold=True)

# 右侧进化数据
add_box(s3, Inches(6.8), Inches(1.7), Inches(5.7), Inches(5.0), PANEL, BDR)
add_text(s3, Inches(7), Inches(1.8), Inches(5.5), Inches(0.5),
    "进化效果（CritPt 基准）", size=14, color=PURPLE, bold=True)

evo_data = [
    ("模型 A", "9.1% → 18.57%", "↑ 2.0x"),
    ("模型 B", "17.7% → 27.14%", "↑ 1.5x"),
]
for i, (model, change, boost) in enumerate(evo_data):
    y = Inches(2.5 + i * 0.8)
    add_text(s3, Inches(7.2), y, Inches(2), Inches(0.35), model, size=13, color=TEXT)
    add_text(s3, Inches(9.5), y, Inches(2.2), Inches(0.35), change, size=13, color=TEXT, bold=True)
    add_text(s3, Inches(7.2), y + Inches(0.35), Inches(4), Inches(0.3), boost, size=12, color=GREEN)

add_text(s3, Inches(7), Inches(3.8), Inches(5.5), Inches(0.5),
    "关键发现", size=14, color=ORANGE, bold=True)
findings = [
    "紧凑 Gene (230 tokens) > 完整 Skill (2500 tokens)",
    "文档化材料附加到 Gene 会降低性能",
    "失败提炼为紧凑警告 > 原始日志",
    "可编辑结构比内容本身更重要",
]
add_multiline(s3, Inches(7.2), Inches(4.3), Inches(5), Inches(2.5),
    findings, size=12, color=TEXT2)

# ═══════════════════════════════════════════════════════
# 第 4 页 · Gene vs Skill
# ═══════════════════════════════════════════════════════
s4 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s4)
add_text(s4, Inches(0.8), Inches(0.4), Inches(11), Inches(0.7),
    "两种经验表示范式：Skill vs Gene", size=26, color=WHITE, bold=True)

for i, (title, accent, tokens, structure, traits) in enumerate([
    ("📄 Skill（流程化技能）文档导向", RED, "~2500 tokens",
     ["dmain: overview, workflow, pitfalls, error_handling",
      "daux: api_notes, examples, scripts"],
     ["可读性好但控制不稳定", "有用信号稀疏", "扩展常降低性能", "文档编排逻辑"]),
    ("🧬 Gene（策略基因）控制导向", GREEN, "~230 tokens",
     ["m: 信号匹配  u: 紧凑摘要  π: 策略步骤",
      "α: AVOID失败提示  c: 约束  v: 验证"],
     ["高信号密度", "协议化·可编辑·可积累", "支持失败提炼", "边界清晰·可组合"]),
]):
    x = Inches(0.8 + i * 6.2)
    add_box(s4, x, Inches(1.5), Inches(5.8), Inches(5.5), PANEL, accent)
    add_text(s4, x + Inches(0.2), Inches(1.6), Inches(5.4), Inches(0.5),
        title, size=16, color=accent, bold=True)
    add_text(s4, x + Inches(0.2), Inches(2.2), Inches(5.4), Inches(0.3),
        f"规模: {tokens}", size=12, color=TEXT2)
    add_text(s4, x + Inches(0.2), Inches(2.7), Inches(5.4), Inches(0.3),
        "结构:", size=12, color=TEXT2)
    add_multiline(s4, x + Inches(0.4), Inches(3.1), Inches(5.2), Inches(1.5),
        structure, size=11, color=BLUE)
    add_multiline(s4, x + Inches(0.2), Inches(4.8), Inches(5.4), Inches(2.0),
        ["特点:"] + traits, size=11, color=TEXT2)

# ═══════════════════════════════════════════════════════
# 第 5 页 · PearlCare 七层架构
# ═══════════════════════════════════════════════════════
s5 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s5)
add_text(s5, Inches(0.8), Inches(0.4), Inches(11), Inches(0.7),
    "PearlCare 七层数据架构", size=26, color=WHITE, bold=True)

layers = [
    ("⑦ Metrics 评估层", "转化率 · 解决率 · 改写率 · 接管率 · 差评率", "服务经验验证与迭代优先级判断", RGBColor(0xcc, 0x00, 0xff)),
    ("⑥ EvoMap 经验层", "Gene · Capsule · Event · ReuseRecord", "服务 EvoMap 进化智能体与经验复用", GREEN),
    ("⑤ Skill Schema 层", "每个智能体的输入/输出/依赖/校验定义", "服务工程实现与测试", PINK),
    ("④ Reference 案例层", "高转化对话 · 失败案例 · 人工改写样本", "服务沟通智能体与经验抽取", PURPLE),
    ("③ SOP 流程层", "保修 · 配件 · 换货 · 物流 · 升级工单", "服务售后处理智能体与后台SOP生成", BLUE),
    ("② Knowledge 知识层", "商品参数 · 售后政策 · 证据要求 · 方案规则", "服务售前/售后智能体与商品适配", ORANGE),
    ("① Rules 规则层", "平台规范 · 违禁词 · 承诺边界 · 补偿权限", "服务总控智能体与风险识别", RED),
]

for i, (name, detail, purpose, accent) in enumerate(layers):
    y = Inches(1.5 + i * 0.78)
    add_box(s5, Inches(0.8), y, Inches(11.7), Inches(0.7), PANEL, accent)
    add_text(s5, Inches(1), y + Inches(0.05), Inches(3.2), Inches(0.35),
        name, size=14, color=accent, bold=True)
    add_text(s5, Inches(4.2), y + Inches(0.05), Inches(5.5), Inches(0.35),
        detail, size=11, color=TEXT)
    add_text(s5, Inches(9.8), y + Inches(0.05), Inches(2.5), Inches(0.35),
        purpose, size=10, color=TEXT2)

add_text(s5, Inches(0.8), Inches(6.8), Inches(11), Inches(0.4),
    "核心原则：事实 → 知识层 | 约束 → 规则层 | 流程 → SOP层 | 案例 → 参考层 | 经验 → EvoMap | 效果 → 指标层",
    size=12, color=ORANGE, align=PP_ALIGN.CENTER)

# ═══════════════════════════════════════════════════════
# 第 6 页 · 六智能体管线
# ═══════════════════════════════════════════════════════
s6 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s6)
add_text(s6, Inches(0.8), Inches(0.4), Inches(11), Inches(0.7),
    "六智能体协作管线", size=26, color=WHITE, bold=True)

agents = [
    (Inches(4.3), Inches(1.4), "🧠 总控智能体", "风险判断 · 管线编排 · 分流", PURPLE),
    (Inches(2.5), Inches(2.8), "🎯 意图识别", "7种意图 · 正则+LLM", ORANGE),
    (Inches(6.5), Inches(2.8), "🔍 问题分类", "8种类型 · 证据判断", PURPLE),
    (Inches(4.3), Inches(3.9), "⚖️ 方案决策", "7种方案 · 规则表+LLM", BLUE),
    (Inches(4.3), Inches(5.0), "💬 话术生成", "违禁词检查 · 多备选", GREEN),
]

for x, y, title, desc, accent in agents:
    add_box(s6, x, y, Inches(3.5), Inches(0.65), PANEL, accent)
    add_text(s6, x + Inches(0.1), y + Inches(0.05), Inches(3.3), Inches(0.55),
        f"{title}\n{desc}", size=11, color=accent, bold=True, align=PP_ALIGN.CENTER)

# 箭头（用文字）
add_text(s6, Inches(5.5), Inches(2.1), Inches(1), Inches(0.4), "▼", size=16, color=TEXT2, align=PP_ALIGN.CENTER)
add_text(s6, Inches(5.5), Inches(3.5), Inches(1), Inches(0.4), "▼", size=16, color=TEXT2, align=PP_ALIGN.CENTER)
add_text(s6, Inches(5.5), Inches(4.6), Inches(1), Inches(0.4), "▼", size=16, color=TEXT2, align=PP_ALIGN.CENTER)

# 反馈路径
add_text(s6, Inches(4), Inches(5.8), Inches(4.5), Inches(0.4),
    "反馈: ✏️人工改写 → 🧬经验抽取 → Gene+Capsule → Evolver → Hub",
    size=11, color=GREEN, align=PP_ALIGN.CENTER)
add_text(s6, Inches(4), Inches(6.2), Inches(4.5), Inches(0.4),
    "高风险: 🚨检测12315/律师 → 0ms 直接升级人工",
    size=11, color=RED, align=PP_ALIGN.CENTER)

# 右侧数据
add_box(s6, Inches(9.5), Inches(1.4), Inches(3.2), Inches(3.5), PANEL, BDR)
metrics = ["每轮调用: 1-3次", "平均耗时: 8-12秒", "测试: 34/34 通过", "代码: ~3400行"]
add_multiline(s6, Inches(9.7), Inches(1.6), Inches(2.8), Inches(3.0),
    metrics, size=12, color=TEXT2)

# ═══════════════════════════════════════════════════════
# 第 7 页 · 三层知识召回
# ═══════════════════════════════════════════════════════
s7 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s7)
add_text(s7, Inches(0.8), Inches(0.4), Inches(11), Inches(0.7),
    '三层知识召回——让智能体懂规则、会说话', size=26, color=WHITE, bold=True)

cols = [
    ("📚 本地知识库", GREEN,
     ["倒排索引检索", "中文逐字分词 + 关键词匹配", "信号 → 关键词字典 → 四层分别检索",
      "335 条结构化知识", "60 规则 | 79 问答 | 20 知识 | 176 话术"]),
    ("🌐 EvoMap Hub", PURPLE,
     ["GEP A2A 协议直连", "search / fetch / publish", "远端 Capsule 召回",
      "Bearer Token 认证", "节点已注册 evomap.ai"]),
    ("🧬 Evolver 建议", ORANGE,
     ["本地进化引擎", "扫描日志 → 匹配 Gene → 生成建议",
      "建议写入 memory/ 目录", "下轮自动注入 prompt"]),
]
for i, (title, accent, items) in enumerate(cols):
    x = Inches(0.8 + i * 4.1)
    add_box(s7, x, Inches(1.5), Inches(3.8), Inches(4.5), PANEL, accent)
    add_text(s7, x + Inches(0.2), Inches(1.6), Inches(3.4), Inches(0.5),
        title, size=16, color=accent, bold=True)
    add_multiline(s7, x + Inches(0.2), Inches(2.3), Inches(3.4), Inches(3.5),
        items, size=11, color=TEXT2, line_spacing=2.0)

add_text(s7, Inches(0.8), Inches(6.3), Inches(11.5), Inches(0.5),
    "并行召回 → 合并去重 → 取前5条 → formatResults() → 注入 prompt（最多3000字符）",
    size=14, color=BLUE, align=PP_ALIGN.CENTER)

# ═══════════════════════════════════════════════════════
# 第 8 页 · 进化闭环
# ═══════════════════════════════════════════════════════
s8 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s8)
add_text(s8, Inches(0.8), Inches(0.4), Inches(11), Inches(0.7),
    "进化闭环——从论文到实践", size=26, color=WHITE, bold=True)

# 左栏：论文
add_box(s8, Inches(0.8), Inches(1.5), Inches(5.7), Inches(5.5), PANEL, BDR)
add_text(s8, Inches(1), Inches(1.6), Inches(5.3), Inches(0.5),
    "📄 论文理论 (Wang et al.)", size=14, color=BLUE, bold=True)
paper_lines = [
    "Gene 定义: g = {m, u, π, α, c, v}",
    "  m = 信号匹配  u = 紧凑摘要",
    "  π = 策略步骤  α = AVOID 失败提示",
    "  c = 执行约束  v = 验证钩子",
    "",
    "GEP 协议化:",
    "  g̃ = Γ(g),  g̃ ∈ G̃",
    "  canonicalize → computeAssetId (SHA-256)",
    "",
    "关键实验发现:",
    "  · Gene 230 tokens > Skill 2500 tokens",
    "  · 失败提炼为紧凑警告 > 原始日志",
    "  · 可编辑结构 > 内容本身",
]
add_multiline(s8, Inches(1), Inches(2.2), Inches(5.3), Inches(4.5),
    paper_lines, size=11, color=TEXT2, line_spacing=1.3)

# 右栏：PearlCare
add_box(s8, Inches(6.8), Inches(1.5), Inches(5.7), Inches(5.5), PANEL, BDR)
add_text(s8, Inches(7), Inches(1.6), Inches(5.3), Inches(0.5),
    "🔧 PearlCare 实践", size=14, color=GREEN, bold=True)
impl_lines = [
    "buildEvolutionBundle():",
    "  输入: turn + humanRewrite",
    "  输出: gene + capsule + event",
    "",
    "gene: {",
    '  type: "Gene",',
    '  category: "optimize|repair",',
    "  signals_match: [tags],",
    "  strategy: [",
    '    "识别弱点: ${weakness}",',
    '    "依据 Rules 确认承诺边界",',
    '    "复用人工确认的表达"',
    "  ],",
    "  validation: [node --test test/],",
    "  asset_id: sha256:...",
    "}",
]
add_multiline(s8, Inches(7), Inches(2.2), Inches(5.3), Inches(4.5),
    impl_lines, size=10, color=TEXT2, line_spacing=1.2)

# 底部流程
add_text(s8, Inches(0.8), Inches(7.0), Inches(12), Inches(0.4),
    "人工改写 → buildEvolutionBundle → seal (computeAssetId) → store.saveBundle (本地) + hubClient.publishBundle (远端) → evolver.runCycle → 下轮注入",
    size=11, color=ORANGE, align=PP_ALIGN.CENTER)

# ═══════════════════════════════════════════════════════
# 第 9 页 · 技术验证
# ═══════════════════════════════════════════════════════
s9 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s9)
add_text(s9, Inches(0.8), Inches(0.4), Inches(11), Inches(0.7),
    "技术验证", size=26, color=WHITE, bold=True)

tests = [
    ("🎯 意图识别", "正则快速路径 + LLM回退\n快速路径命中率 80%", "8 用例"),
    ("🔍 问题分类", "8种问题类型 + 正则推断回退\n模型失败安全降级", "6 用例"),
    ("⚖️ 方案决策", "规则表 + LLM边缘决策\n简单场景 0次模型调用", "7 用例"),
    ("💬 话术生成", "违禁词检查 + 多备选话术\nJSON/纯文本双模式", "5 用例"),
    ("🧬 经验抽取", "Gene/Capsule/Event 生成\n空输入安全 + 模型失败回退", "3 用例"),
    ("🧠 总控编排", "高风险·售前·售后·反馈\n完整管线 + 持久化", "5 用例"),
]
for i, (name, desc, count) in enumerate(tests):
    x = Inches(0.8 + (i % 3) * 4.1)
    y = Inches(1.5 + (i // 3) * 2.5)
    add_box(s9, x, y, Inches(3.8), Inches(2.2), PANEL, BDR)
    add_text(s9, x + Inches(0.15), y + Inches(0.1), Inches(3.5), Inches(0.35),
        name, size=13, color=GREEN, bold=True)
    add_multiline(s9, x + Inches(0.15), y + Inches(0.55), Inches(3.5), Inches(1.2),
        desc.split('\n'), size=10, color=TEXT2)
    add_text(s9, x + Inches(2.8), y + Inches(0.1), Inches(0.8), Inches(0.35),
        count, size=11, color=ORANGE, bold=True, align=PP_ALIGN.RIGHT)

# 底栏
sys_data = [
    ("🟢 Hub 直连", "evomap.ai"),
    ("📚 知识库", "335条 倒排索引"),
    ("🤖 模型", "deepseek-chat"),
    ("🧬 进化引擎", "✅ Evolver 已启用"),
]
for i, (label, val) in enumerate(sys_data):
    x = Inches(0.8 + i * 3.2)
    add_box(s9, x, Inches(6.6), Inches(2.9), Inches(0.6), PANEL, BDR)
    add_text(s9, x + Inches(0.2), Inches(6.65), Inches(2.5), Inches(0.5),
        f"{label}: {val}", size=11, color=TEXT, align=PP_ALIGN.CENTER)

# ═══════════════════════════════════════════════════════
# 第 10 页 · Demo
# ═══════════════════════════════════════════════════════
s10 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s10)
add_text(s10, Inches(0.8), Inches(0.4), Inches(11), Inches(0.7),
    "Web Demo 功能展示", size=26, color=WHITE, bold=True)
add_text(s10, Inches(0.8), Inches(1.0), Inches(11), Inches(0.3),
    "7 个 Tab 完整覆盖 PRD 所有层级 · 全中文界面 · 深色科技风 · 实时管线可视化",
    size=12, color=TEXT2)

tabs = [
    ("💬 对话演示", "多Agent管线\n步骤条可视化\n实时耗时追踪\n反馈改写弹窗"),
    ("🏗️ 数据架构", "七层数据架构图\n六智能体流向图\n每层职责说明\n设计原则"),
    ("⚙️ 规则与SOP", "平台规则摘要\n话术策略展示\nSOP流程表格\n转接策略卡片"),
    ("🧬 进化日志", "进化历史表格\n前后对比视图\n红框原回复\n绿框改写后"),
    ("📊 效果指标", "6个指标卡片\n趋势箭头\n自动更新\n指标说明"),
    ("📚 知识库", "四层卡片网格\n来源追溯\n规则·话术·问答\n领域知识"),
    ("📋 系统状态", "Hub连接详情\n模型配置\n知识库统计\n进化引擎状态"),
]
for i, (name, desc) in enumerate(tabs):
    x = Inches(0.8 + (i % 4) * 3.1)
    y = Inches(1.5 + (i // 4) * 2.8)
    add_box(s10, x, y, Inches(2.9), Inches(2.5), PANEL, BDR)
    add_text(s10, x + Inches(0.1), y + Inches(0.1), Inches(2.7), Inches(0.35),
        name, size=12, color=BLUE, bold=True)
    add_multiline(s10, x + Inches(0.1), y + Inches(0.55), Inches(2.7), Inches(1.8),
        desc.split('\n'), size=10, color=TEXT2)

# ═══════════════════════════════════════════════════════
# 第 11 页 · 技术栈
# ═══════════════════════════════════════════════════════
s11 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s11)
add_text(s11, Inches(0.8), Inches(0.4), Inches(11), Inches(0.7),
    "技术栈与项目信息", size=26, color=WHITE, bold=True)

add_box(s11, Inches(0.8), Inches(1.5), Inches(11.7), Inches(3.5), PANEL, BDR)
tech = [
    "核心技术栈:",
    "  运行时:  Node.js 22+ · ES Modules · Python 3 (数据提取)",
    "  模型:    DeepSeek Chat (兼容 OpenAI chat/completions 接口)",
    "  进化:    GEP 协议 (Gene Evolution Protocol) · @evomap/evolver",
    "  Hub:     EvoMap A2A 协议 · 直连 evomap.ai · Bearer Token 认证",
    "  检索:    倒排索引 · 中文逐字分词 · 四层知识分层检索",
    "  测试:    Node.js 原生 test runner · 34/34 通过",
    "  部署:    PM2 进程守护 + Nginx 反向代理 + 腾讯云 CVM",
    "",
    "项目信息:",
    "  开源:    github.com/2449523973-cloud/pearlcare",
    "  论文:    arxiv.org/abs/2604.15097",
    "  EvoMap:  evomap.ai · github.com/EvoMap",
    "  协议:    MIT License",
    "  规模:    ~3400 行代码 · 335 条知识 · 34 测试用例",
]
add_multiline(s11, Inches(1), Inches(1.6), Inches(11.3), Inches(3.2),
    tech, size=12, color=TEXT2, line_spacing=1.2)

add_box(s11, Inches(0.8), Inches(5.5), Inches(11.7), Inches(1.5), RGBColor(0x18, 0x22, 0x38), BLUE)
add_text(s11, Inches(1), Inches(5.6), Inches(11.3), Inches(0.5),
    "一键复现：git clone → cp .env.example .env → npm install → node web-demo.js → http://localhost:3456",
    size=13, color=GREEN, align=PP_ALIGN.CENTER)
add_text(s11, Inches(1), Inches(6.3), Inches(11.3), Inches(0.4),
    "或下载压缩包 pearlcare-v1.0.tar.gz (1.6MB)，三行命令启动",
    size=11, color=TEXT2, align=PP_ALIGN.CENTER)

# ═══════════════════════════════════════════════════════
# 第 12 页 · 总结
# ═══════════════════════════════════════════════════════
s12 = prs.slides.add_slide(prs.slide_layouts[6])
bg(s12)
add_text(s12, Inches(0.8), Inches(0.4), Inches(11), Inches(0.7),
    "从论文到产品的完整闭环", size=28, color=WHITE, bold=True)

contribs = [
    (BLUE, "① 理论验证", "在客服 AI 场景复现了论文核心发现\nGene 紧凑表示 (230 tokens) 优于 Skill 文档包\n经验表示形式是第一性因素"),
    (PURPLE, "② 工程落地", "GEP 协议完整接入 Agent 主循环\n六智能体管线 + 七层数据架构 + 进化闭环\n从人工改写 → Gene/Capsule → Evolver → Hub"),
    (GREEN, "③ 可验证进化", "指标仪表盘实时追踪 6 项核心指标\n每次进化后指标自动更新趋势\n34 个测试用例保障代码质量"),
]
for i, (accent, title, desc) in enumerate(contribs):
    x = Inches(0.8 + i * 4.1)
    add_box(s12, x, Inches(1.6), Inches(3.8), Inches(3.0), PANEL, accent)
    add_text(s12, x + Inches(0.2), Inches(1.7), Inches(3.4), Inches(0.5),
        title, size=18, color=accent, bold=True)
    add_multiline(s12, x + Inches(0.2), Inches(2.4), Inches(3.4), Inches(2.0),
        desc.split('\n'), size=12, color=TEXT, line_spacing=2.0)

add_box(s12, Inches(0.8), Inches(5.2), Inches(11.7), Inches(1.8), RGBColor(0x18, 0x22, 0x38), BLUE)
add_text(s12, Inches(1), Inches(5.3), Inches(11.3), Inches(0.5),
    "下一步计划", size=14, color=BLUE, bold=True)
next_steps = [
    "接入真实订单与对话数据，替换模拟指标",
    "部署到腾讯云服务器，公网可访问",
    "参与 EvoMap 网络任务认领与 Swarm 协作",
    "引入 embedding 向量检索替代纯关键词匹配",
]
add_multiline(s12, Inches(1), Inches(5.8), Inches(11.3), Inches(1.0),
    next_steps, size=12, color=TEXT2)

# ── 保存 ──
path = '/Users/richiewu/Desktop/四维应答/deploy/PearlCare-路演.pptx'
prs.save(path)
print(f'✅ PPT 已保存到: {path}')
print(f'   共 {len(prs.slides)} 页')
