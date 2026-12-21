const crypto = require('crypto');
const { ELIGIBLE_DISTRICTS, calculateServerAmount } = require('../lib/pricing');

function sha512(str) {
  return crypto.createHash('sha512').update(String(str), 'utf8').digest('hex');
}

function parseJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try {
    return req.body ? JSON.parse(req.body) : {};
  } catch (e) {
    return {};
  }
}

function signExpectedState(payload, secret) {
  const json = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(json).digest('base64url');
  return `${json}.${sig}`;
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const body = parseJsonBody(req);
  const uid = String(body.uid || '').trim().toUpperCase();
  const firstname = String(body.name || body.firstname || '').trim().slice(0, 60);
  const email = String(body.email || '').trim().slice(0, 80);
  const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
  const district = String(body.district || '').trim();
  const isIssfQualified = Boolean(body.isIssfQualified);
  const lunchRequired = Boolean(body.lunchRequired);
  const selectedEvents = Array.isArray(body.selectedEvents) ? body.selectedEvents : [];

  if (!uid) {
    return res.status(400).json({ ok: false, error: 'Participant UID is required.' });
  }
  if (!firstname || !email || phone.length !== 10) {
    return res.status(400).json({ ok: false, error: 'Valid name, email, and 10-digit mobile number are required.' });
  }
  if (isIssfQualified) {
    return res.status(403).json({
      ok: false,
      error: 'ISSF-qualified shooters cannot register online and must apply via paper application without medal/merit eligibility.'
    });
  }
  if (!ELIGIBLE_DISTRICTS.includes(district)) {
    return res.status(400).json({
      ok: false,
      error: `Invalid district. Eligible districts: ${ELIGIBLE_DISTRICTS.join(', ')}.`
    });
  }

  const calc = calculateServerAmount(selectedEvents);
  if (!calc.ok) {
    return res.status(400).json({ ok: false, error: calc.error, pricing: calc.pricing });
  }

  const payuKey = (process.env.PAYU_MERCHANT_KEY || '').trim();
  const payuSalt = (process.env.PAYU_MERCHANT_SALT || '').trim();
  const payuMode = (process.env.PAYU_MODE || 'test').trim().toLowerCase();
  const actionUrl = payuMode === 'live'
    ? (process.env.PAYU_LIVE_URL || 'https://secure.payu.in/_payment')
    : (process.env.PAYU_TEST_URL || 'https://test.payu.in/_payment');

  if (!payuKey || !payuSalt) {
    return res.status(503).json({
      ok: false,
      configRequired: true,
      mode: payuMode,
      serverCalculation: {
        phase: calc.pricing.phase,
        eventCount: calc.eventCount,
        perEventFee: calc.perEventFee,
        amount: calc.amount,
        amountFormatted: calc.amountFormatted
      },
      error: 'PayU Test Mode server credentials (PAYU_MERCHANT_KEY and PAYU_MERCHANT_SALT) are not configured in server environment variables.'
    });
  }

  const host = req.headers['x-forwarded-host'] || req.headers.host || 'msec-rifle-comp.vercel.app';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const baseUrl = `${proto}://${host}`;
  const txnid = `MSEC${Date.now()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`.slice(0, 25);
  const productinfo = `MSEC2027-${uid}-${calc.eventCount}EV`;

  const udf1 = uid;
  const udf2 = calc.pricing.phase; // normal | late
  const udf3 = String(calc.eventCount);
  const udf4 = lunchRequired ? 'lunch_yes' : 'lunch_no';
  const udf5 = signExpectedState({
    uid,
    txnid,
    amount: calc.amountFormatted,
    phase: calc.pricing.phase,
    perEventFee: calc.perEventFee,
    eventCount: calc.eventCount,
    iat: Date.now()
  }, payuSalt);

  // PayU Request Hash:
  // sha512(key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT)
  const hashSeq = [
    payuKey,
    txnid,
    calc.amountFormatted,
    productinfo,
    firstname,
    email,
    udf1,
    udf2,
    udf3,
    udf4,
    udf5,
    '', '', '', '', '',
    payuSalt
  ].join('|');

  const hash = sha512(hashSeq);
  const callbackUrl = `${baseUrl}/api/payu-callback`;

  return res.status(200).json({
    ok: true,
    mode: payuMode === 'live' ? 'live' : 'test',
    actionUrl,
    serverCalculation: {
      phase: calc.pricing.phase,
      eventCount: calc.eventCount,
      perEventFee: calc.perEventFee,
      amount: calc.amount,
      amountFormatted: calc.amountFormatted
    },
    fields: {
      key: payuKey,
      txnid,
      amount: calc.amountFormatted,
      productinfo,
      firstname,
      email,
      phone,
      surl: callbackUrl,
      furl: callbackUrl,
      hash,
      udf1,
      udf2,
      udf3,
      udf4,
      udf5
    }
  });
};

