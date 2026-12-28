/**
 * Google Drive OAuth2 REST v3 helper (zero external dependencies).
 * Creates one dedicated private folder per registration:
 * MSEC RIFLE COMPETITION / PARTICIPANTS / <FULLNAME>_<AADHAAR>_<UID> /
 */

const crypto = require('crypto');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

const DEFAULT_SUPABASE_URL = 'https://btcvzvvkrgyyrdsmolst.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_66N_BfSHKvCYKdfYsls79A_odfx8p7G';

const DOC_RULES = {
  photo: {
    prefix: 'Passport_Photo',
    maxBytes: 1024 * 1024,
    maxLabel: '1 MB',
    allowedFormats: ['jpg', 'png'],
    label: 'Passport Size Photo'
  },
  aadhar: {
    prefix: 'Aadhaar_Card',
    maxBytes: 1024 * 1024,
    maxLabel: '1 MB',
    allowedFormats: ['jpg', 'png', 'pdf'],
    label: 'Aadhaar Card'
  },
  birthCert: {
    prefix: 'Optional_Certificate',
    maxBytes: 1024 * 1024,
    maxLabel: '1 MB',
    allowedFormats: ['jpg', 'png', 'pdf'],
    label: 'Optional Certificate'
  },
  details: {
    prefix: 'Registration_Details',
    maxBytes: 1024 * 1024,
    maxLabel: '1 MB',
    allowedFormats: ['pdf'],
    label: 'Registration Details PDF'
  },
  detailsBackup: {
    prefix: 'Registration_Details',
    maxBytes: 64 * 1024,
    maxLabel: '64 KB',
    allowedFormats: ['json'],
    label: 'Registration Details Backup'
  },
  paymentProof: {
    prefix: 'Payment_Bill_Proof',
    maxBytes: 1024 * 1024,
    maxLabel: '1 MB',
    allowedFormats: ['jpg', 'png'],
    label: 'Payment Bill Receipt'
  },
  receipt: {
    prefix: 'Payment_Receipt',
    maxBytes: 1024 * 1024,
    maxLabel: '1 MB',
    allowedFormats: ['pdf'],
    label: 'Payment Receipt PDF'
  }
};

let cachedAccessToken = '';
let cachedTokenExpiryMs = 0;
let cachedParticipantsParentId = '';
let cachedParticipantsParentExpiryMs = 0;
let inFlightParticipantsParentPromise = null;
const participantFolderCache = new Map();
const inFlightFolderEnsureMap = new Map();
const inFlightFolderFindMap = new Map();
const folderDocMetaCache = new Map();
const inFlightFolderDocMap = new Map();
const adminVerifyCache = new Map();

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableDriveStatus(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function invalidateFolderDocCache(folderId, docKey) {
  if (!folderId) return;
  if (docKey) {
    folderDocMetaCache.delete(`${folderId}::${docKey}`);
  } else {
    for (const k of folderDocMetaCache.keys()) {
      if (k.startsWith(`${folderId}::`)) folderDocMetaCache.delete(k);
    }
  }
}

function getOAuthConfig() {
  const clientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const refreshToken = String(process.env.GOOGLE_REFRESH_TOKEN || '').trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Google Drive OAuth environment variables are not configured.');
  }
  return { clientId, clientSecret, refreshToken };
}

function escapeDriveQueryValue(val) {
  return String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function normalizeAadhaar(val) {
  return String(val || '').replace(/\D/g, '').slice(0, 12);
}

function sanitizeFolderNamePart(name) {
  return String(name || 'PARTICIPANT')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'PARTICIPANT';
}

function sanitizeUidPart(uid) {
  return String(uid || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '')
    .slice(0, 40);
}

function buildParticipantFolderName(name, aadhaar, uid) {
  const safeName = sanitizeFolderNamePart(name);
  const cleanAadhaar = normalizeAadhaar(aadhaar);
  const cleanUid = sanitizeUidPart(uid);
  const parts = [safeName];
  if (cleanAadhaar) parts.push(cleanAadhaar);
  if (cleanUid) parts.push(cleanUid);
  return parts.join('_');
}

async function getAccessToken() {
  const now = Date.now();
  if (cachedAccessToken && now < cachedTokenExpiryMs - 60000) {
    return cachedAccessToken;
  }

  const { clientId, clientSecret, refreshToken } = getOAuthConfig();
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token'
  });

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    cachedAccessToken = '';
    cachedTokenExpiryMs = 0;
    const msg = data.error_description || data.error || `OAuth token refresh failed (${res.status})`;
    throw new Error(msg);
  }

  cachedAccessToken = data.access_token;
  cachedTokenExpiryMs = now + Number(data.expires_in || 3500) * 1000;
  return cachedAccessToken;
}

