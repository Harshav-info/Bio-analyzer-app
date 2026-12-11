const appJson = require('./app.json');

function normalizeBaseUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let val = raw.trim();
  if (!val || val === '/') return '';
  // If a full URL was supplied, extract its pathname
  if (/^https?:\/\//i.test(val)) {
    try {
      val = new URL(val).pathname;
    } catch {
      return '';
    }
  }
  val = val.replace(/\/+$/, '');
  if (!val || val === '/') return '';
  return val.startsWith('/') ? val : `/${val}`;
}

module.exports = ({ config }) => {
  const baseConfig = { ...(appJson.expo || {}), ...(config || {}) };
  const explicitBaseUrl = normalizeBaseUrl(process.env.EXPO_BASE_URL);
  const derivedBaseUrl = explicitBaseUrl || normalizeBaseUrl(process.env.BASE_URL);

  if (!derivedBaseUrl) {
    return baseConfig;
  }

  return {
    ...baseConfig,
    experiments: {
      ...(baseConfig.experiments || {}),
      baseUrl: derivedBaseUrl,
    },
  };
};
