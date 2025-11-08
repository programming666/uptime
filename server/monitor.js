const axios = require('axios');
const https = require('https');
const tls = require('tls');
const { URL } = require('url');
const storage = require('./storage');

class MonitorService {
  constructor() {
    this.timers = new Map(); // 存储每个监控目标的定时器
    this.currentStatus = new Map(); // 存储当前状态
  }

  // 启动所有监控
  startAll() {
    const monitors = storage.getMonitors();
    monitors.forEach(monitor => {
      if (monitor.enabled) {
        this.start(monitor);
      }
    });
    console.log(`已启动 ${monitors.length} 个监控任务`);
  }

  // 启动单个监控
  start(monitor) {
    // 如果已经存在定时器，先停止
    this.stop(monitor.id);

    // 立即执行一次检查
    this.check(monitor);

    // 设置定时检查
    const timer = setInterval(() => {
      this.check(monitor);
    }, monitor.interval);

    this.timers.set(monitor.id, timer);
    console.log(`监控已启动: ${monitor.name} (${monitor.url}), 间隔: ${monitor.interval}ms`);
  }

  // 停止单个监控
  stop(monitorId) {
    const timer = this.timers.get(monitorId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(monitorId);
      console.log(`监控已停止: ${monitorId}`);
    }
  }

  // 停止所有监控
  stopAll() {
    this.timers.forEach((timer, id) => {
      clearInterval(timer);
    });
    this.timers.clear();
    console.log('所有监控已停止');
  }

  // 重启所有监控
  restartAll() {
    this.stopAll();
    this.startAll();
  }

  // 执行检查
  async check(monitor) {
    const startTime = Date.now();
    let status = 'unknown';
    let statusCode = null;
    let responseTime = 0;
    let errorMessage = null;
    let sslInfo = null;

    try {
      // 如果是HTTPS，获取SSL证书信息
      if (monitor.url.startsWith('https://')) {
        try {
          sslInfo = await this.getSSLInfo(monitor.url);
        } catch (sslError) {
          console.error(`获取SSL证书失败 ${monitor.name}:`, sslError.message);
        }
      }

      const response = await axios({
        method: monitor.method || 'GET',
        url: monitor.url,
        timeout: 30000, // 30秒超时
        validateStatus: () => true, // 接受所有状态码
        maxRedirects: 5
      });

      responseTime = Date.now() - startTime;
      statusCode = response.status;

      // 判断状态
      if (statusCode >= 200 && statusCode < 300) {
        status = 'up';
      } else if (statusCode >= 300 && statusCode < 400) {
        status = 'redirect';
      } else if (statusCode >= 400 && statusCode < 500) {
        status = 'client_error';
      } else {
        status = 'server_error';
      }
    } catch (error) {
      responseTime = Date.now() - startTime;
      status = 'down';

      if (error.code === 'ECONNREFUSED') {
        errorMessage = '连接被拒绝';
      } else if (error.code === 'ETIMEDOUT' || error.code === 'ECONNABORTED') {
        errorMessage = '连接超时';
      } else if (error.code === 'ENOTFOUND') {
        errorMessage = 'DNS解析失败';
      } else if (error.code === 'ECONNRESET') {
        errorMessage = '连接被重置';
      } else {
        errorMessage = error.message;
      }
    }

    // 记录结果
    const record = {
      timestamp: new Date().toISOString(),
      status,
      statusCode,
      responseTime,
      error: errorMessage
    };

    // 更新当前状态
    this.currentStatus.set(monitor.id, {
      ...monitor,
      lastCheck: record.timestamp,
      status: status,
      statusCode: statusCode,
      responseTime: responseTime,
      error: errorMessage,
      ssl: sslInfo
    });

    // 保存到历史记录
    storage.addHistoryRecord(monitor.id, record);

    console.log(`检查完成: ${monitor.name} - ${status} (${responseTime}ms)`);
  }

  // 获取SSL证书信息
  async getSSLInfo(url) {
    return new Promise((resolve, reject) => {
      try {
        const urlObj = new URL(url);
        const hostname = urlObj.hostname;
        const port = urlObj.port || 443;

        const socket = tls.connect(port, hostname, {
          servername: hostname,
          rejectUnauthorized: false // 即使证书无效也获取信息
        }, () => {
          const cert = socket.getPeerCertificate(true);

          if (!cert || Object.keys(cert).length === 0) {
            socket.destroy();
            return reject(new Error('无法获取证书'));
          }

          const now = new Date();
          const validFrom = new Date(cert.valid_from);
          const validTo = new Date(cert.valid_to);
          const daysRemaining = Math.floor((validTo - now) / (1000 * 60 * 60 * 24));

          const sslInfo = {
            validFrom: cert.valid_from,
            validTo: cert.valid_to,
            daysRemaining: daysRemaining,
            issuer: {
              organization: cert.issuer.O || 'N/A',
              commonName: cert.issuer.CN || 'N/A',
              country: cert.issuer.C || 'N/A'
            },
            subject: {
              organization: cert.subject.O || 'N/A',
              commonName: cert.subject.CN || 'N/A',
              country: cert.subject.C || 'N/A'
            },
            isValid: now >= validFrom && now <= validTo
          };

          socket.destroy();
          resolve(sslInfo);
        });

        socket.on('error', (error) => {
          socket.destroy();
          reject(error);
        });

        socket.setTimeout(10000, () => {
          socket.destroy();
          reject(new Error('连接超时'));
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  // 获取所有监控的当前状态
  getAllStatus() {
    const monitors = storage.getMonitors();
    return monitors.map(monitor => {
      const currentStatus = this.currentStatus.get(monitor.id);
      return {
        ...monitor,
        ...currentStatus,
        isRunning: this.timers.has(monitor.id)
      };
    });
  }

  // 获取单个监控状态
  getStatus(monitorId) {
    const monitor = storage.getMonitors().find(m => m.id === monitorId);
    if (!monitor) return null;

    const currentStatus = this.currentStatus.get(monitorId);
    return {
      ...monitor,
      ...currentStatus,
      isRunning: this.timers.has(monitorId)
    };
  }
}

module.exports = new MonitorService();