async function driveJson(url, options = {}) {
  const maxRetries = 2;
  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const token = await getAccessToken();
    const headers = Object.assign({ Authorization: `Bearer ${token}` }, options.headers || {});
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 20000) : null;
    try {
      const res = await fetch(url, Object.assign({}, options, { headers, signal: controller ? controller.signal : undefined }));
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch (e) {
        data = { raw: text };
      }
      if (!res.ok) {
        const errMsg = (data && data.error && data.error.message) || `Google Drive HTTP ${res.status}`;
        const err = new Error(errMsg);
        err.status = res.status;
        if (attempt < maxRetries && isRetryableDriveStatus(res.status)) {
          lastErr = err;
          await sleepMs(attempt === 0 ? 300 : 800);
          continue;
        }
        throw err;
      }
      return data;
    } catch (err) {
      if (err && err.status && !isRetryableDriveStatus(err.status)) throw err;
      lastErr = err;
      if (attempt < maxRetries) {
        await sleepMs(attempt === 0 ? 300 : 800);
        continue;
      }
      throw lastErr;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
  throw lastErr || new Error('Google Drive request failed.');
}

async function findFolder(name, parentId) {
  const qParts = [
    "mimeType = 'application/vnd.google-apps.folder'",
    'trashed = false',
    `name = '${escapeDriveQueryValue(name)}'`
  ];
  if (parentId) {
    qParts.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id,name)',
    pageSize: '5'
  });
  const data = await driveJson(`${DRIVE_API}/files?${params.toString()}`);
  return (data.files && data.files[0]) || null;
}

async function createFolder(name, parentId, appProperties) {
  const metadata = {
    name,
    mimeType: 'application/vnd.google-apps.folder'
  };
  if (parentId) metadata.parents = [parentId];
  if (appProperties) metadata.appProperties = appProperties;

  return driveJson(`${DRIVE_API}/files?fields=id,name`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata)
  });
}

async function resolveParticipantsParentFolderId() {
  const directParticipantsId = String(process.env.GOOGLE_DRIVE_PARTICIPANTS_FOLDER_ID || '').trim();
  if (directParticipantsId) return directParticipantsId;

  const now = Date.now();
  if (cachedParticipantsParentId && now < cachedParticipantsParentExpiryMs) {
    return cachedParticipantsParentId;
  }
  if (inFlightParticipantsParentPromise) {
    return inFlightParticipantsParentPromise;
  }

  inFlightParticipantsParentPromise = (async () => {
    let rootId = String(process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || '').trim();
    if (!rootId) {
      let rootFolder = await findFolder('MSEC RIFLE COMPETITION', 'root');
      if (!rootFolder) {
        rootFolder = await createFolder('MSEC RIFLE COMPETITION', 'root');
      }
      rootId = rootFolder.id;
    }

    let participantsFolder = await findFolder('PARTICIPANTS', rootId);
    if (!participantsFolder) {
      participantsFolder = await createFolder('PARTICIPANTS', rootId);
    }
    cachedParticipantsParentId = participantsFolder.id;
    cachedParticipantsParentExpiryMs = Date.now() + 10 * 60 * 1000;
    return participantsFolder.id;
  })();

  try {
    return await inFlightParticipantsParentPromise;
  } finally {
    inFlightParticipantsParentPromise = null;
  }
}

async function findParticipantFolder({ aadhaar, uid, folderName, allowAadhaarFallback = false }) {
  const cleanAadhaar = normalizeAadhaar(aadhaar);
  const cleanUid = sanitizeUidPart(uid);
  const cacheKey = `${cleanUid}::${cleanAadhaar}`;

  // Fast path: reuse cached folder ID to eliminate 1-4 Drive search calls on repeated views/downloads
  const cached = participantFolderCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt && cached.folder && cached.folder.id) {
    return { folder: cached.folder, parentId: cached.parentId || cachedParticipantsParentId || '' };
  }

  // Coalesce concurrent requests for the same participant folder
  const inflightKey = `${cacheKey}::${allowAadhaarFallback ? '1' : '0'}`;
  if (inFlightFolderFindMap.has(inflightKey)) {
    return inFlightFolderFindMap.get(inflightKey);
  }

  const work = (async () => {
    const parentId = await resolveParticipantsParentFolderId();

    const saveCache = (folder) => {
      if (folder && folder.id && (cleanUid || cleanAadhaar)) {
        participantFolderCache.set(cacheKey, { folder, parentId, expiresAt: Date.now() + 10 * 60 * 1000 });
      }
      return { folder, parentId };
    };

    if (cleanUid) {
      const q = [
        "mimeType = 'application/vnd.google-apps.folder'",
        'trashed = false',
        `'${escapeDriveQueryValue(parentId)}' in parents`,
        `appProperties has { key='uid' and value='${escapeDriveQueryValue(cleanUid)}' }`
      ].join(' and ');
      const params = new URLSearchParams({ q, fields: 'files(id,name)', pageSize: '5' });
      const res = await driveJson(`${DRIVE_API}/files?${params.toString()}`);
      if (res.files && res.files[0]) return saveCache(res.files[0]);
    }

    if (folderName) {
      const byName = await findFolder(folderName, parentId);
      if (byName) return saveCache(byName);
    }

    if (allowAadhaarFallback && cleanAadhaar.length === 12) {
      const suffix = cleanUid ? `_${cleanUid}` : '';
      const legacyName = folderName && suffix && folderName.endsWith(suffix)
        ? folderName.slice(0, -suffix.length)
        : '';
      if (legacyName) {
        const legacyByName = await findFolder(legacyName, parentId);
        if (legacyByName) return saveCache(legacyByName);
      }
      const q = [
        "mimeType = 'application/vnd.google-apps.folder'",
        'trashed = false',
        `'${escapeDriveQueryValue(parentId)}' in parents`,
        `appProperties has { key='aadhaar' and value='${escapeDriveQueryValue(cleanAadhaar)}' }`
      ].join(' and ');
      const params = new URLSearchParams({ q, fields: 'files(id,name)', pageSize: '5' });
      const res = await driveJson(`${DRIVE_API}/files?${params.toString()}`);
      if (res.files && res.files[0]) return saveCache(res.files[0]);
    }

    return { folder: null, parentId };
  })();

  inFlightFolderFindMap.set(inflightKey, work);
  try {
    return await work;
  } finally {
    inFlightFolderFindMap.delete(inflightKey);
  }
}

