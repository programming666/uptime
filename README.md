# Uptime Monitor

一个简单但功能完整的网站监控工具，用于检测服务的可用性。

## 功能特性

- 实时监控多个 URL 的可用性
- 自定义检测间隔
- Admin 管理界面
- 监控历史记录
- 响应时间统计

## 安装

```bash
npm install
```

## 配置

复制 `.env.example` 文件为 `.env` 并修改配置：

```bash
cp .env.example .env
```

编辑 `.env` 文件配置以下参数：

```env
# 服务器端口
PORT=1141

# 管理员账号（请修改为自己的账号密码）
ADMIN_USERNAME=your_username
ADMIN_PASSWORD=your_password

# Session 密钥（请使用随机字符串）
SESSION_SECRET=your_random_secret_key
```

## 使用

```bash
npm start
```

访问 http://localhost:1141 查看监控状态
访问 http://localhost:1141/admin 管理监控目标（需要登录）

## 安全提示

在生产环境使用时，请务必：
1. 修改 `.env` 中的管理员用户名和密码
2. 使用强随机字符串作为 `SESSION_SECRET`
3. 确保 `.env` 文件不要提交到版本控制系统
4. 使用 HTTPS
