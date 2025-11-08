require('dotenv').config();
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const storage = require('./storage');
const monitorService = require('./monitor');

const app = express();
const PORT = process.env.PORT || 3000;

// 管理员账号配置（从环境变量读取）
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const ADMIN_PASSWORD_HASH = bcrypt.hashSync(ADMIN_PASSWORD, 10);
const SESSION_SECRET = process.env.SESSION_SECRET || 'change-this-secret-in-production';

// 中间件
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '../public')));

// Session 配置
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000 // 24小时
  }
}));

// 鉴权中间件
function requireAuth(req, res, next) {
  if (req.session && req.session.isAuthenticated) {
    return next();
  }
  res.status(401).json({ error: '未授权，请先登录' });
}

// ===== 页面路由 =====

// 管理后台页面
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/admin.html'));
});

// 登录页面
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/login.html'));
});

// ===== API 路由 =====

// 登录
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;

  if (username === ADMIN_USERNAME && bcrypt.compareSync(password, ADMIN_PASSWORD_HASH)) {
    req.session.isAuthenticated = true;
    req.session.username = username;
    res.json({ success: true, message: '登录成功' });
  } else {
    res.status(401).json({ success: false, message: '用户名或密码错误' });
  }
});

// 登出
app.post('/api/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ error: '登出失败' });
    }
    res.json({ success: true, message: '登出成功' });
  });
});

// 检查登录状态
app.get('/api/auth/status', (req, res) => {
  res.json({
    isAuthenticated: !!(req.session && req.session.isAuthenticated),
    username: req.session?.username
  });
});

// 获取所有监控状态（公开）
app.get('/api/monitors', (req, res) => {
  const monitors = monitorService.getAllStatus();
  res.json(monitors);
});

// 获取单个监控状态（公开）
app.get('/api/monitors/:id', (req, res) => {
  const monitor = monitorService.getStatus(req.params.id);
  if (!monitor) {
    return res.status(404).json({ error: '监控目标不存在' });
  }
  res.json(monitor);
});

// 获取监控历史记录（公开）
app.get('/api/monitors/:id/history', (req, res) => {
  const limit = parseInt(req.query.limit) || 20;
  const history = storage.getMonitorHistory(req.params.id, limit);
  res.json(history);
});

// 添加监控目标（需要鉴权）
app.post('/api/monitors', requireAuth, (req, res) => {
  const { name, url, interval, method } = req.body;

  if (!name || !url) {
    return res.status(400).json({ error: '名称和 URL 不能为空' });
  }

  // 验证 URL 格式
  try {
    new URL(url);
  } catch (error) {
    return res.status(400).json({ error: 'URL 格式不正确' });
  }

  const monitor = storage.addMonitor({
    name,
    url,
    interval: interval || 60000,
    method: method || 'GET'
  });

  // 启动监控
  monitorService.start(monitor);

  res.json({ success: true, monitor });
});

// 更新监控目标（需要鉴权）
app.put('/api/monitors/:id', requireAuth, (req, res) => {
  const { name, url, interval, method, enabled } = req.body;

  const updates = {};
  if (name !== undefined) updates.name = name;
  if (url !== undefined) {
    try {
      new URL(url);
      updates.url = url;
    } catch (error) {
      return res.status(400).json({ error: 'URL 格式不正确' });
    }
  }
  if (interval !== undefined) updates.interval = interval;
  if (method !== undefined) updates.method = method;
  if (enabled !== undefined) updates.enabled = enabled;

  const monitor = storage.updateMonitor(req.params.id, updates);
  if (!monitor) {
    return res.status(404).json({ error: '监控目标不存在' });
  }

  // 重新启动监控
  if (monitor.enabled) {
    monitorService.start(monitor);
  } else {
    monitorService.stop(monitor.id);
  }

  res.json({ success: true, monitor });
});

// 删除监控目标（需要鉴权）
app.delete('/api/monitors/:id', requireAuth, (req, res) => {
  const success = storage.deleteMonitor(req.params.id);
  if (!success) {
    return res.status(404).json({ error: '监控目标不存在' });
  }

  // 停止监控
  monitorService.stop(req.params.id);

  res.json({ success: true, message: '删除成功' });
});

// 手动触发检查（需要鉴权）
app.post('/api/monitors/:id/check', requireAuth, async (req, res) => {
  const monitors = storage.getMonitors();
  const monitor = monitors.find(m => m.id === req.params.id);

  if (!monitor) {
    return res.status(404).json({ error: '监控目标不存在' });
  }

  await monitorService.check(monitor);
  const status = monitorService.getStatus(req.params.id);

  res.json({ success: true, status });
});

// 错误处理
app.use((err, req, res, next) => {
  console.error('服务器错误:', err);
  res.status(500).json({ error: '服务器内部错误' });
});

// 启动服务器
app.listen(PORT, () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
  console.log(`管理界面: http://localhost:${PORT}/admin`);

  // 启动所有监控任务
  monitorService.startAll();
});

// 优雅关闭
process.on('SIGTERM', () => {
  console.log('收到 SIGTERM 信号，正在关闭服务器...');
  monitorService.stopAll();
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('收到 SIGINT 信号，正在关闭服务器...');
  monitorService.stopAll();
  process.exit(0);
});
