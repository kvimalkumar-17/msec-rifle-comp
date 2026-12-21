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
  for (let i = 1; i <= 14; i++) {
    set.add(`PSAR${i}`);
    set.add(`AP${i}`);
    set.add(`OSAR${i}`);
    // Legacy prefixes kept for validation compatibility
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
  if (grp === 'A' || /^OSAR\d+/.test(code) || /^NOR\d+/.test(code) || text.includes('open sight')) return 'open';
  if (grp === 'B' || /^PSAR\d+/.test(code) || /^NPR\d+/.test(code) || /^NR\d+/.test(code) || text.includes('peep sight') || text.includes('10m air rifle')) return 'peep';
  if (grp === 'C' || /^AP\d+/.test(code) || /^NP\d+/.test(code) || text.includes('pistol')) return 'pistol';
  return null;
}

function validateEventsPayload(selectedEvents) {
  if (!Array.isArray(selectedEvents) || selectedEvents.length === 0) {
    return { ok: false, error: 'At least one eligible event must be selected.' };
  }
  let hasOpen = false;
  let hasPeep = false;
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
    uniqueCodes.add(compact);
    const kind = classifyEventCode(ev);
    if (kind === 'open') hasOpen = true;
    else if (kind === 'peep') hasPeep = true;
  }

  if (hasOpen && hasPeep) {
    return {
      ok: false,
      error: 'Shooters entering Peep Sight matches cannot enter Open Sight matches and vice versa.'
    };
  }
  return { ok: true, count: uniqueCodes.size, codes: Array.from(uniqueCodes) };
}

function calculateServerAmount(selectedEvents, nowMs) {
  const pricing = getIstEntryPricing(nowMs);
  if (pricing.isClosed) {
    return { ok: false, error: 'Online and late registration closed on 23 January 2027 at 9:30 PM IST.', pricing };
  }
  const evCheck = validateEventsPayload(selectedEvents);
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
  validateEventsPayload,
  calculateServerAmount
};