async function ensureParticipantFolder({ name, aadhaar, uid }) {
  const folderName = buildParticipantFolderName(name, aadhaar, uid);
  const cleanAadhaar = normalizeAadhaar(aadhaar);
  const cleanUid = sanitizeUidPart(uid);
  const cacheKey = `${cleanUid}::${cleanAadhaar}`;

  const cached = participantFolderCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt && cached.folder && cached.folder.id) {
    return Object.assign({}, cached.folder, { isNewFolder: false });
  }

  if (inFlightFolderEnsureMap.has(cacheKey)) {
    return inFlightFolderEnsureMap.get(cacheKey);
  }

  const workPromise = (async () => {
    const found = await findParticipantFolder({ aadhaar: cleanAadhaar, uid: cleanUid, folderName, allowAadhaarFallback: false });
    if (found.folder) {
      participantFolderCache.set(cacheKey, { folder: found.folder, expiresAt: Date.now() + 5 * 60 * 1000 });
      return Object.assign({}, found.folder, { isNewFolder: false });
    }

    const appProps = {};
    if (cleanAadhaar) appProps.aadhaar = cleanAadhaar;
    if (cleanUid) appProps.uid = cleanUid;

    const created = await createFolder(folderName, found.parentId, appProps);
    participantFolderCache.set(cacheKey, { folder: created, expiresAt: Date.now() + 5 * 60 * 1000 });
    return Object.assign({}, created, { isNewFolder: true });
  })();

  inFlightFolderEnsureMap.set(cacheKey, workPromise);
  try {
    return await workPromise;
  } finally {
    inFlightFolderEnsureMap.delete(cacheKey);
  }
}

function detectBinaryFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { format: 'jpg', ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { format: 'png', ext: 'png', mime: 'image/png' };
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { format: 'webp', ext: 'webp', mime: 'image/webp' };
  }
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { format: 'pdf', ext: 'pdf', mime: 'application/pdf' };
  }
  const text = buffer.toString('utf8').trim();
  if (text.startsWith('{') && text.endsWith('}')) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { format: 'json', ext: 'json', mime: 'application/json' };
      }
    } catch (e) { }
  }
  return null;
}

function validateDocumentPayload({ docKey, base64Data, dataUrl }) {
  const rule = DOC_RULES[docKey];
  if (!rule) {
    throw new Error('Invalid document slot.');
  }

  let rawBase64 = String(base64Data || '').trim();
  if (!rawBase64 && dataUrl) {
    const match = String(dataUrl).match(/^data:[^;]+;base64,(.+)$/i);
    if (match) rawBase64 = match[1];
  }
  if (!rawBase64) {
    throw new Error(`${rule.label} file data is missing.`);
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  if (!buffer.length) {
    throw new Error(`${rule.label} file is empty.`);
  }
  if (buffer.length > rule.maxBytes) {
    throw new Error(`${rule.label} exceeds max allowed size of ${rule.maxLabel}.`);
  }

  const detected = detectBinaryFormat(buffer);
  if (!detected || !rule.allowedFormats.includes(detected.format)) {
    throw new Error(`${rule.label} must be ${rule.allowedFormats.map((f) => f.toUpperCase()).join(', ')} format.`);
  }

  return { rule, buffer, detected };
}

async function findDocumentsInFolder(folderId, docKey) {
  const cacheKey = `${folderId}::${docKey}`;
  const cached = folderDocMetaCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.files;
  }
  if (inFlightFolderDocMap.has(cacheKey)) {
    return inFlightFolderDocMap.get(cacheKey);
  }

  const work = (async () => {
    const q = [
      'trashed = false',
      `'${escapeDriveQueryValue(folderId)}' in parents`,
      `appProperties has { key='docKey' and value='${escapeDriveQueryValue(docKey)}' }`
    ].join(' and ');
    const params = new URLSearchParams({
      q,
      fields: 'files(id,name,mimeType,size,createdTime)',
      orderBy: 'createdTime asc',
      pageSize: '25'
    });
    const res = await driveJson(`${DRIVE_API}/files?${params.toString()}`);
    if (res.files && res.files.length > 0) {
      folderDocMetaCache.set(cacheKey, { files: res.files, expiresAt: Date.now() + 2 * 60 * 1000 });
      return res.files;
    }

    const rule = DOC_RULES[docKey];
    if (!rule) return [];
    const fallbackQ = [
      'trashed = false',
      `'${escapeDriveQueryValue(folderId)}' in parents`,
      `name contains '${escapeDriveQueryValue(rule.prefix)}'`
    ].join(' and ');
    const fallbackParams = new URLSearchParams({
      q: fallbackQ,
      fields: 'files(id,name,mimeType,size,createdTime)',
      orderBy: 'createdTime asc',
      pageSize: '25'
    });
    const fbRes = await driveJson(`${DRIVE_API}/files?${fallbackParams.toString()}`);
    const fbFiles = fbRes.files || [];
    if (fbFiles.length > 0) {
      folderDocMetaCache.set(cacheKey, { files: fbFiles, expiresAt: Date.now() + 2 * 60 * 1000 });
    }
    return fbFiles;
  })();

  inFlightFolderDocMap.set(cacheKey, work);
  try {
    return await work;
  } finally {
    inFlightFolderDocMap.delete(cacheKey);
  }
}

