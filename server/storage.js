const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../data');
const MONITORS_FILE = path.join(DATA_DIR, 'monitors.json');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

// 确保数据目录存在
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// 初始化监控配置文件
if (!fs.existsSync(MONITORS_FILE)) {
  fs.writeFileSync(MONITORS_FILE, JSON.stringify([], null, 2));
}

// 初始化历史记录文件
if (!fs.existsSync(HISTORY_FILE)) {
  fs.writeFileSync(HISTORY_FILE, JSON.stringify({}, null, 2));
}

class Storage {
  // 读取所有监控目标
  getMonitors() {
    try {
      const data = fs.readFileSync(MONITORS_FILE, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      console.error('读取监控配置失败:', error);
      return [];
    }
  }

  // 保存监控目标
  saveMonitors(monitors) {
    try {
      fs.writeFileSync(MONITORS_FILE, JSON.stringify(monitors, null, 2));
      return true;
    } catch (error) {
      console.error('保存监控配置失败:', error);
      return false;
    }
  }

  // 添加监控目标
  addMonitor(monitor) {
    const monitors = this.getMonitors();
    const newMonitor = {
      id: Date.now().toString(),
      name: monitor.name,
      url: monitor.url,
      interval: monitor.interval || 60000, // 默认60秒
      method: monitor.method || 'GET',
      enabled: true,
      createdAt: new Date().toISOString()
    };
    monitors.push(newMonitor);
    this.saveMonitors(monitors);
    return newMonitor;
  }

  // 更新监控目标
  updateMonitor(id, updates) {
    const monitors = this.getMonitors();
    const index = monitors.findIndex(m => m.id === id);
    if (index === -1) return null;

    monitors[index] = { ...monitors[index], ...updates };
    this.saveMonitors(monitors);
    return monitors[index];
  }

  // 删除监控目标
  deleteMonitor(id) {
    const monitors = this.getMonitors();
    const filtered = monitors.filter(m => m.id !== id);
    if (filtered.length === monitors.length) return false;

    this.saveMonitors(filtered);
    return true;
  }

  // 读取历史记录
  getHistory() {
    try {
      const data = fs.readFileSync(HISTORY_FILE, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      console.error('读取历史记录失败:', error);
      return {};
    }
  }

  // 保存历史记录
  saveHistory(history) {
    try {
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2));
      return true;
    } catch (error) {
      console.error('保存历史记录失败:', error);
      return false;
    }
  }

  // 添加历史记录
  addHistoryRecord(monitorId, record) {
    const history = this.getHistory();
    if (!history[monitorId]) {
      history[monitorId] = [];
    }

    // 保持最近45条记录
    history[monitorId].unshift(record);
    if (history[monitorId].length > 45) {
      history[monitorId] = history[monitorId].slice(0, 45);
    }

    this.saveHistory(history);
  }

  // 获取特定监控目标的历史记录
  getMonitorHistory(monitorId, limit = 20) {
    const history = this.getHistory();
    return (history[monitorId] || []).slice(0, limit);
  }
}

module.exports = new Storage();
