const { createApp } = require('../server');

let cachedApp = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApp();
  }
  return cachedApp;
}

module.exports = (req, res) => {
  const app = getApp();
  return app(req, res);
};