async function findDocumentInFolder(folderId, docKey, proofIndex) {
  const files = await findDocumentsInFolder(folderId, docKey);
  if (!files.length) return null;
  if (docKey === 'paymentProof') {
    const idxNum = typeof proofIndex === 'number' && !Number.isNaN(proofIndex)
      ? Math.max(0, Math.min(files.length - 1, proofIndex))
      : files.length - 1;
    return Object.assign({}, files[idxNum], { proofCount: files.length, proofIndex: idxNum });
  }
  return files[0];
}

function buildMultipartRelatedBody(boundary, metadata, fileBuffer, mimeType) {
  const head = Buffer.from(
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  return Buffer.concat([head, fileBuffer, tail]);
}

function pdfSafeText(str) {
  return String(str || '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapTextLines(text, maxChars) {
  const words = pdfSafeText(text).split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur ? `${cur} ${w}` : w).length <= maxChars) {
      cur = cur ? `${cur} ${w}` : w;
    } else {
      if (cur) lines.push(cur);
      cur = w.slice(0, maxChars);
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : ['-'];
}

function buildRegistrationSummaryPdfBuffer(details) {
  const d = details && typeof details === 'object' ? details : {};
  const docs = d.docs || {};
  const events = Array.isArray(d.selectedEvents) ? d.selectedEvents : [];
  const fullAddress = [d.address, d.city, d.district, d.state || 'Tamil Nadu', d.pincode].filter(Boolean).join(', ') || '-';
  const eventLines = events.length
    ? events.map((ev, i) => `${i + 1}. ${ev.code || ''} - ${ev.shortTitle || ev.title || ev.categoryName || ''}`)
    : [d.disciplines || 'None'];

  const rows = [
    ['Registration UID', d.uid || '-'],
    ['Submitted At', d.createdAt || new Date().toISOString()],
    ['Full Name', String(d.name || '-').toUpperCase()],
    ['Gender / DOB / Age', `${d.gender || '-'}  |  ${d.dob || '-'}  |  ${d.ageYears ? d.ageYears + ' Yrs' : '-'}`],
    ['Nationality', String(d.nationality || 'INDIAN').toUpperCase()],
    ['Aadhaar Number', normalizeAadhaar(d.aadhaarNumber) || '-'],
    ['NRAI ID', d.nraiId || 'Not Provided'],
    ['Email', d.email || '-'],
    ['Mobile / WhatsApp', `${d.phone || '-'}  /  ${d.whatsapp || d.phone || '-'}`],
    ['Father Name', d.fatherName || '-'],
    ['Mother Name', d.motherName || '-'],
    ['Marital / Spouse', `${d.maritalStatus || 'Unmarried'}  |  ${d.spouseName || '-'}`],
    ['Place of Birth', d.placeOfBirth || '-'],
    ['District & Club', `${d.district || '-'}  |  ${d.club || '-'}`],
    ['Association / Coach', `${d.assocName || '-'}  |  ${d.coachName || '-'}`],
    ['Postal Address', fullAddress],
    ['Age Category', d.categoryFull || d.category || '-'],
    ['Opted Categories', eventLines.join(' ; ')],
    ['Total Fee (INR)', `Rs. ${Number(d.amount || 0).toFixed(2)}`],
    ['Receipt / Order Ref', `${d.receiptNo || 'Pending'}  |  ${d.orderRef || '-'}`],
    ['Payment Mode / UTR', `${d.paymentMode || 'UPI QR Transfer'}  |  ${d.utr || d.razorpayPaymentId || 'Pending'}`],
    ['Payment Timestamp', d.paymentTimestamp || (d.registrationCompleted ? 'Recorded' : 'Awaiting Checkout')],
    ['Approval Status', String(d.status || 'pending').toUpperCase()],
    ['Photo File', (docs.photo && docs.photo.name) || '-'],
    ['Aadhaar File', (docs.aadhar && docs.aadhar.name) || '-'],
    ['Optional Cert File', (docs.birthCert && docs.birthCert.name) || 'Not Uploaded']
  ];

  let stream = '';
  // Top header banner
  stream += '0 0.247 0.541 rg 36 760 523 46 re f\n';
  stream += 'BT 1 1 1 rg /F2 13 Tf 48 787 Td (MSEC 10M AIR RIFLE CLUB - REGISTRATION DETAILS) Tj ET\n';
  stream += `BT 0.78 0.85 1 rg /F1 9 Tf 48 770 Td (UID: ${pdfSafeText(d.uid || '-')}   |   NAME: ${pdfSafeText(String(d.name || '-').toUpperCase())}) Tj ET\n`;

  let y = 742;
  for (const [label, value] of rows) {
    const wrapped = wrapTextLines(value, 66);
    for (let i = 0; i < wrapped.length && y > 35; i++) {
      if (i === 0) {
        stream += `BT 0.26 0.37 0.54 rg /F2 8.5 Tf 42 ${y} Td (${pdfSafeText(label)}:) Tj ET\n`;
      }
      stream += `BT 0.04 0.11 0.19 rg /F1 9 Tf 172 ${y} Td (${pdfSafeText(wrapped[i])}) Tj ET\n`;
      y -= 13;
    }
    stream += `0.85 0.88 0.94 RG 0.4 w 42 ${y + 8} m 553 ${y + 8} l S\n`;
    y -= 3;
  }

  const streamLen = Buffer.byteLength(stream, 'latin1');
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamLen} >>\nstream\n${stream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const o of objs) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += o;
  }
  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

