#!/bin/bash
#  PearlCare 一键部署脚本（本地执行）
#  用法: bash deploy/deploy-to-server.sh
#  需要替换 SERVER_IP 为你自己的服务器 IP

set -e

SERVER_IP="39.182.89.37"
SSH_USER="root"
DEPLOY_PATH="/opt/pearlcare"

echo "🚀 PearlCare 部署到腾讯云服务器: $SERVER_IP"
echo "===================================="

# 1. 本地打包
echo "📦 1. 本地打包..."
cd "$(dirname "$0")/.."
bash deploy/pack.sh

# 2. 上传
echo "📤 2. 上传部署包到服务器..."
scp pearlcare-deploy.tar.gz ${SSH_USER}@${SERVER_IP}:/tmp/

# 3. 远程执行部署
echo "🖥️ 3. 连接服务器并执行部署..."
ssh ${SSH_USER}@${SERVER_IP} << REMOTE_EOF
set -e

echo "📂 解压部署包..."
mkdir -p ${DEPLOY_PATH}
rm -rf ${DEPLOY_PATH}/*
tar -xzf /tmp/pearlcare-deploy.tar.gz -C ${DEPLOY_PATH}/
cd ${DEPLOY_PATH}

echo "🔧 运行部署脚本..."
bash deploy/tencent-cloud.sh

echo "✅ 部署完成！"
echo ""
echo "📋 服务状态:"
pm2 status

echo ""
echo "🌐 访问地址: http://${SERVER_IP}"
echo "📊 查看日志: pm2 logs pearlcare"
echo "🔄 重启服务: pm2 restart pearlcare"
echo "🛑 停止服务: pm2 stop pearlcare"
REMOTE_EOF

echo ""
echo "✅ 全部完成！"
echo "🌐 访问: http://${SERVER_IP}"
