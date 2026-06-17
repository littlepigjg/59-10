const path = require('path');

module.exports = {
  server: {
    port: process.env.PORT || 3000,
    host: process.env.HOST || '0.0.0.0'
  },
  limits: {
    maxGenerateCount: 10000,
    maxPageSize: 1000,
    maxFields: 100,
    maxStringLength: 10000
  },
  scheduler: {
    defaultInterval: 60 * 60 * 1000,
    minInterval: 1000,
    defaultCount: 100,
    defaultFormat: 'json',
    defaultOutputDir: path.join(__dirname, '../output'),
    maxHistorySize: 100
  }
};