function buildPaymentReceiptPdfBuffer(details) {
  const d = details && typeof details === 'object' ? details : {};
  const events = Array.isArray(d.selectedEvents) ? d.selectedEvents : [];
  const cats = events.length
    ? events.map((ev, i) => `${i + 1}. ${ev.code || ''} - ${ev.shortTitle || ev.title || ev.categoryName || ''}`).join(' ; ')
    : (d.disciplines || '-');

  const rows = [
    ['Receipt No', d.receiptNo || '-'],
    ['Order Reference', d.orderRef || '-'],
    ['Registration UID', d.uid || '-'],
    ['Participant Name', String(d.name || '-').toUpperCase()],
    ['Aadhaar Number', normalizeAadhaar(d.aadhaarNumber) || '-'],
    ['Mobile / Email', `${d.phone || '-'}  /  ${d.email || '-'}`],
    ['District / Club', `${d.district || '-'}  |  ${d.club || '-'}`],
    ['Payment Mode', d.paymentMode || 'UPI QR Transfer'],
    ['UTR / Payment Ref', d.utr || d.razorpayPaymentId || 'Pending'],
    ['Payment Timestamp', d.paymentTimestamp || new Date().toISOString()],
    ['Uploaded Bill File', d.paymentProofName || (d.payment && d.payment.proofName) || 'Attached'],
    ['Opted Categories', cats],
    ['Total Amount Paid', `Rs. ${Number(d.amount || 0).toFixed(2)}`],
    ['Verification Status', String(d.status || 'pending').toUpperCase()]
  ];

  let stream = '';
  stream += '0 0.247 0.541 rg 36 756 523 48 re f\n';
  stream += 'BT 1 1 1 rg /F2 13 Tf 48 784 Td (MSEC 10M AIR RIFLE CLUB - PAYMENT RECEIPT SUMMARY) Tj ET\n';
  stream += `BT 0.78 0.85 1 rg /F1 9 Tf 48 767 Td (RECEIPT: ${pdfSafeText(d.receiptNo || '-')}   |   UID: ${pdfSafeText(d.uid || '-')}) Tj ET\n`;

  let y = 734;
  for (const [label, value] of rows) {
    const wrapped = wrapTextLines(value, 64);
    for (let i = 0; i < wrapped.length && y > 45; i++) {
      if (i === 0) {
        stream += `BT 0.26 0.37 0.54 rg /F2 9 Tf 42 ${y} Td (${pdfSafeText(label)}:) Tj ET\n`;
      }
      stream += `BT 0.04 0.11 0.19 rg /F1 9.5 Tf 175 ${y} Td (${pdfSafeText(wrapped[i])}) Tj ET\n`;
      y -= 15;
    }
    stream += `0.85 0.88 0.94 RG 0.4 w 42 ${y + 9} m 553 ${y + 9} l S\n`;
    y -= 5;
  }

  const streamLen = Buffer.byteLength(stream, 'latin1');
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamLen} >>\nstream\n${stream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const o of objs) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += o;
  }
  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

