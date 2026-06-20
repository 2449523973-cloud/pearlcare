#!/bin/bash
# PearlCare 腾讯云部署脚本（增强版）
# 适用于: 腾讯云 CVM / Lighthouse (Ubuntu 22.04+)
#
# 使用方法:
#   1. 上传项目到服务器: scp -r pearlcare-deploy.tar.gz user@your-server-ip:/opt/
#   2. 在服务器上解压并运行: cd /opt/pearlcare && bash deploy/tencent-cloud.sh
#   3. 确保 .env 文件已存在且 API Key 已配置（脚本会检查）

set -e

APP_NAME="pearlcare"
APP_DIR="/opt/pearlcare"
NODE_VERSION="22"

echo ""
echo "═══════════════════════════════════════════════════════"
echo "  PearlCare 腾讯云部署脚本"
echo "  支持: CVM / Lighthouse / 轻量应用服务器"
echo "═══════════════════════════════════════════════════════"
echo ""

# 检查是否在正确的目录
if [ ! -f "web-demo.js" ]; then
    echo "❌ 错误: 未找到 web-demo.js，请确保在项目根目录运行此脚本"
    echo "   正确路径: cd /opt/pearlcare && bash deploy/tencent-cloud.sh"
    exit 1
fi

# 检查 .env 文件
if [ ! -f ".env" ]; then
    echo "❌ 错误: 未找到 .env 文件"
    echo ""
    echo "   请执行以下步骤创建环境配置文件:"
    echo "   1. cp .env.example .env"
    echo "   2. 编辑 .env 填入你的 DeepSeek API Key 和其他配置"
    echo "   3. 重新运行此脚本"
    echo ""
    exit 1
fi

# 检查 API Key 是否已配置
if ! grep -q "OPENAI_API_KEY=sk-" .env 2>/dev/null; then
    echo "⚠️  警告: .env 中似乎未配置 OPENAI_API_KEY"
    echo "   部署后应用将无法调用模型，请确认 .env 配置正确"
    read -p "   是否继续? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
fi

echo "✅ 项目目录检查通过"
echo "✅ 环境变量配置已存在"
echo ""

# 1. 安装 Node.js
if ! command -v node &> /dev/null || [ "$(node -v | cut -d'v' -f2 | cut -d'.' -f1)" != "$NODE_VERSION" ]; then
    echo "📦 安装 Node.js $NODE_VERSION..."
    curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | sudo -E bash -
    sudo apt-get install -y nodejs
fi
echo "✅ Node.js $(node -v)"

# 2. 安装 PM2
if ! command -v pm2 &> /dev/null; then
    echo "📦 安装 PM2 (进程守护)..."
    sudo npm install -g pm2
fi
echo "✅ PM2 $(pm2 -v)"

# 3. 安装依赖
echo "📦 安装项目依赖..."
npm install --production

# 4. 测试启动（验证配置正确）
echo "🧪 测试启动应用..."
timeout 5s node web-demo.js &
TEST_PID=$!
sleep 2
if kill -0 $TEST_PID 2>/dev/null; then
    kill $TEST_PID 2>/dev/null
    wait $TEST_PID 2>/dev/null
    echo "✅ 应用启动测试通过"
else
    echo "❌ 应用启动测试失败，请检查 .env 配置和依赖"
    exit 1
fi

# 5. 启动服务（PM2 守护）
echo "🚀 启动 PearlCare 服务..."
pm2 delete $APP_NAME 2>/dev/null || true
pm2 start web-demo.js --name $APP_NAME --max-memory-restart 512M
pm2 save

# 设置 PM2 开机自启（如果未设置）
if ! systemctl is-enabled pm2-root 2>/dev/null | grep -q enabled; then
    echo "⚙️  设置 PM2 开机自启..."
    sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u $USER --hp $HOME 2>/dev/null || true
fi

echo ""
echo "═══════════════════════════════════════════════════════"
echo "  ✅ 部署完成！"
echo "═══════════════════════════════════════════════════════"
echo ""
echo "  服务状态:  pm2 status"
echo "  查看日志:  pm2 logs $APP_NAME"
echo "  重启服务:  pm2 restart $APP_NAME"
echo "  停止服务:  pm2 stop $APP_NAME"
echo ""
echo "  本地访问:  http://localhost:3456"
echo ""
echo "═══════════════════════════════════════════════════════"
echo "  下一步（推荐配置 Nginx 反向代理）:"
echo "═══════════════════════════════════════════════════════"
echo ""
echo "  1. 安装 Nginx:"
echo "     sudo apt-get install -y nginx"
echo ""
echo "  2. 复制配置:"
echo "     sudo cp deploy/nginx.conf /etc/nginx/sites-available/pearlcare"
echo "     sudo ln -sf /etc/nginx/sites-available/pearlcare /etc/nginx/sites-enabled/"
echo "     sudo rm -f /etc/nginx/sites-enabled/default"
echo ""
echo "  3. 编辑域名:"
echo "     sudo nano /etc/nginx/sites-available/pearlcare"
echo "     # 将 server_name 改为你的域名或服务器 IP"
echo ""
echo "  4. 测试并重载:"
echo "     sudo nginx -t && sudo systemctl reload nginx"
echo ""
echo "  5. 配置 SSL (Let's Encrypt):"
echo "     sudo apt-get install -y certbot python3-certbot-nginx"
echo "     sudo certbot --nginx -d your-domain.com"
echo ""
echo "═══════════════════════════════════════════════════════"
