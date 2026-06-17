const express = require('express');
const cors = require('cors');
const path = require('path');
const { router: apiRoutes, setScheduler } = require('./routes/api');
const TaskScheduler = require('./scheduler/TaskScheduler');
const config = require('./config');

const app = express();
const PORT = process.env.PORT || 3000;

const scheduler = new TaskScheduler();
setScheduler(scheduler);

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.use(express.static(path.join(__dirname, '../public')));

app.use('/api', apiRoutes);

app.get('/api', (req, res) => {
  res.json({
    name: 'Mock Data Generator API',
    version: '1.0.0',
    endpoints: {
      'POST /api/parse': '解析数据模型',
      'POST /api/generate': '生成数据',
      'POST /api/generate/page': '分页生成数据',
      'POST /api/export/json': '导出JSON',
      'POST /api/export/csv': '导出CSV',
      'GET /api/types': '获取支持的类型和格式',
      'GET /api/templates': '获取预设模板',
      'GET /api/scheduler/status': '获取调度器状态',
      'POST /api/scheduler/start': '启动定时任务',
      'POST /api/scheduler/stop': '停止定时任务',
      'POST /api/scheduler/trigger': '手动触发一次任务',
      'POST /api/scheduler/config': '更新调度器配置',
      'GET /api/scheduler/history': '获取执行历史记录'
    }
  });
});

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({
      success: false,
      error: 'API endpoint not found'
    });
  } else {
    res.sendFile(path.join(__dirname, '../public/index.html'));
  }
});

app.use((err, req, res, next) => {
  console.error('Server Error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal Server Error',
    message: err.message
  });
});

app.listen(PORT, () => {
  const status = scheduler.getStatus();
  console.log(`
╔════════════════════════════════════════════════════════════╗
║                                                            ║
║   🚀 Mock Data Generator Service Started!                  ║
║                                                            ║
║   Frontend: http://localhost:${PORT}                        ║
║   API:      http://localhost:${PORT}/api                     ║
║                                                            ║
║   ⏰ Task Scheduler:                                        ║
║      - Default interval: ${status.intervalFormatted}                        ║
║      - Default count: ${status.count} records                            ║
║      - Default format: ${status.format}                                  ║
║      - Output dir: ${status.outputDir}  ║
║                                                            ║
║   Press Ctrl+C to stop the server                          ║
║                                                            ║
╚════════════════════════════════════════════════════════════╝
  `);
});

process.on('SIGTERM', () => {
  console.log('\n收到 SIGTERM 信号，正在优雅关闭...');
  scheduler.destroy();
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('\n收到 SIGINT 信号，正在优雅关闭...');
  scheduler.destroy();
  process.exit(0);
});