async function listAllParticipantFolderFiles(folderId) {
  const params = new URLSearchParams({
    q: `trashed = false and '${escapeDriveQueryValue(folderId)}' in parents`,
    fields: 'files(id,name,mimeType,size,createdTime,appProperties)',
    orderBy: 'createdTime asc',
    pageSize: '100'
  });
  const res = await driveJson(`${DRIVE_API}/files?${params.toString()}`);
  return Array.isArray(res.files) ? res.files : [];
}

function matchExistingFilesByDocKey(allFiles, docKey) {
  const byProp = allFiles.filter((f) => f && f.appProperties && f.appProperties.docKey === docKey);
  if (byProp.length > 0) return byProp;
  const rule = DOC_RULES[docKey];
  if (!rule) return [];
  return allFiles.filter((f) => f && String(f.name || '').includes(rule.prefix));
}

async function uploadSingleValidatedDocToFolder({ folder, cleanAadhaar, cleanUid, docKey, validated, existingFiles }) {
  const { rule, buffer, detected } = validated;
  const filesList = Array.isArray(existingFiles) ? existingFiles : [];
  const existing = filesList[0] || null;
  const isAppendPaymentProof = docKey === 'paymentProof' && filesList.length > 0;
  const proofNumber = docKey === 'paymentProof' ? filesList.length + 1 : 1;
  const targetFileName = isAppendPaymentProof
    ? `${rule.prefix}_${proofNumber}.${detected.ext}`
    : `${rule.prefix}.${detected.ext}`;

  const boundary = `msec_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const metadata = {
    name: targetFileName,
    mimeType: detected.mime,
    appProperties: {
      docKey,
      aadhaar: cleanAadhaar,
      uid: cleanUid
    }
  };
  if (docKey === 'paymentProof') {
    metadata.appProperties.proofNumber = String(proofNumber);
  }

  if (existing && existing.id && !isAppendPaymentProof) {
    const body = buildMultipartRelatedBody(boundary, metadata, buffer, detected.mime);
    const updated = await driveJson(
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id,name,mimeType,size`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body
      }
    );
    invalidateFolderDocCache(folder.id, docKey);
    return {
      docKey,
      folderId: folder.id,
      folderName: folder.name,
      fileId: updated.id,
      fileName: updated.name,
      mimeType: updated.mimeType || detected.mime,
      sizeBytes: buffer.length
    };
  }

  metadata.parents = [folder.id];
  const body = buildMultipartRelatedBody(boundary, metadata, buffer, detected.mime);
  const created = await driveJson(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,size`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body
    }
  );
  invalidateFolderDocCache(folder.id, docKey);
  return {
    docKey,
    folderId: folder.id,
    folderName: folder.name,
    fileId: created.id,
    fileName: created.name,
    mimeType: created.mimeType || detected.mime,
    sizeBytes: buffer.length
  };
}

async function uploadParticipantDocument({ uid, name, aadhaar, docKey, base64Data, dataUrl, details }) {
  const cleanAadhaar = normalizeAadhaar(aadhaar);
  if (cleanAadhaar.length !== 12) {
    throw new Error('Valid 12-digit Aadhaar number is required for Drive folder placement.');
  }
  const cleanUid = sanitizeUidPart(uid);
  if (!cleanUid) {
    throw new Error('Valid registration UID is required for Drive folder placement.');
  }

  if (docKey === 'details' || docKey === 'receipt') {
    throw new Error('Registration Details and Receipt PDFs are local download only; Drive stores only participant-uploaded documents.');
  }
  const validated = validateDocumentPayload({ docKey, base64Data, dataUrl });
  const folder = await ensureParticipantFolder({ name, aadhaar: cleanAadhaar, uid: cleanUid });
  const existingFiles = folder.isNewFolder ? [] : await findDocumentsInFolder(folder.id, docKey);
  return uploadSingleValidatedDocToFolder({
    folder,
    cleanAadhaar,
    cleanUid,
    docKey,
    validated,
    existingFiles
  });
}

async function uploadParticipantDocumentsBatch({ uid, name, aadhaar, documents }) {
  const cleanAadhaar = normalizeAadhaar(aadhaar);
  if (cleanAadhaar.length !== 12) {
    throw new Error('Valid 12-digit Aadhaar number is required for Drive folder placement.');
  }
  const cleanUid = sanitizeUidPart(uid);
  if (!cleanUid) {
    throw new Error('Valid registration UID is required for Drive folder placement.');
  }
  const docs = Array.isArray(documents) ? documents : [];
  if (docs.length === 0) {
    throw new Error('At least one document must be supplied.');
  }

  const validatedList = docs.map((d) => {
    const dk = String((d && d.docKey) || '').trim();
    if (dk === 'details' || dk === 'receipt') {
      throw new Error('Registration Details and Receipt PDFs are local download only.');
    }
    return {
      docKey: dk,
      validated: validateDocumentPayload({
        docKey: dk,
        base64Data: d && d.base64Data,
        dataUrl: d && d.dataUrl
      })
    };
  });

  const folder = await ensureParticipantFolder({ name, aadhaar: cleanAadhaar, uid: cleanUid });
  const allExisting = folder.isNewFolder ? [] : await listAllParticipantFolderFiles(folder.id);

  const settled = await Promise.all(
    validatedList.map(async (item) => {
      const existingFiles = folder.isNewFolder ? [] : matchExistingFilesByDocKey(allExisting, item.docKey);
      return uploadSingleValidatedDocToFolder({
        folder,
        cleanAadhaar,
        cleanUid,
        docKey: item.docKey,
        validated: item.validated,
        existingFiles
      });
    })
  );

  return {
    folderId: folder.id,
    folderName: folder.name,
    isNewFolder: Boolean(folder.isNewFolder),
    files: settled
  };
}

async function trashDriveItem(itemId, trashedState = true) {
  if (!itemId) return false;
  await driveJson(`${DRIVE_API}/files/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: Boolean(trashedState) })
  });
  return true;
}

