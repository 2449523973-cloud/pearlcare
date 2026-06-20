#!/bin/bash
# PearlCare 腾讯云部署脚本
# 适用于: 腾讯云 CVM / Lighthouse (Ubuntu 22.04+)
#
# 使用方法:
#   1. 上传项目到服务器: scp -r . user@your-server-ip:/opt/pearlcare/
#   2. 在服务器上运行: bash deploy/tencent-cloud.sh

set -e

echo "=== PearlCare 腾讯云部署 ==="

# 1. 安装 Node.js 22+
if ! command -v node &> /dev/null; then
  echo "安装 Node.js 22..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
echo "Node.js $(node -v)"

# 2. 安装 PM2 (进程守护)
if ! command -v pm2 &> /dev/null; then
  echo "安装 PM2..."
  sudo npm install -g pm2
fi

# 3. 安装依赖
cd /opt/pearlcare
npm install --production

# 4. 配置环境变量 (需要手动创建)
if [ ! -f .env ]; then
  echo "请创建 .env 文件: cp .env.example .env 并填入密钥"
  exit 1
fi

# 5. 启动服务 (PM2 守护)
pm2 delete pearlcare 2>/dev/null || true
pm2 start web-demo.js --name pearlcare --max-memory-restart 512M
pm2 save
pm2 startup

echo "✅ PearlCare 已启动"
echo "   查看状态: pm2 status"
echo "   查看日志: pm2 logs pearlcare"
echo ""
echo "配置 Nginx 反向代理 (可选):"
echo "   sudo apt-get install -y nginx"
echo "   将 deploy/nginx.conf 复制到 /etc/nginx/sites-available/pearlcare"
echo "   sudo ln -s /etc/nginx/sites-available/pearlcare /etc/nginx/sites-enabled/"
echo "   sudo nginx -t && sudo systemctl reload nginx"
