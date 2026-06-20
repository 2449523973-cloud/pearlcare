#!/bin/bash
# PearlCare 部署打包脚本
# 在本地运行，生成 pearlcare-deploy.tar.gz 供上传到服务器

set -e

echo "📦 PearlCare 部署打包中..."

# 检查是否包含 .env
if [ ! -f ".env" ]; then
    echo "❌ 错误: 未找到 .env 文件，请先创建环境配置文件"
    echo "   cp .env.example .env"
    echo "   编辑 .env 填入 API Key 等配置"
    exit 1
fi

# 创建临时目录
TMP_DIR="/tmp/pearlcare-deploy-$$"
mkdir -p "$TMP_DIR"

# 打包文件清单
FILES=(
    "web-demo.js"
    "demo.js"
    "package.json"
    "pnpm-lock.yaml"
    ".env"
    ".env.example"
    "src/"
    "assets/"
    "deploy/"
    "客服规则数据合集包/"
)

# 复制文件
echo "   复制项目文件..."
for f in "${FILES[@]}"; do
    if [ -e "$f" ]; then
        cp -r "$f" "$TMP_DIR/"
    else
        echo "   ⚠️  跳过: $f (不存在)"
    fi
done

# 排除不需要的文件
echo "   清理开发文件..."
rm -rf "$TMP_DIR/src/node_modules" 2>/dev/null || true
rm -rf "$TMP_DIR/deploy/*.tar.gz" 2>/dev/null || true

# 生成压缩包
OUTPUT="pearlcare-deploy.tar.gz"
echo "   生成压缩包: $OUTPUT"
tar -czf "$OUTPUT" -C "$TMP_DIR" .

# 清理临时目录
rm -rf "$TMP_DIR"

# 显示文件信息
ls -lh "$OUTPUT"

echo ""
echo "✅ 打包完成！"
echo ""
echo "📤 上传到服务器方式:"
echo ""
echo "  方式 1 - SCP (推荐):"
echo "     scp $OUTPUT root@你的服务器IP:/opt/"
echo "     ssh root@你的服务器IP 'cd /opt && tar -xzf $OUTPUT && cd pearlcare && bash deploy/tencent-cloud.sh'"
echo ""
echo "  方式 2 - 腾讯云轻量应用服务器 (lighthouse):"
echo "     先登录服务器，然后:"
echo "     wget http://你的本地IP或临时网盘/$OUTPUT"
echo "     cd /opt && tar -xzf $OUTPUT"
echo ""
echo "  方式 3 - 手动上传:"
echo "     使用 SFTP 工具 (如 FileZilla) 上传 $OUTPUT 到 /opt/"
echo "     ssh 到服务器后执行: cd /opt && tar -xzf $OUTPUT"
echo ""