async function listParticipantsDriveFoldersByTrashed(isTrashed) {
  const parentId = await resolveParticipantsParentFolderId();
  const items = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q: `trashed = ${Boolean(isTrashed)} and mimeType = 'application/vnd.google-apps.folder' and '${escapeDriveQueryValue(parentId)}' in parents`,
      fields: 'nextPageToken,files(id,name,mimeType,createdTime,appProperties)',
      pageSize: '200'
    });
    if (pageToken) params.set('pageToken', pageToken);
    const data = await driveJson(`${DRIVE_API}/files?${params.toString()}`);
    if (Array.isArray(data && data.files)) items.push(...data.files);
    pageToken = (data && data.nextPageToken) || '';
  } while (pageToken);
  return { parentId, items };
}

async function setParticipantFoldersTrashedByUid({ uids, trashed = true, trashAllInParent = false }) {
  const uidSet = new Set((Array.isArray(uids) ? uids : []).map((u) => sanitizeUidPart(u)).filter(Boolean));
  const targetTrashed = Boolean(trashed);
  const { items } = await listParticipantsDriveFoldersByTrashed(!targetTrashed);
  const matched = trashAllInParent
    ? items
    : items.filter((f) => {
      const propUid = (f.appProperties && f.appProperties.uid) ? sanitizeUidPart(f.appProperties.uid) : '';
      if (propUid && uidSet.has(propUid)) return true;
      const m = String(f.name || '').toUpperCase().match(/(MSEC-[A-Z]+-\d+)/);
      return Boolean(m && uidSet.has(m[1]));
    });

  let updatedCount = 0;
  await Promise.all(matched.map(async (f) => {
    try {
      await trashDriveItem(f.id, targetTrashed);
      updatedCount += 1;
      for (const [k, v] of participantFolderCache.entries()) {
        if (v && v.folder && v.folder.id === f.id) participantFolderCache.delete(k);
      }
      invalidateFolderDocCache(f.id);
    } catch (e) { }
  }));
  return { ok: true, updatedCount };
}

async function rollbackDriveUpload({ fileIds, folderId, isNewFolder }) {
  const ids = Array.isArray(fileIds) ? fileIds.map((id) => String(id || '').trim()).filter(Boolean) : [];
  let trashedCount = 0;
  await Promise.all(ids.map(async (id) => {
    try {
      await trashDriveItem(id);
      trashedCount += 1;
    } catch (e) { }
  }));
  if (folderId) {
    participantFolderCache.forEach((v, k) => {
      if (v && v.folder && v.folder.id === folderId) {
        invalidateFolderDocCache(folderId);
      }
    });
    if (isNewFolder) {
      try {
        const remaining = await listAllParticipantFolderFiles(folderId);
        if (!remaining || remaining.length === 0) {
          await trashDriveItem(folderId);
          for (const [k, v] of participantFolderCache.entries()) {
            if (v && v.folder && v.folder.id === folderId) participantFolderCache.delete(k);
          }
        }
      } catch (e) { }
    }
  }
  return { ok: true, trashedCount };
}

async function listAllParticipantsDriveItems() {
  const parentId = await resolveParticipantsParentFolderId();
  const items = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q: `trashed = false and '${escapeDriveQueryValue(parentId)}' in parents`,
      fields: 'nextPageToken,files(id,name,mimeType,createdTime,appProperties)',
      pageSize: '200',
      orderBy: 'createdTime desc'
    });
    if (pageToken) params.set('pageToken', pageToken);
    const data = await driveJson(`${DRIVE_API}/files?${params.toString()}`);
    if (Array.isArray(data && data.files)) {
      items.push(...data.files);
    }
    pageToken = (data && data.nextPageToken) || '';
  } while (pageToken);
  return { parentId, items };
}

async function fetchDriveFileBytes(fileId) {
  const token = await getAccessToken();
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    const err = new Error(`Failed to read file from Google Drive (${res.status})`);
    err.status = res.status;
    throw err;
  }
  const arrayBuf = await res.arrayBuffer();
  return Buffer.from(arrayBuf);
}

function getSupabaseServerConfig() {
  return {
    url: String(process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, ''),
    key: String(process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_KEY).trim()
  };
}

