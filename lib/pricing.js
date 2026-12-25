const NORMAL_DEADLINE_ISO = '2027-01-20T17:00:00+05:30';
const LATE_DEADLINE_ISO = '2027-01-23T21:30:00+05:30';
const NORMAL_FEE_INR = 500;
const LATE_FEE_INR = 1500;

const ELIGIBLE_DISTRICTS = [
  'Virudhunagar',
  'Tirunelveli',
  'Thoothukudi',
  'Tenkasi',
  'Kanniyakumari'
];

const OFFICIAL_EVENT_CODES = (() => {
  const set = new Set();
  for (let i = 1; i <= 42; i++) {
    set.add(`NR${String(i).padStart(2, '0')}`);
    if (i < 10) set.add(`NR${i}`);
  }
  for (let i = 1; i <= 28; i++) {
    set.add(`S${String(i).padStart(2, '0')}`);
    if (i < 10) set.add(`S${i}`);
  }
  for (let i = 1; i <= 14; i++) {
    // Legacy match codes kept for existing registration compatibility
    set.add(`PSAR${i}`);
    set.add(`AP${i}`);
    set.add(`OSAR${i}`);
    set.add(`NR ${i}`);
    set.add(`NPR ${i}`);
    set.add(`NOR ${i}`);
    set.add(`NP ${i}`);
  }
  return set;
})();

function getIstEntryPricing(nowMs) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  const normalCutoff = new Date(NORMAL_DEADLINE_ISO).getTime();
  const lateCutoff = new Date(LATE_DEADLINE_ISO).getTime();

  if (now > lateCutoff) {
    return {
      phase: 'closed',
      isClosed: true,
      isLate: true,
      perEventFee: 0,
      label: 'Entries Closed (23 Jan 2027, 9:30 PM IST)',
      normalDeadlineIso: NORMAL_DEADLINE_ISO,
      lateDeadlineIso: LATE_DEADLINE_ISO
    };
  }
  if (now > normalCutoff) {
    return {
      phase: 'late',
      isClosed: false,
      isLate: true,
      perEventFee: LATE_FEE_INR,
      label: 'Late Entry Fee (₹1,500 per event)',
      normalDeadlineIso: NORMAL_DEADLINE_ISO,
      lateDeadlineIso: LATE_DEADLINE_ISO
    };
  }
  return {
    phase: 'normal',
    isClosed: false,
    isLate: false,
    perEventFee: NORMAL_FEE_INR,
    label: 'Normal Entry Fee (₹500 per event)',
    normalDeadlineIso: NORMAL_DEADLINE_ISO,
    lateDeadlineIso: LATE_DEADLINE_ISO
  };
}

function classifyEventCode(ev) {
  if (!ev) return null;
  const code = String(ev.code || '').trim().toUpperCase().replace(/\s+/g, '');
  const text = `${ev.weaponLabel || ''} ${ev.title || ''} ${ev.shortTitle || ''}`.toLowerCase();
  const grp = String(ev.group || '').trim().toUpperCase();
  const nrMatch = code.match(/^NR0*(\d+)$/);
  if (nrMatch) {
    const n = parseInt(nrMatch[1], 10);
    if (n >= 29 && n <= 42) return 'open';
    if (n >= 15 && n <= 28) return 'pistol';
    if (n >= 1 && n <= 14) return 'peep';
  }
  const sMatch = code.match(/^S0*(\d+)$/);
  if (sMatch) {
    const n = parseInt(sMatch[1], 10);
    if (n >= 15 && n <= 28) return 'pistol';
    if (n >= 1 && n <= 14) return 'peep';
  }
  if (grp === 'A' || /^OSAR\d+/.test(code) || /^NOR\d+/.test(code) || text.includes('open sight')) return 'open';
  if (grp === 'B' || grp === 'SB' || /^PSAR\d+/.test(code) || /^NPR\d+/.test(code) || text.includes('peep sight') || text.includes('air rifle')) return 'peep';
  if (grp === 'C' || grp === 'SC' || /^AP\d+/.test(code) || /^NP\d+/.test(code) || text.includes('pistol')) return 'pistol';
  return null;
}

