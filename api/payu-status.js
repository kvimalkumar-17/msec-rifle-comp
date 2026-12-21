const { getIstEntryPricing } = require('../lib/pricing');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const pricing = getIstEntryPricing();
  const hasPayuConfig = Boolean((process.env.PAYU_MERCHANT_KEY || '').trim() && (process.env.PAYU_MERCHANT_SALT || '').trim());
  const payuMode = (process.env.PAYU_MODE || 'test').trim().toLowerCase();

  const resolvedMode = payuMode === 'live' ? 'live' : 'test';

  return res.status(200).json({
    ok: true,
    pricing,
    onlineGatewayConfigured: hasPayuConfig,
    payuConfigured: hasPayuConfig,
    mode: resolvedMode,
    payuMode: resolvedMode
  });
};