async function verifyAdminWithSupabase(adminId, adminPassword) {
  if (!adminId || !adminPassword) return false;
  const cleanId = String(adminId).trim();
  const passStr = String(adminPassword);
  const cacheDigest = crypto.createHash('sha256').update(`${cleanId.toLowerCase()}\0${passStr}`).digest('hex');
  const cached = adminVerifyCache.get(cacheDigest);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.ok;
  }

  const { url, key } = getSupabaseServerConfig();
  const res = await fetch(`${url}/rest/v1/rpc/verify_admin_credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: key,
      Authorization: `Bearer ${key}`
    },
    body: JSON.stringify({
      p_admin_id: cleanId,
      p_password: passStr
    })
  });
  if (!res.ok) return false;
  const rows = await res.json().catch(() => []);
  const verified = Array.isArray(rows) && rows.length > 0;
  if (verified) {
    adminVerifyCache.set(cacheDigest, { ok: true, expiresAt: Date.now() + 60 * 1000 });
  }
  return verified;
}

async function verifyApprovedCardPhotoAccess(uid, aadhaar) {
  const cleanAadhaar = normalizeAadhaar(aadhaar);
  const cleanUid = String(uid || '').trim().toUpperCase();
  if (cleanAadhaar.length !== 12 || !cleanUid) return null;

  const { url, key } = getSupabaseServerConfig();
  const res = await fetch(`${url}/rest/v1/rpc/get_participant_status_by_aadhaar`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: key,
      Authorization: `Bearer ${key}`
    },
    body: JSON.stringify({ p_aadhaar: cleanAadhaar })
  });
  if (!res.ok) return null;
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return null;

  const match = rows.find((r) => String(r.uid || '').toUpperCase() === cleanUid);
  if (!match) return null;
  const isApproved = String(match.status || '').toLowerCase() === 'approved';
  const photoApproved = String(match.photo_status || '').toLowerCase() === 'approved';
  if (!isApproved || !photoApproved) return null;

  return {
    uid: cleanUid,
    aadhaar: cleanAadhaar,
    name: match.name || ''
  };
}

async function verifyReceiptPhotoAccess(uid, aadhaar) {
  const cleanAadhaar = normalizeAadhaar(aadhaar);
  const cleanUid = String(uid || '').trim().toUpperCase();
  if (cleanAadhaar.length !== 12 || !cleanUid) return null;

  const { url, key } = getSupabaseServerConfig();
  const res = await fetch(`${url}/rest/v1/rpc/get_participant_status_by_aadhaar`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: key,
      Authorization: `Bearer ${key}`
    },
    body: JSON.stringify({ p_aadhaar: cleanAadhaar })
  });
  if (!res.ok) return null;
  const rows = await res.json().catch(() => []);
  if (!Array.isArray(rows)) return null;

  const match = rows.find((r) => String(r.uid || '').toUpperCase() === cleanUid);
  if (!match) return null;
  const hasSubmittedProof = Boolean(match.payment_proof_path || match.payment_proof_name || String(match.payment_status || '').toLowerCase() === 'verified');
  const isApproved = String(match.status || '').toLowerCase() === 'approved';
  if (!hasSubmittedProof && !isApproved) return null;

  return {
    uid: cleanUid,
    aadhaar: cleanAadhaar,
    name: match.name || ''
  };
}

async function verifyReleasedWinnerPhotoAccess(uid) {
  const cleanUid = String(uid || '').trim().toUpperCase();
  if (!cleanUid) return null;
  const { url, key } = getSupabaseServerConfig();
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const [settingsRes, entryRes] = await Promise.all([
    fetch(`${url}/rest/v1/results_settings?select=released&limit=1`, { headers }),
    fetch(`${url}/rest/v1/result_entries?select=uid,name,position&uid=eq.${encodeURIComponent(cleanUid)}&limit=1`, { headers })
  ]);
  if (!settingsRes.ok || !entryRes.ok) return null;
  const settings = await settingsRes.json().catch(() => []);
  const entries = await entryRes.json().catch(() => []);
  if (!Array.isArray(settings) || !settings[0] || !settings[0].released) return null;
  const match = Array.isArray(entries) ? entries.find((e) => [1, 2, 3].includes(Number(e && e.position))) : null;
  if (!match) return null;
  return {
    uid: cleanUid,
    name: match.name || ''
  };
}

module.exports = {
  DOC_RULES,
  normalizeAadhaar,
  buildParticipantFolderName,
  buildRegistrationSummaryPdfBuffer,
  buildPaymentReceiptPdfBuffer,
  getAccessToken,
  resolveParticipantsParentFolderId,
  findParticipantFolder,
  findDocumentsInFolder,
  findDocumentInFolder,
  uploadParticipantDocument,
  uploadParticipantDocumentsBatch,
  rollbackDriveUpload,
  trashDriveItem,
  setParticipantFoldersTrashedByUid,
  listAllParticipantFolderFiles,
  listAllParticipantsDriveItems,
  fetchDriveFileBytes,
  verifyAdminWithSupabase,
  verifyApprovedCardPhotoAccess,
  verifyReceiptPhotoAccess,
  verifyReleasedWinnerPhotoAccess
};
