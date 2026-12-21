const crypto = require('crypto');
const https = require('https');
const querystring = require('querystring');

function sha512(str) {
  return crypto.createHash('sha512').update(String(str), 'utf8').digest('hex');
}

function parseFormBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        if (raw.trim().startsWith('{')) return resolve(JSON.parse(raw));
        return resolve(querystring.parse(raw));
      } catch (e) {
        return resolve({});
      }
    });
  });
}

function verifySignedState(token, secret) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    return JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch (e) {
    return null;
  }
}

function verifyPayuServerToServer({ key, salt, txnid, verifyUrl }) {
  const command = 'verify_payment';
  const hash = sha512(`${key}|${command}|${txnid}|${salt}`);
  const form = querystring.stringify({ key, command, var1: txnid, hash });

  return new Promise((resolve) => {
    const u = new URL(verifyUrl);
    const req = https.request({
      hostname: u.hostname,
      port: u.port || 443,
      path: `${u.pathname}${u.search}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(form)
      }
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try {
          resolve({ ok: true, json: JSON.parse(data) });
        } catch (e) {
          resolve({ ok: false, raw: data });
        }
      });
    });
    req.on('error', (err) => resolve({ ok: false, error: err.message }));
    req.write(form);
    req.end();
  });
}

function updateSupabaseRegistrationServer({ uid, patch }) {
  const supabaseUrl = (process.env.SUPABASE_URL || 'https://btcvzvvkrgyyrdsmolst.supabase.co').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return Promise.resolve({ ok: false, error: 'SUPABASE_SERVICE_ROLE_KEY is not configured.' });
  }
  const u = new URL(`${supabaseUrl}/rest/v1/registrations?uid=eq.${encodeURIComponent(uid)}`);
  const body = JSON.stringify(patch);
  return new Promise((resolve) => {
    const req = https.request({
      hostname: u.hostname,
      port: u.port || 443,
      path: `${u.pathname}${u.search}`,
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        Prefer: 'return=representation'
      }
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, data });
      });
    });
    req.on('error', (err) => resolve({ ok: false, error: err.message }));
    req.write(body);
    req.end();
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const payuKey = (process.env.PAYU_MERCHANT_KEY || '').trim();
  const payuSalt = (process.env.PAYU_MERCHANT_SALT || '').trim();
  const payuMode = (process.env.PAYU_MODE || 'test').trim().toLowerCase();
  const verifyUrl = payuMode === 'live'
    ? 'https://info.payu.in/merchant/postservice.php?form=2'
    : 'https://test.payu.in/merchant/postservice.php?form=2';

  if (!payuKey || !payuSalt) {
    return res.status(503).json({ ok: false, error: 'PayU server credentials are not configured.' });
  }

  const body = await parseFormBody(req);
  const status = String(body.status || '').trim().toLowerCase();
  const txnid = String(body.txnid || '').trim();
  const amount = String(body.amount || '').trim();
  const productinfo = String(body.productinfo || '').trim();
  const firstname = String(body.firstname || '').trim();
  const email = String(body.email || '').trim();
  const mihpayid = String(body.mihpayid || '').trim();
  const additionalCharges = String(body.additionalCharges || '').trim();
  const udf1 = String(body.udf1 || '').trim(); // uid
  const udf2 = String(body.udf2 || '').trim();
  const udf3 = String(body.udf3 || '').trim();
  const udf4 = String(body.udf4 || '').trim();
  const udf5 = String(body.udf5 || '').trim();
  const receivedHash = String(body.hash || '').trim().toLowerCase();

  // Reverse Hash:
  // sha512(SALT|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key)
  const coreSeq = [
    payuSalt,
    status,
    '', '', '', '', '',
    udf5,
    udf4,
    udf3,
    udf2,
    udf1,
    email,
    firstname,
    productinfo,
    amount,
    txnid,
    payuKey
  ].join('|');
  const expectedHash = sha512(additionalCharges ? `${additionalCharges}|${coreSeq}` : coreSeq).toLowerCase();

  const stateToken = verifySignedState(udf5, payuSalt);
  const hashMatches = Boolean(receivedHash && expectedHash === receivedHash);
  const tokenMatches = Boolean(
    stateToken &&
    stateToken.txnid === txnid &&
    stateToken.uid === udf1 &&
    Number(stateToken.amount).toFixed(2) === Number(amount).toFixed(2)
  );

  let s2sVerified = false;
  let verifiedAmountNum = 0;
  if (hashMatches && tokenMatches && status === 'success') {
    const s2s = await verifyPayuServerToServer({ key: payuKey, salt: payuSalt, txnid, verifyUrl });
    const txDetails = s2s.ok && s2s.json && s2s.json.transaction_details && s2s.json.transaction_details[txnid];
    if (txDetails && String(txDetails.status || '').toLowerCase() === 'success') {
      verifiedAmountNum = Number(txDetails.amt || txDetails.transaction_amount || 0);
      if (verifiedAmountNum.toFixed(2) === Number(stateToken.amount).toFixed(2)) {
        s2sVerified = true;
      }
    }
  }

  const uid = (stateToken && stateToken.uid) || udf1;
  let outcome = 'failed';
  if (status === 'success' && hashMatches && tokenMatches && s2sVerified) {
    const nowTs = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }) + ' IST';

    const dbRes = await updateSupabaseRegistrationServer({
      uid,
      patch: {
        payment_status: 'verified',
        payment_mode: payuMode === 'live' ? 'PayU Online Gateway' : 'PayU Online (Test Mode)',
        utr: mihpayid || txnid,
        payu_txnid: txnid,
        payu_mihpayid: mihpayid,
        payu_status: status,
        payu_verified_amount: verifiedAmountNum,
        amount: verifiedAmountNum,
        fee_tier: stateToken.phase,
        per_event_fee: stateToken.perEventFee,
        payment_timestamp: nowTs,
        payment_verified_at: nowTs,
        payment_verified_by: payuMode === 'live' ? 'PayU Server Verification' : 'PayU Test Mode Server Verification',
        payment_rejection_reason: '',
        registration_completed: true,
        updated_at: new Date().toISOString()
      }
    });
    outcome = dbRes.ok ? 'verified' : 'db_sync_pending';
  } else if (uid) {
    await updateSupabaseRegistrationServer({
      uid,
      patch: {
        payment_status: status === 'success' ? 'pending_verification' : 'rejected',
        payu_txnid: txnid,
        payu_mihpayid: mihpayid,
        payu_status: status || 'failed',
        payment_rejection_reason: !hashMatches
          ? 'PayU signature mismatch'
          : (!tokenMatches ? 'Fee mismatch against expected server amount' : 'Online payment was not completed or failed PayU server verification'),
        updated_at: new Date().toISOString()
      }
    });
  }

  const host = req.headers['x-forwarded-host'] || req.headers.host || 'msec-rifle-comp.vercel.app';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const redirectUrl = `${proto}://${host}/payment-checkout.html?uid=${encodeURIComponent(uid)}&txnid=${encodeURIComponent(txnid)}&serverCheck=${encodeURIComponent(outcome)}`;
  res.writeHead(303, { Location: redirectUrl });
  return res.end();
};

