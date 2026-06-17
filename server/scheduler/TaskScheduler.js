const fs = require('fs');
const path = require('path');
const DataGenerator = require('../generator/DataGenerator');
const ModelParser = require('../models/ModelParser');
const DataConverter = require('../utils/converter');
const config = require('../config');

class TaskScheduler {
  constructor(options = {}) {
    this.interval = options.interval || config.scheduler.defaultInterval;
    this.count = options.count || config.scheduler.defaultCount;
    this.model = options.model || null;
    this.outputDir = options.outputDir || config.scheduler.defaultOutputDir;
    this.format = options.format || config.scheduler.defaultFormat;
    this.autoIncrementSeed = options.autoIncrementSeed !== false;

    this.timer = null;
    this.isRunning = false;
    this.executionCount = 0;
    this.lastExecutionTime = null;
    this.nextExecutionTime = null;
    this.generator = null;
    this.modelParser = new ModelParser();
    this.currentSeed = options.seed || Date.now();
    this.executionHistory = [];
    this.maxHistorySize = config.scheduler.maxHistorySize || 100;

    this.ensureOutputDir();
  }

  ensureOutputDir() {
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  setInterval(intervalMs) {
    if (intervalMs < config.scheduler.minInterval) {
      throw new Error(`时间间隔不能小于 ${config.scheduler.minInterval} 毫秒`);
    }
    this.interval = intervalMs;
    if (this.isRunning) {
      this.restart();
    }
  }

  setCount(count) {
    if (count < 1 || count > config.limits.maxGenerateCount) {
      throw new Error(`生成数量必须在 1 到 ${config.limits.maxGenerateCount} 之间`);
    }
    this.count = count;
  }

  setModel(model) {
    if (!model || !model.fields) {
      throw new Error('无效的数据模型');
    }
    this.model = this.modelParser.parse(model);
  }

  setOutputDir(dir) {
    this.outputDir = dir;
    this.ensureOutputDir();
  }

  setFormat(format) {
    if (!['json', 'csv'].includes(format)) {
      throw new Error('不支持的文件格式，仅支持 json 和 csv');
    }
    this.format = format;
  }

  setSeed(seed) {
    this.currentSeed = seed;
  }

  start(resetState = true) {
    if (this.isRunning) {
      return { success: false, message: '任务已在运行中' };
    }

    if (!this.model) {
      return { success: false, message: '请先设置数据模型' };
    }

    this.isRunning = true;
    if (resetState) {
      this.executionCount = 0;
      this.lastExecutionTime = null;
      this.executionHistory = [];
    }
    this.nextExecutionTime = new Date(Date.now() + this.interval);

    this.scheduleNext();

    return {
      success: true,
      message: '任务已启动',
      nextExecution: this.nextExecutionTime
    };
  }

  scheduleNext() {
    if (!this.isRunning) return;

    this.timer = setTimeout(() => {
      this.execute(true);
    }, this.interval);
  }

  async execute(isScheduled = false) {
    if (isScheduled && !this.isRunning) return;

    const startTime = Date.now();
    const executionId = this.executionCount + 1;
    let result = null;
    let error = null;

    try {
      this.generator = new DataGenerator(this.currentSeed);
      const data = this.generator.generate(this.model, this.count);
      const filename = this.generateFilename(executionId);
      const filePath = path.join(this.outputDir, filename);

      let content;
      if (this.format === 'csv') {
        content = DataConverter.toCSV(data, this.model.fields);
      } else {
        content = DataConverter.toJSON({
          executionId,
          generatedAt: new Date().toISOString(),
          seed: this.currentSeed,
          count: this.count,
          data: data
        });
      }

      fs.writeFileSync(filePath, content, 'utf8');

      result = {
        executionId,
        filename,
        filePath,
        recordCount: data.length,
        seed: this.currentSeed,
        format: this.format
      };

      if (this.autoIncrementSeed) {
        this.currentSeed++;
      }

      this.executionCount++;
      this.lastExecutionTime = new Date();
      this.nextExecutionTime = new Date(Date.now() + this.interval);

    } catch (err) {
      error = err.message;
      console.error(`[TaskScheduler] 执行任务 #${executionId} 失败:`, err);
    }

    const endTime = Date.now();
    const duration = endTime - startTime;

    const historyRecord = {
      executionId,
      startTime: new Date(startTime).toISOString(),
      endTime: new Date(endTime).toISOString(),
      duration,
      success: !error,
      result,
      error
    };

    this.executionHistory.unshift(historyRecord);
    if (this.executionHistory.length > this.maxHistorySize) {
      this.executionHistory.pop();
    }

    if (this.isRunning) {
      this.scheduleNext();
    }

    return historyRecord;
  }

  generateFilename(executionId) {
    const now = new Date();
    const timestamp = now.getFullYear().toString() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0') +
      String(now.getHours()).padStart(2, '0') +
      String(now.getMinutes()).padStart(2, '0') +
      String(now.getSeconds()).padStart(2, '0');

    const modelName = this.model.name || 'data';
    const ext = this.format === 'csv' ? '.csv' : '.json';

    return `${modelName}_${executionId}_${timestamp}${ext}`;
  }

  stop() {
    if (!this.isRunning) {
      return { success: false, message: '任务未在运行' };
    }

    this.isRunning = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    return {
      success: true,
      message: '任务已停止',
      executionCount: this.executionCount
    };
  }

  restart() {
    const wasRunning = this.isRunning;
    const currentCount = this.executionCount;
    if (wasRunning) {
      this.stop();
    }
    const result = this.start(false);
    this.executionCount = currentCount;
    return result;
  }

  async triggerNow() {
    return await this.execute();
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      interval: this.interval,
      intervalFormatted: this.formatInterval(this.interval),
      count: this.count,
      format: this.format,
      outputDir: this.outputDir,
      currentSeed: this.currentSeed,
      executionCount: this.executionCount,
      lastExecutionTime: this.lastExecutionTime ? this.lastExecutionTime.toISOString() : null,
      nextExecutionTime: this.nextExecutionTime ? this.nextExecutionTime.toISOString() : null,
      hasModel: !!this.model,
      modelName: this.model ? this.model.name : null
    };
  }

  getHistory(limit = 10) {
    return this.executionHistory.slice(0, Math.min(limit, this.maxHistorySize));
  }

  formatInterval(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) {
      return `${days}天${hours % 24}小时${minutes % 60}分钟`;
    } else if (hours > 0) {
      return `${hours}小时${minutes % 60}分钟`;
    } else if (minutes > 0) {
      return `${minutes}分钟${seconds % 60}秒`;
    } else {
      return `${seconds}秒`;
    }
  }

  updateConfig(options) {
    const wasRunning = this.isRunning;

    if (options.interval !== undefined) {
      this.setInterval(options.interval);
    }
    if (options.count !== undefined) {
      this.setCount(options.count);
    }
    if (options.model !== undefined) {
      this.setModel(options.model);
    }
    if (options.outputDir !== undefined) {
      this.setOutputDir(options.outputDir);
    }
    if (options.format !== undefined) {
      this.setFormat(options.format);
    }
    if (options.seed !== undefined) {
      this.setSeed(options.seed);
    }
    if (options.autoIncrementSeed !== undefined) {
      this.autoIncrementSeed = options.autoIncrementSeed;
    }

    if (wasRunning && options.interval !== undefined) {
      this.restart();
    }

    return {
      success: true,
      message: '配置已更新',
      status: this.getStatus()
    };
  }

  destroy() {
    this.stop();
    this.executionHistory = [];
  }
}

module.exports = TaskScheduler;
