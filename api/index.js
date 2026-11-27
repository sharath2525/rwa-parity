'use strict';

process.env.DISABLE_WORKER = '1';

const { createApp } = require('../server');

let appInstance;

module.exports = (req, res) => {
  if (!appInstance) {
    appInstance = createApp();
  }
  appInstance.server.emit('request', req, res);
};