function classifyEventCategoryType(ev) {
  if (!ev) return 'NR';
  const code = String(ev.code || '').trim().toUpperCase().replace(/\s+/g, '');
  const text = `${ev.weaponLabel || ''} ${ev.title || ''} ${ev.shortTitle || ''}`.toLowerCase();
  const cType = String(ev.categoryType || '').trim().toUpperCase();
  if (cType === 'ISSF' || /^S0*(?:[1-9]|1\d|2[0-8])$/.test(code) || text.includes('(issf)')) {
    return 'ISSF';
  }
  return 'NR';
}

function validateEventsPayload(selectedEvents, opts) {
  if (!Array.isArray(selectedEvents) || selectedEvents.length === 0) {
    return { ok: false, error: 'At least one eligible event must be selected.' };
  }
  const hasExplicitIssfFlag = opts && typeof opts.isIssfQualified === 'boolean';
  const isIssf = Boolean(opts && opts.isIssfQualified);
  let hasOpen = false;
  let hasPeep = false;
  let hasNrPeep = false;
  let hasIssfPeep = false;
  let hasNrPistol = false;
  let hasIssfPistol = false;
  const uniqueCodes = new Set();

  for (const ev of selectedEvents) {
    const rawCode = String((ev && ev.code) || '').trim().toUpperCase();
    const compact = rawCode.replace(/\s+/g, '');
    const spaced = rawCode.replace(/^([A-Z]+)\s*(\d+)$/, '$1 $2');
    if (!OFFICIAL_EVENT_CODES.has(compact) && !OFFICIAL_EVENT_CODES.has(spaced)) {
      return { ok: false, error: `Unsupported event match number: ${rawCode || 'Unknown'}.` };
    }
    if (uniqueCodes.has(compact)) {
      return { ok: false, error: `Duplicate match number in selection: ${rawCode}.` };
    }
    const cType = classifyEventCategoryType(ev);
    if (isIssf && cType === 'NR') {
      return { ok: false, error: 'Athletes taking part in ISSF category cannot participate in NR category in that event and vice versa.' };
    }
    if (hasExplicitIssfFlag && !isIssf && cType === 'ISSF') {
      return { ok: false, error: 'Athletes taking part in ISSF category cannot participate in NR category in that event and vice versa.' };
    }
    uniqueCodes.add(compact);
    const kind = classifyEventCode(ev);
    if (kind === 'open') {
      hasOpen = true;
    } else if (kind === 'peep') {
      hasPeep = true;
      if (cType === 'ISSF') hasIssfPeep = true;
      else hasNrPeep = true;
    } else if (kind === 'pistol') {
      if (cType === 'ISSF') hasIssfPistol = true;
      else hasNrPistol = true;
    }
  }

  if ((hasNrPeep && hasIssfPeep) || (hasNrPistol && hasIssfPistol)) {
    return {
      ok: false,
      error: 'Athletes taking part in ISSF category cannot participate in NR category in that event and vice versa.'
    };
  }

  if (hasOpen && hasPeep) {
    return {
      ok: false,
      error: 'Shooters entering Peep Sight matches cannot enter Open Sight matches and vice versa.'
    };
  }
  return { ok: true, count: uniqueCodes.size, codes: Array.from(uniqueCodes) };
}

function calculateServerAmount(selectedEvents, nowMs, opts) {
  const pricing = getIstEntryPricing(nowMs);
  if (pricing.isClosed) {
    return { ok: false, error: 'Online and late registration closed on 23 January 2027 at 9:30 PM IST.', pricing };
  }
  const evCheck = validateEventsPayload(selectedEvents, opts);
  if (!evCheck.ok) {
    return { ok: false, error: evCheck.error, pricing };
  }
  const amount = evCheck.count * pricing.perEventFee;
  return {
    ok: true,
    pricing,
    eventCount: evCheck.count,
    perEventFee: pricing.perEventFee,
    amount,
    amountFormatted: amount.toFixed(2)
  };
}

module.exports = {
  NORMAL_DEADLINE_ISO,
  LATE_DEADLINE_ISO,
  NORMAL_FEE_INR,
  LATE_FEE_INR,
  ELIGIBLE_DISTRICTS,
  OFFICIAL_EVENT_CODES,
  getIstEntryPricing,
  classifyEventCode,
  classifyEventCategoryType,
  validateEventsPayload,
  calculateServerAmount
};

