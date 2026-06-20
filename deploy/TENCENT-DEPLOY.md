# PearlCare 腾讯云部署指南

## 部署前准备

### 1. 选择腾讯云服务器

| 服务类型 | 适用场景 | 推荐配置 | 月费预估 |
|---------|---------|---------|---------|
| **轻量应用服务器 (Lighthouse)** | 个人/小型演示 | 2核4G, 5Mbps | ¥50-100 |
| **云服务器 CVM** | 生产环境 | 2核4G, 按流量计费 | ¥100-200 |
| **云服务器 CVM** | 高并发生产 | 4核8G, 5Mbps | ¥200-400 |

> 推荐: **轻量应用服务器** 适合 PearlCare 演示/测试，一键部署，性价比高。

### 2. 购买服务器（如还没有）

1. 登录 [腾讯云控制台](https://console.cloud.tencent.com/)
2. 搜索 "轻量应用服务器" 或 "云服务器"
3. 选择:
   - **镜像**: Ubuntu 22.04 LTS (64位)
   - **地域**: 离你用户最近的地域（如广州/上海/北京）
   - **配置**: 2核4G 起步
   - **带宽**: 5Mbps 起步
4. 设置 root 密码或密钥登录
5. 记录公网 IP 地址

### 3. 安全组配置（重要！）

购买后，进入服务器详情 → 安全组/防火墙，放行以下端口：

| 端口 | 协议 | 来源 | 用途 |
|-----|------|------|------|
| 22 | TCP | 0.0.0.0/0 | SSH 登录 |
| 80 | TCP | 0.0.0.0/0 | HTTP 访问 |
| 443 | TCP | 0.0.0.0/0 | HTTPS 访问 |
| 3456 | TCP | 127.0.0.1/32 | 内部服务（可选） |

> ⚠️ 如果暂时没有域名，至少需要放行 80 端口。

---

## 部署步骤

### 步骤 1: 本地打包

```bash
cd /Users/richiewu/Desktop/四维应答

# 确认 .env 已配置
ls -la .env

# 运行打包脚本
bash deploy/pack.sh

# 会生成 pearlcare-deploy.tar.gz
```

### 步骤 2: 上传并解压到服务器

```bash
# 替换 your-server-ip 为你的服务器公网 IP
SERVER_IP="your-server-ip"

# 上传压缩包
scp pearlcare-deploy.tar.gz root@$SERVER_IP:/opt/

# SSH 登录服务器
ssh root@$SERVER_IP

# 在服务器上解压
cd /opt
mkdir -p pearlcare
tar -xzf pearlcare-deploy.tar.gz -C pearlcare/
cd pearlcare
```

### 步骤 3: 运行部署脚本

```bash
cd /opt/pearlcare
bash deploy/tencent-cloud.sh
```

脚本会自动完成：
- 安装 Node.js 22
- 安装 PM2 进程守护
- 安装项目依赖
- 启动应用服务
- 设置开机自启

### 步骤 4: 配置 Nginx（可选但推荐）

```bash
# 安装 Nginx
sudo apt-get update
sudo apt-get install -y nginx

# 复制配置
sudo cp deploy/nginx.conf /etc/nginx/sites-available/pearlcare
sudo ln -sf /etc/nginx/sites-available/pearlcare /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default

# 编辑配置（可选：替换为域名）
sudo nano /etc/nginx/sites-available/pearlcare
# 将 server_name _; 改为 server_name your-domain.com;

# 测试并重载
sudo nginx -t
sudo systemctl reload nginx
```

### 步骤 5: 配置 HTTPS（可选，有域名时强烈推荐）

```bash
# 安装 Certbot
sudo apt-get install -y certbot python3-certbot-nginx

# 申请证书（替换为你的域名）
sudo certbot --nginx -d your-domain.com

# 按提示操作，自动配置 HTTPS
```

---

## 部署后验证

### 1. 检查服务状态

```bash
pm2 status
pm2 logs pearlcare
```

### 2. 本地测试

```bash
# 在服务器上测试
curl http://localhost:3456/api/状态
```

### 3. 浏览器访问

- 无 Nginx: `http://你的服务器IP:3456`
- 有 Nginx: `http://你的服务器IP`
- 有 HTTPS: `https://your-domain.com`

---

## 常用运维命令

```bash
# 查看服务状态
pm2 status

# 查看日志
pm2 logs pearlcare
pm2 logs pearlcare --lines 100

# 重启服务
pm2 restart pearlcare

# 停止服务
pm2 stop pearlcare

# 查看 Nginx 状态
sudo systemctl status nginx
sudo nginx -t

# 重启 Nginx
sudo systemctl reload nginx
```

---

## 安全注意事项

⚠️ **API Key 安全**

`.env` 文件包含敏感的 DeepSeek API Key，请注意：

1. **不要**将 `.env` 提交到 Git 仓库（已配置 .gitignore）
2. **不要**在公共仓库分享包含 API Key 的代码
3. 服务器上确保 `.env` 文件权限正确:
   ```bash
   chmod 600 .env
   ```
4. 如果 API Key 泄露，立即到 DeepSeek 控制台重新生成

⚠️ **服务器安全**

1. 使用密钥对登录而非密码（推荐）
2. 定期更新系统: `sudo apt-get update && sudo apt-get upgrade`
3. 配置防火墙（安全组）只放行必要端口

---

## 故障排查

### 问题 1: 应用无法启动

```bash
# 检查 .env 配置
cat .env | grep OPENAI_API_KEY

# 手动测试启动
node web-demo.js
# 查看报错信息
```

### 问题 2: Nginx 502 错误

```bash
# 检查 Node.js 服务是否运行
pm2 status

# 检查端口占用
ss -tlnp | grep 3456

# 查看 Nginx 错误日志
sudo tail -f /var/log/nginx/pearlcare-error.log
```

### 问题 3: 无法访问网站

1. 检查安全组/防火墙是否放行 80/443 端口
2. 检查 Nginx 配置是否正确: `sudo nginx -t`
3. 检查应用是否监听正确: `curl http://localhost:3456`

---

## 快速参考（一条命令完成）

如果你已经有服务器并已配置好 `.env`，可以直接执行：

```bash
# 本地打包并上传
bash deploy/pack.sh && \
scp pearlcare-deploy.tar.gz root@你的服务器IP:/opt/ && \
ssh root@你的服务器IP "cd /opt && mkdir -p pearlcare && tar -xzf pearlcare-deploy.tar.gz -C pearlcare/ && cd pearlcare && bash deploy/tencent-cloud.sh"
```

---

## 腾讯云相关链接

- [腾讯云控制台](https://console.cloud.tencent.com/)
- [轻量应用服务器](https://console.cloud.tencent.com/lighthouse)
- [云服务器 CVM](https://console.cloud.tencent.com/cvm)
- [安全组配置](https://console.cloud.tencent.com/cvm/securitygroup)
- [域名注册](https://dnspod.cloud.tencent.com/)
