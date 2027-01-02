/**
 * MSEC Air Rifle Club Portal — Shared Navigation, Auth Sessions, DB CRUD & Notifications
 */
(function () {
  const STORAGE_KEY = 'msec_rifle_portal_v5';
  const SESSION_KEY = 'msec_rifle_session_v5';
  const MEET_CUTOFF_DATE = '2027-01-20';

  const perfNow = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
  const perfHistory = [];
  const perf = {
    start(operation) {
      const t0 = perfNow();
      return { operation, t0, last: t0, phases: {} };
    },
    mark(trace, phase, meta) {
      if (!trace) return 0;
      const now = perfNow();
      const delta = Number((now - trace.last).toFixed(1));
      trace.last = now;
      trace.phases[phase] = meta && typeof meta === 'object' ? Object.assign({ ms: delta }, meta) : delta;
      return delta;
    },
    end(trace, extra) {
      if (!trace) return null;
      const totalMs = Number((perfNow() - trace.t0).toFixed(1));
      const record = Object.assign({
        operation: trace.operation,
        totalMs,
        phases: trace.phases,
        ts: new Date().toISOString()
      }, extra || {});
      perfHistory.push(record);
      if (perfHistory.length > 40) perfHistory.shift();
      if (typeof console !== 'undefined' && console.debug) {
        console.debug('[MSEC Perf]', record);
      }
      return record;
    },
    getLogs() {
      return perfHistory.slice();
    }
  };

  const COMPETITION_CONFIG = {
    title: 'Mepco Sports Carnival: Southern Region Inter-District 10 M Rifle & Pistol Shooting Championship Competition – 2027',
    shortTitle: 'Mepco Sports Carnival – 2027 Championship',
    organisedBy: 'The Mepco Schlenk Engineering College Air Rifle Club',
    inAssociationWith: 'Mepco Sports Academy',
    auspices: 'Tamil Nadu Shooting Association',
    matchDatesLabel: '23 & 24 January 2027 (Saturday & Sunday)',
    matchDatesShort: '23–24 Jan 2027',
    matchStartIso: '2027-01-23T09:00:00+05:30',
    normalDeadlineIso: '2027-01-20T17:00:00+05:30',
    lateDeadlineIso: '2027-01-23T21:30:00+05:30',
    regDeadlineIso: '2027-01-20T17:00:00+05:30',
    normalDeadlineLabel: 'Wed, 20 Jan 2027 • 05:00 PM IST',
    lateDeadlineLabel: 'Sat, 23 Jan 2027 • 09:30 PM IST',
    regDeadlineLabel: 'Wed, 20 Jan 2027 • 05:00 PM IST',
    normalFee: 500,
    lateFee: 1500,
    venueName: 'MSEC Air Rifle Shooting Range',
    venueAddress: 'Mepco Schlenk Engineering College, Sivakasi – 626005',
    lat: 9.524667,
    lng: 77.855389,
    dmsLabel: '9°31\'28.8"N 77°51\'19.4"E',
    contacts: [
      { role: 'President, MSEC Air Rifle Club', name: 'Dr. S. Arivazhagan', org: 'MSEC Air Rifle Club', mobile: '' },
      { role: 'Organising Secretary', name: 'Lt. Dr. S. Rajkumaran', org: 'Mepco Schlenk Engineering College, Sivakasi', mobile: '8870252038', email: 'msecairrifle@mepcoeng.ac.in' },
      { role: 'Joint Organising Secretary', name: 'Dr. N. Lingaraj', org: 'Mepco Schlenk Engineering College, Sivakasi', mobile: '9994149674', email: 'msecairrifle@mepcoeng.ac.in' }
    ],
    getGoogleMapsUrl() {
      return 'https://maps.app.goo.gl/bXa4pUEQGt6HipxV6';
    },
    getStreetViewUrl() {
      return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${this.lat},${this.lng}`;
    },
    getStreetViewEmbedUrl() {
      return `https://maps.google.com/maps?q=&layer=c&cbll=${this.lat},${this.lng}&cbp=11,0,0,0,0&source=embed&output=svembed`;
    },
    getEmbedMapUrl() {
      return `https://maps.google.com/maps?q=${this.lat},${this.lng}&t=k&z=19&output=embed`;
    }
  };

  let cachedRemoteRegMode = null;

  function getRegistrationMode() {
    if (cachedRemoteRegMode && ['auto', 'open', 'locked'].includes(cachedRemoteRegMode)) {
      return cachedRemoteRegMode;
    }
    const mode = String((getState() && getState().registrationOverride) || 'auto').toLowerCase();
    return ['auto', 'open', 'locked'].includes(mode) ? mode : 'auto';
  }

  function setRegistrationMode(mode) {
    const clean = ['auto', 'open', 'locked'].includes(String(mode || '').toLowerCase())
      ? String(mode).toLowerCase()
      : 'auto';
    cachedRemoteRegMode = clean;
    updateState((s) => {
      s.registrationOverride = clean;
    });
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('msec-reg-mode-changed', { detail: { mode: clean, locked: isRegistrationLocked() } }));
    }
    return { mode: clean, locked: isRegistrationLocked() };
  }

  async function fetchRegistrationModeAsync(timeoutMs) {
    if (!SUPABASE_CONFIG.isConfigured() || typeof fetch !== 'function' || (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:')) {
      return { ok: false, mode: getRegistrationMode(), locked: isRegistrationLocked() };
    }
    try {
      const ms = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 3500;
      const res = await fetchWithTimeout(`${SUPABASE_CONFIG.url}/rest/v1/results_settings?select=registration_mode&limit=1`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          apikey: SUPABASE_CONFIG.publishableKey,
          Authorization: `Bearer ${SUPABASE_CONFIG.publishableKey}`
        }
      }, ms);
      if (!res.ok) {
        return { ok: false, mode: getRegistrationMode(), locked: isRegistrationLocked() };
      }
      const rows = await res.json().catch(() => []);
      const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (row && typeof row.registration_mode === 'string') {
        const clean = ['auto', 'open', 'locked'].includes(row.registration_mode.toLowerCase())
          ? row.registration_mode.toLowerCase()
          : 'auto';
        const prev = getRegistrationMode();
        cachedRemoteRegMode = clean;
        updateState((s) => { s.registrationOverride = clean; });
        if (clean !== prev && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
          window.dispatchEvent(new CustomEvent('msec-reg-mode-changed', { detail: { mode: clean, locked: isRegistrationLocked() } }));
        }
        return { ok: true, mode: clean, locked: isRegistrationLocked() };
      }
    } catch (e) { }
    return { ok: false, mode: getRegistrationMode(), locked: isRegistrationLocked() };
  }

  async function setAdminRegistrationModeAsync(mode) {
    const clean = ['auto', 'open', 'locked'].includes(String(mode || '').toLowerCase())
      ? String(mode).toLowerCase()
      : 'auto';
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) {
      return { ok: false, mode: getRegistrationMode(), locked: isRegistrationLocked(), error: 'Admin session expired. Please sign in again.' };
    }
    const res = await supabaseRpc('admin_set_registration_mode', {
      p_admin_id: admin.adminId || admin.username,
      p_password: admin._authPass,
      p_mode: clean
    });
    if (!res.ok) {
      const errMsg = String(res.error || '');
      const needsSql = res.status === 404 || /Could not find the function|registration_mode/i.test(errMsg);
      return {
        ok: false,
        needsSql,
        mode: getRegistrationMode(),
        locked: isRegistrationLocked(),
        error: needsSql
          ? 'Run updated supabase/schema.sql in Supabase SQL Editor to enable global portal-wide Lock/Open sync.'
          : (errMsg || 'Could not update registration gate mode in Supabase.')
      };
    }
    const saved = setRegistrationMode(clean);
    return { ok: true, mode: saved.mode, locked: saved.locked };
  }

  function getPricingTier(nowMs) {
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const mode = getRegistrationMode();
    const normalCutoff = new Date(COMPETITION_CONFIG.normalDeadlineIso).getTime();
    const autoLockCutoff = new Date(COMPETITION_CONFIG.regDeadlineIso).getTime();

    if (mode === 'locked' || (mode === 'auto' && now > autoLockCutoff)) {
      return {
        phase: 'closed',
        tier: 'closed',
        isClosed: true,
        isLate: now > normalCutoff,
        perEventFee: 0,
        label: `Entries Closed (${COMPETITION_CONFIG.regDeadlineLabel})`
      };
    }
    if (now > normalCutoff) {
      return {
        phase: 'late',
        tier: 'late',
        isClosed: false,
        isLate: true,
        perEventFee: COMPETITION_CONFIG.lateFee,
        label: 'Late Entry Fee (₹1,500 per event)'
      };
    }
    return {
      phase: 'normal',
      tier: 'normal',
      isClosed: false,
      isLate: false,
      perEventFee: COMPETITION_CONFIG.normalFee,
      label: 'Normal Entry Fee (₹500 per event)'
    };
  }

  function isRegistrationLocked(nowMs) {
    const mode = getRegistrationMode();
    if (mode === 'locked') return true;
    if (mode === 'open') return false;
    const regDeadlineMs = new Date(COMPETITION_CONFIG.regDeadlineIso).getTime();
    return (typeof nowMs === 'number' ? nowMs : Date.now()) > regDeadlineMs;
  }

  // Official Club Bank Account Details for Direct Bank Transfer
  const BANK_CONFIG = {
    accountName: 'MSEC Air Rifle Club',
    bankName: 'Tamilnad Mercantile Bank',
    accountNumber: '003100050332332',
    ifscCode: 'TMBL0000003',
    isConfigured() {
      return Boolean(
        this.accountNumber &&
        this.ifscCode &&
        !this.accountNumber.startsWith('SET_') &&
        !this.ifscCode.startsWith('SET_')
      );
    }
  };

  const EMAIL_CONFIG = {
    appsScriptWebhookUrl: 'SET_APPS_SCRIPT_URL', // Optional Google Apps Script Web App URL for email receipts
    isConfigured() {
      return Boolean(this.appsScriptWebhookUrl && this.appsScriptWebhookUrl.startsWith('https://'));
    }
  };

  const SUPABASE_CONFIG = {
    url: 'https://btcvzvvkrgyyrdsmolst.supabase.co',
    publishableKey: 'sb_publishable_66N_BfSHKvCYKdfYsls79A_odfx8p7G',
    paymentProofBucket: 'payment-proofs',
    isConfigured() {
      return Boolean(this.url && this.publishableKey && this.url.startsWith('https://'));
    }
  };

  const ADMIN_SESSION_KEY = 'msec_rifle_admin_session_v1';
  const SIGHT_RESTRICTION_MESSAGE = 'Shooters entering Peep Sight matches cannot enter Open Sight matches and vice versa.';

  const DISTRICT_CODES = {
    'Virudhunagar': 'VNR',
    'Tirunelveli': 'TVL',
    'Thoothukudi': 'TTK',
    'Tenkasi': 'TKS',
    'Kanniyakumari': 'KKI'
  };

  const LEGACY_DISTRICT_CODES = {
    'Kanyakumari': 'KKI',
    'Madurai': 'MDU'
  };

  const ELIGIBLE_DISTRICTS = Object.keys(DISTRICT_CODES);

  const CLUB_CATALOG = [
    { name: 'MSEC Air Rifle Club (Mepco Schlenk Engineering College, Sivakasi)', district: 'Virudhunagar', assoc: 'Virudhunagar District Rifle Association' },
    { name: 'Bell Shooting Academy', district: 'Tirunelveli', assoc: 'Tirunelveli District Rifle Association' },
    { name: 'Kanniyakumari District Rifle Club', district: 'Kanniyakumari', assoc: 'Kanniyakumari District Rifle Association' },
    { name: 'Rajapalayam Rifle Club', district: 'Virudhunagar', assoc: 'Virudhunagar District Rifle Association' },
    { name: 'Tuticorin Rifle Club', district: 'Thoothukudi', assoc: 'Thoothukudi District Rifle Association' },
    { name: 'Tenkasi District Rifle Club', district: 'Tenkasi', assoc: 'Tenkasi District Rifle Association' },
    { name: 'Victory Nellai Rifle Club', district: 'Tirunelveli', assoc: 'Tirunelveli District Rifle Association' },
    { name: 'Virudhunagar District Rifle Club', district: 'Virudhunagar', assoc: 'Virudhunagar District Rifle Association' }
  ];

  const ISSF_RESTRICTION_MESSAGE = 'Athletes taking part in ISSF category cannot participate in NR category in that event and vice versa.';

  // Official 70 Events Structure (New Brochure: NR01-NR42 [42 NR Events] + S01-S28 [28 ISSF Events])
  const BROCHURE_CODE_ORDER = {
    'senior': 1,
    'junior': 2,
    'youth': 3,
    'sub-youth': 4,
    'master': 5,
    'senior-master': 6,
    'super-master': 7
  };

  const WEAPON_GROUPS = [
    { id: 'NR_PEEP', codePrefix: 'NR', codeOffset: 0, group: 'B', categoryType: 'NR', weaponType: 'peep', label: '.177 Peep Sight Air Rifle 10M (NR)', shortPrefix: '10M Peep Sight Air Rifle (NR)', fullPrefix: '.177 Peep Sight Air Rifle 10M (NR)' },
    { id: 'NR_PISTOL', codePrefix: 'NR', codeOffset: 14, group: 'C', categoryType: 'NR', weaponType: 'pistol', label: '.177 Air Pistol 10M (NR)', shortPrefix: '10M Air Pistol (NR)', fullPrefix: '.177 Air Pistol 10M (NR)' },
    { id: 'NR_OPEN', codePrefix: 'NR', codeOffset: 28, group: 'A', categoryType: 'NR', weaponType: 'open', label: '.177 Open Sight Air Rifle 10M (NR)', shortPrefix: '10M Open Sight Air Rifle (NR)', fullPrefix: '.177 Open Sight Air Rifle 10M (NR)' },
    { id: 'ISSF_PEEP', codePrefix: 'S', codeOffset: 0, group: 'SB', categoryType: 'ISSF', weaponType: 'peep', label: '.177 Peep Sight Air Rifle 10M (ISSF)', shortPrefix: '10M Peep Sight Air Rifle (ISSF)', fullPrefix: '.177 Peep Sight Air Rifle 10M (ISSF)' },
    { id: 'ISSF_PISTOL', codePrefix: 'S', codeOffset: 14, group: 'SC', categoryType: 'ISSF', weaponType: 'pistol', label: '.177 Air Pistol 10M (ISSF)', shortPrefix: '10M Air Pistol (ISSF)', fullPrefix: '.177 Air Pistol 10M (ISSF)' }
  ];

  function getBrochureEventCode(wg, catSlug, gender) {
    const basePos = BROCHURE_CODE_ORDER[catSlug] || 1;
    const genderOffset = String(gender || '').trim().toLowerCase() === 'female' ? 7 : 0;
    const num = (wg.codeOffset || 0) + genderOffset + basePos;
    return `${wg.codePrefix}${String(num).padStart(2, '0')}`;
  }

  function getEligibleWeaponEvents(dobIso, gender, nowMs, opts) {
    const calc = computeAgeAndCategories(dobIso, gender);
    if (!calc || calc.error || calc.under12 || !gender) return [];
    const options = opts || {};
    const isIssfOnly = Boolean(options.isIssfQualified);
    const tier = getPricingTier(nowMs);
    const eligibleCats = calc.eligibleCategories || [];
    const events = [];

    eligibleCats.forEach((cat) => {
      WEAPON_GROUPS.forEach((wg) => {
        if (isIssfOnly && wg.categoryType !== 'ISSF') return;
        if (!isIssfOnly && wg.categoryType !== 'NR') return;
        const code = getBrochureEventCode(wg, cat.slug, gender);
        events.push({
          code,
          group: wg.group,
          categoryType: wg.categoryType,
          weaponType: wg.weaponType,
          weaponLabel: wg.label,
          slug: cat.slug,
          categoryName: cat.name,
          categoryLabel: cat.name,
          circularCategory: cat.circularName || cat.name,
          isMatched: Boolean(cat.isMatched),
          title: `${wg.label} — ${cat.circularName || cat.name}`,
          shortTitle: `${wg.shortPrefix} ${cat.circularName || cat.name}`,
          subtitle: `${cat.ageLabel} (${cat.bornLabel})`,
          dates: '23 & 24 Jan 2027',
          fee: tier.perEventFee,
          spotFee: COMPETITION_CONFIG.lateFee
        });
      });
    });
    return events;
  }

  // Official NRAI Match Book Rule 11 Eligibility Rules:
  // - Sub Youth: Youth, Juniors, Seniors
  // - Youth: Juniors, Seniors
  // - Juniors: Seniors
  // - Masters: Seniors
  // - Senior Masters: Masters, Seniors
  // - Super Masters: Senior Masters, Masters, Seniors
  const ELIGIBLE_BRACKET_MAP = {
    'sub-youth': ['sub-youth', 'youth', 'junior', 'senior'],
    'youth': ['youth', 'junior', 'senior'],
    'junior': ['junior', 'senior'],
    'senior': ['senior'],
    'master': ['master', 'senior'],
    'senior-master': ['senior-master', 'master', 'senior'],
    'super-master': ['super-master', 'senior-master', 'master', 'senior']
  };

  // 7 Statutory NRAI Rule 11 Age Brackets (Age reference date: 20 January 2027)
  const AGE_BRACKETS = [
    { slug: 'sub-youth', label: 'Sub Youth', circularLabel: 'Sub Youth', ageLabel: 'Below the age of 16 years', bornLabel: 'Born after 20 Jan 2011', minAge: 10, maxAge: 15 },
    { slug: 'youth', label: 'Youth', circularLabel: 'Youth', ageLabel: 'Below the age of 19 years', bornLabel: 'Born 21 Jan 2008 – 20 Jan 2011', minAge: 16, maxAge: 18 },
    { slug: 'junior', label: 'Junior', circularLabel: 'Juniors', ageLabel: 'Below the age of 21 years', bornLabel: 'Born 21 Jan 2006 – 20 Jan 2008', minAge: 19, maxAge: 20 },
    { slug: 'senior', label: 'Senior', circularLabel: 'Seniors', ageLabel: 'Above the age of 21 years', bornLabel: 'Born 21 Jan 1982 – 20 Jan 2006', minAge: 21, maxAge: 44 },
    { slug: 'master', label: 'Masters', circularLabel: 'Masters', ageLabel: 'Between the age of 45 years to 59 years', bornLabel: 'Born 21 Jan 1967 – 20 Jan 1982', minAge: 45, maxAge: 59 },
    { slug: 'senior-master', label: 'Senior Masters', circularLabel: 'Senior Masters', ageLabel: 'Between the age of 60 years to 69 years', bornLabel: 'Born 21 Jan 1957 – 20 Jan 1967', minAge: 60, maxAge: 69 },
    { slug: 'super-master', label: 'Super Masters', circularLabel: 'Super Masters', ageLabel: 'Age of 70 years and above', bornLabel: 'Born on or before 20 Jan 1957', minAge: 70, maxAge: 120 }
  ];

  function getCategoriesByGender(gender) {
    const gNorm = (gender || '').trim().toLowerCase();
    const targets = gNorm === 'male' ? ['Male'] : (gNorm === 'female' ? ['Female'] : ['Male', 'Female']);
    const list = [];
    targets.forEach((g) => {
      const suffix = g === 'Male' ? 'Men' : 'Women';
      const divCode = g === 'Male' ? 'men' : 'women';
      AGE_BRACKETS.forEach((b) => {
        const isSeniorBracket = b.slug === 'senior';
        list.push({
          slug: b.slug,
          name: isSeniorBracket ? suffix : `${b.label} ${suffix}`,
          circularName: isSeniorBracket ? suffix : `${b.circularLabel} - ${suffix}`,
          baseLabel: isSeniorBracket ? 'Men / Women' : b.label,
          gender: g,
          divCode,
          ageLabel: b.ageLabel,
          bornLabel: b.bornLabel,
          minAge: b.minAge,
          maxAge: b.maxAge
        });
      });
    });
    return list;
  }

  function parseCalendarDateParts(dobStr) {
    const raw = String(dobStr || '').trim();
    if (!raw) return null;
    let y, m, d;
    let match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (match) {
      y = parseInt(match[1], 10);
      m = parseInt(match[2], 10);
      d = parseInt(match[3], 10);
    } else {
      match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (!match) return null;
      d = parseInt(match[1], 10);
      m = parseInt(match[2], 10);
      y = parseInt(match[3], 10);
    }
    if (!y || y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const utcCheck = new Date(Date.UTC(y, m - 1, d));
    if (
      isNaN(utcCheck.getTime()) ||
      utcCheck.getUTCFullYear() !== y ||
      utcCheck.getUTCMonth() + 1 !== m ||
      utcCheck.getUTCDate() !== d
    ) {
      return null;
    }
    return {
      year: y,
      month: m,
      day: d,
      iso: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      display: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${String(y).padStart(4, '0')}`
    };
  }

  function getTodayIstIso() {
    const istNow = new Date(Date.now() + 330 * 60000);
    return `${String(istNow.getUTCFullYear()).padStart(4, '0')}-${String(istNow.getUTCMonth() + 1).padStart(2, '0')}-${String(istNow.getUTCDate()).padStart(2, '0')}`;
  }

  function getMaxAllowedDobIso() {
    const todayIso = getTodayIstIso();
    return todayIso < MEET_CUTOFF_DATE ? todayIso : MEET_CUTOFF_DATE;
  }

  function parseAndValidateDob(rawDob, opts) {
    const options = opts || {};
    const raw = String(rawDob || '').trim();
    if (!raw) {
      return { ok: false, error: 'Date of Birth is required (DD/MM/YYYY).' };
    }
    const parts = parseCalendarDateParts(raw);
    if (!parts) {
      return { ok: false, error: 'Invalid calendar Date of Birth. Please use DD/MM/YYYY (e.g., 15/08/2008).' };
    }
    if (parts.iso > MEET_CUTOFF_DATE) {
      return { ok: false, error: 'Date of birth cannot be after 20 January 2027.' };
    }
    const todayIso = getTodayIstIso();
    if (!options.allowUpToMeetDate && parts.iso > todayIso) {
      return { ok: false, error: 'Date of birth cannot be a future date.' };
    }
    const calc = computeAgeAndCategories(parts.iso, options.gender || '');
    if (calc && calc.error) {
      return { ok: false, error: calc.error };
    }
    return {
      ok: true,
      dobIso: parts.iso,
      dobDisplay: parts.display,
      calc
    };
  }

  function computeAgeAndCategories(dobIso, gender) {
    if (!dobIso) return null;
    const parts = parseCalendarDateParts(dobIso);
    if (!parts) {
      return { error: 'Invalid calendar Date of Birth. Please use DD/MM/YYYY.' };
    }
    const dobY = parts.year;
    const dobM = parts.month;
    const dobD = parts.day;

    const cutParts = MEET_CUTOFF_DATE.split('-').map((n) => parseInt(n, 10));
    const cutY = cutParts[0], cutM = cutParts[1], cutD = cutParts[2];
    if (dobY > cutY || (dobY === cutY && (dobM > cutM || (dobM === cutM && dobD > cutD)))) {
      return { error: 'Date of birth cannot be after 20 January 2027.' };
    }

    let years = cutY - dobY;
    let months = cutM - dobM;
    if (cutD < dobD) months--;
    if (months < 0) {
      years--;
      months += 12;
    }

    let matchedSlug = 'super-master';
    if (years < 10) matchedSlug = 'under-10';
    else if (years < 16) matchedSlug = 'sub-youth';
    else if (years < 19) matchedSlug = 'youth';
    else if (years < 21) matchedSlug = 'junior';
    else if (years >= 21 && years <= 44) matchedSlug = 'senior';
    else if (years >= 45 && years <= 59) matchedSlug = 'master';
    else if (years >= 60 && years <= 69) matchedSlug = 'senior-master';

    const matchedBracket = AGE_BRACKETS.find((b) => b.slug === matchedSlug) || null;
    const suffix = (gender || '').toLowerCase() === 'female' ? 'Women' : ((gender || '').toLowerCase() === 'male' ? 'Men' : 'Men & Women');
    const isSeniorMatched = Boolean(matchedBracket && matchedBracket.slug === 'senior');
    const matchedName = matchedBracket
      ? (isSeniorMatched ? suffix : `${matchedBracket.label} ${suffix}`)
      : `Under-10 (Scrutiny Required)`;
    const eligibleSlugs = ELIGIBLE_BRACKET_MAP[matchedSlug] || [];

    const availableCategories = getCategoriesByGender(gender).map((cat) => {
      const isMatched = cat.slug === matchedSlug;
      const isEligible = eligibleSlugs.includes(cat.slug);
      return Object.assign({}, cat, { isMatched, isEligible });
    });

    return {
      years,
      months,
      under12: years < 10,
      under10: years < 10,
      matchedSlug,
      matchedBracket,
      matchedName,
      eligibleSlugs,
      eligibleCategories: availableCategories.filter((c) => c.isEligible),
      fullDescription: matchedBracket
        ? `${matchedName} (${matchedBracket.ageLabel}) [${matchedBracket.bornLabel}]`
        : 'Under-10 (Special Scrutiny Approval Required)',
      availableCategories
    };
  }

  const ROUTES = {
    'home': 'index.html',
    'about-club': 'about-club.html',
    'competition-and-events': 'competition-events.html',
    'login': 'login.html',
    'admin-login': 'admin-login.html',
    'user-dashboard': 'user-dashboard.html',
    'registration-wizard': 'registration-wizard.html',
    'payment-checkout': 'payment-checkout.html',
    'participant-status': 'participant-status.html',
    'official-admit-card': 'participant-status.html',
    'admin-dashboard': 'admin-dashboard.html'
  };

  const EMPTY_ATHLETE = {
    name: '',
    email: '',
    gender: '',
    dob: '',
    ageYears: '',
    ageMonths: '',
    category: '',
    categorySlug: '',
    categoryBadge: '',
    phone: '',
    whatsapp: '',
    samePhone: false,
    motherName: '',
    fatherName: '',
    maritalStatus: '',
    spouseName: '',
    placeOfBirth: '',
    nraiId: '',
    aadhaarNumber: '',
    isIssfQualified: null,
    lunchRequired: null,
    lunchCount: 0,
    nationality: 'INDIAN',
    state: 'Tamil Nadu',
    district: '',
    competitionDistrict: '',
    city: '',
    address: '',
    pincode: '',
    clubName: '',
    assocName: '',
    coachName: '',
    docs: {
      photo: { name: 'Not uploaded yet', size: '', status: 'Pending Upload' },
      birthCert: { name: 'Not uploaded yet', size: '', status: 'Pending Upload' },
      aadhar: { name: 'Not uploaded yet', size: '', status: 'Pending Upload' }
    }
  };

  // Clean database with zero dummy participants
  const DEFAULT_STATE = {
    uid: '',
    preferredGroup: '',
    registrationOverride: 'auto',
    users: [],
    admins: [],
    athlete: Object.assign({}, EMPTY_ATHLETE),
    selectedEvents: [],
    fees: {
      ammoAndTarget: 0,
      affiliation: 0
    },
    payment: {
      receiptNo: '',
      orderRef: '',
      utr: '',
      mode: 'Bank Transfer (UPI / IMPS / NEFT)',
      timestamp: '',
      submitted: false,
      status: 'pending',
      paymentStatus: 'pending_verification',
      proofPath: '',
      proofName: '',
      proofSize: '',
      proofMimeType: '',
      proofUploadedAt: '',
      verifiedAt: '',
      verifiedBy: '',
      rejectionReason: ''
    },
    allotment: {
      bay: 'Pending Clearance',
      relayWindow: '23 Jan 2027 • Tentative',
      confirmedBay: 'Range A • Lane 07',
      confirmedRelay: '23 Jan 2027 • 09:00 AM'
    },
    notifications: [],
    applications: [],
    _deletedUids: [],
    resultsPublication: {
      released: false,
      releasedAt: '',
      entries: []
    }
  };

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return deepClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      const athleteObj = Object.assign(deepClone(EMPTY_ATHLETE), parsed.athlete || {});
      if (athleteObj.samePhone === true && !athleteObj.phone && !athleteObj.whatsapp) {
        athleteObj.samePhone = false;
      }
      return Object.assign(deepClone(DEFAULT_STATE), parsed, {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        admins: deepClone(DEFAULT_STATE.admins),
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        applications: Array.isArray(parsed.applications) ? parsed.applications : [],
        _deletedUids: Array.isArray(parsed._deletedUids) ? parsed._deletedUids : [],
        athlete: athleteObj,
        fees: Object.assign(deepClone(DEFAULT_STATE.fees), parsed.fees || {}),
        payment: Object.assign(deepClone(DEFAULT_STATE.payment), parsed.payment || {}),
        allotment: Object.assign(deepClone(DEFAULT_STATE.allotment), parsed.allotment || {}),
        resultsPublication: {
          released: Boolean(parsed.resultsPublication && parsed.resultsPublication.released),
          releasedAt: (parsed.resultsPublication && parsed.resultsPublication.releasedAt) || '',
          entries: Array.isArray(parsed.resultsPublication && parsed.resultsPublication.entries)
            ? parsed.resultsPublication.entries
            : []
        }
      });
    } catch (e) {
      return deepClone(DEFAULT_STATE);
    }
  }

  function saveState(nextState) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch (e) { }
    return nextState;
  }

  function updateState(mutator) {
    const state = getState();
    mutator(state);
    return saveState(state);
  }

  // ---- Auth Session Management ----
  function getSession() {
    let user = null;
    let admin = null;
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        user = parsed.user || null;
      }
    } catch (e) { }
    try {
      if (typeof sessionStorage !== 'undefined') {
        const rawAdmin = sessionStorage.getItem(ADMIN_SESSION_KEY);
        if (rawAdmin) admin = JSON.parse(rawAdmin) || null;
      }
    } catch (e) { }
    return { user, admin };
  }

  function saveSession(session) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ user: session.user || null }));
    } catch (e) { }
    try {
      if (typeof sessionStorage !== 'undefined') {
        if (session.admin) sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session.admin));
        else sessionStorage.removeItem(ADMIN_SESSION_KEY);
      }
    } catch (e) { }
    return session;
  }

  function isRegistrationCompleted(uid) {
    if (!uid) return false;
    const app = (getState().applications || []).find((a) => a.uid === uid);
    return Boolean(app && app.registrationCompleted === true);
  }

  function syncActiveUserToState(user) {
    updateState((s) => {
      s.uid = user.uid;
      const app = s.applications.find((a) => a.uid === user.uid);
      if (app) {
        s.athlete = Object.assign(deepClone(EMPTY_ATHLETE), {
          name: app.name || user.name,
          gender: app.gender || '',
          phone: app.phone || user.phone || '',
          whatsapp: app.whatsapp || app.phone || user.phone || '',
          dob: app.dobIso || '',
          category: app.categoryFull || app.category || '',
          categorySlug: app.categorySlug || '',
          categoryBadge: app.category || '',
          motherName: app.motherName || '',
          fatherName: app.fatherName || '',
          maritalStatus: app.maritalStatus || '',
          spouseName: app.spouseName || '',
          placeOfBirth: app.placeOfBirth || '',
          nraiId: app.nraiId || '',
          aadhaarNumber: app.aadhaarNumber || '',
          lunchRequired: Boolean(app.lunchRequired),
          lunchCount: Boolean(app.lunchRequired) ? Math.max(1, parseInt(app.lunchCount, 10) || 1) : 0,
          state: app.state || 'Tamil Nadu',
          district: app.district || '',
          competitionDistrict: app.competitionDistrict || app.district || '',
          city: app.city || '',
          address: app.address || '',
          pincode: app.pincode || '',
          clubName: app.club || '',
          assocName: app.assocName || '',
          coachName: app.coachName || '',
          docs: app.docs ? deepClone(app.docs) : deepClone(EMPTY_ATHLETE.docs)
        });
        s.selectedEvents = Array.isArray(app.selectedEvents) ? deepClone(app.selectedEvents) : [];
        s.payment = Object.assign(deepClone(DEFAULT_STATE.payment), {
          receiptNo: app.receiptNo || `RCPT-MSEC-2027-${user.uid.slice(-4)}`,
          orderRef: app.orderRef || `#MSEC-2027-REG-${user.uid.slice(-4)}`,
          utr: app.utr && app.utr !== 'Pending' ? app.utr : '',
          mode: app.paymentMode || 'Bank Transfer (UPI / IMPS / NEFT)',
          timestamp: app.paymentTimestamp || '',
          submitted: Boolean(app.registrationCompleted && (app.paymentStatus === 'verified' || app.paymentProofName || app.paymentProofPath)),
          status: app.status === 'flagged' ? 'action' : (app.status || 'pending'),
          paymentStatus: app.paymentStatus || (app.status === 'approved' ? 'verified' : 'pending_verification'),
          proofPath: app.paymentProofPath || '',
          proofName: app.paymentProofName || '',
          proofSize: app.paymentProofSize || '',
          proofMimeType: app.paymentProofMimeType || '',
          proofUploadedAt: app.paymentProofUploadedAt || '',
          verifiedAt: app.paymentVerifiedAt || '',
          verifiedBy: app.paymentVerifiedBy || '',
          rejectionReason: app.paymentRejectionReason || ''
        });
        s.allotment.bay = app.bay || 'Pending Clearance';
        s.allotment.relayWindow = app.relayWindow || '23 Jan 2027 • Tentative';
      } else {
        s.athlete = Object.assign(deepClone(EMPTY_ATHLETE), {
          name: user.name || '',
          phone: user.phone || '',
          whatsapp: user.phone || ''
        });
        s.selectedEvents = [];
        s.payment = Object.assign(deepClone(DEFAULT_STATE.payment), {
          receiptNo: `RCPT-MSEC-2027-${user.uid.slice(-4)}`,
          orderRef: `#MSEC-2027-REG-${user.uid.slice(-4)}`
        });
        s.allotment = deepClone(DEFAULT_STATE.allotment);
      }
    });
  }

  function mergeUniqueEvents(listA, listB) {
    const out = [];
    const seen = new Set();
    [...(Array.isArray(listA) ? listA : []), ...(Array.isArray(listB) ? listB : [])].forEach((ev) => {
      if (!ev || !ev.code) return;
      const key = String(ev.code).trim().toUpperCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(ev);
    });
    return out;
  }

  function findExistingParticipantByAadhaar(aadhaar, existingApps) {
    const clean = normalizeAadhaar(aadhaar);
    if (clean.length !== 12) return null;
    const st = getState();
    const remoteMap = (st && st._remoteAadhaarApps) || {};
    const remoteUidMap = (st && st._remoteAadhaarUidMap) || {};
    const apps = existingApps || st.applications || [];
    const localMatches = apps
      .filter((a) => normalizeAadhaar(a.aadhaarNumber) === clean && a.uid)
      .sort((a, b) => {
        if (Boolean(a.registrationCompleted) !== Boolean(b.registrationCompleted)) {
          return a.registrationCompleted ? -1 : 1;
        }
        return Number(a.registrationOrder || 999999) - Number(b.registrationOrder || 999999);
      });

    if (remoteMap[clean] && remoteMap[clean].uid) {
      const rem = remoteMap[clean];
      const localMatch = localMatches.find((a) => String(a.uid || '').toUpperCase() === String(rem.uid || '').toUpperCase());
      return localMatch
        ? Object.assign({}, rem, localMatch, { selectedEvents: mergeUniqueEvents(rem.selectedEvents, localMatch.selectedEvents) })
        : rem;
    }
    if (localMatches.length > 0) return localMatches[0];
    if (remoteUidMap[clean]) return { uid: remoteUidMap[clean], aadhaarNumber: clean };
    return null;
  }

  function generateDistrictAadhaarUid(district, aadhaar, existingApps, currentDraftUid) {
    const distCode = DISTRICT_CODES[district] || LEGACY_DISTRICT_CODES[district] || 'VNR';
    const cleanAadhaar = normalizeAadhaar(aadhaar);
    const existingMatch = cleanAadhaar.length === 12 ? findExistingParticipantByAadhaar(cleanAadhaar, existingApps) : null;
    if (existingMatch && existingMatch.uid) {
      return String(existingMatch.uid).trim().toUpperCase();
    }

    const last3 = cleanAadhaar.length >= 3 ? cleanAadhaar.slice(-3) : '000';
    const baseUid = `MSEC-${distCode}-${last3}`;

    const st = getState();
    const currentUpper = String(currentDraftUid || st.uid || '').trim().toUpperCase();
    const apps = existingApps || st.applications || [];
    const remoteUids = Array.isArray(st._remoteTakenUids) ? st._remoteTakenUids : [];
    const usedUids = new Set();

    apps.forEach((a) => {
      const u = String(a && a.uid ? a.uid : '').trim().toUpperCase();
      if (!u) return;
      const aAadhaar = normalizeAadhaar(a && a.aadhaarNumber);
      if (cleanAadhaar.length === 12 && aAadhaar === cleanAadhaar) return;
      if (currentUpper && u === currentUpper && !a.registrationCompleted) return;
      usedUids.add(u);
    });

    remoteUids.forEach((uRaw) => {
      const u = String(uRaw || '').trim().toUpperCase();
      if (!u) return;
      usedUids.add(u);
    });

    if (!usedUids.has(baseUid.toUpperCase())) return baseUid;

    // Preserve uniform MSEC-<DIST>-<DIGITS> UID format (no -2 suffix for ISSF or collisions)
    for (let len = 4; len <= Math.min(6, cleanAadhaar.length); len += 1) {
      const candUid = `MSEC-${distCode}-${cleanAadhaar.slice(-len)}`;
      if (!usedUids.has(candUid.toUpperCase())) return candUid;
    }

    const baseNum = parseInt(last3, 10) || 100;
    for (let offset = 1; offset <= 899; offset += 1) {
      const nextNum = String((baseNum + offset) % 1000).padStart(3, '0');
      const candUid = `MSEC-${distCode}-${nextNum}`;
      if (!usedUids.has(candUid.toUpperCase())) return candUid;
    }
    return baseUid;
  }

  function generateRandomUid(existingApps) {
    return generateDistrictAadhaarUid('Virudhunagar', String(Math.floor(100 + Math.random() * 900)), existingApps);
  }

  function ensureRegistrationDraft() {
    let st = getState();
    if (!st.uid) {
      const dist = (st.athlete && (st.athlete.competitionDistrict || st.athlete.district)) || '';
      const aadh = (st.athlete && st.athlete.aadhaarNumber) || '';
      const genUid = (dist && aadh.length >= 3)
        ? generateDistrictAadhaarUid(dist, aadh, st.applications)
        : (dist ? `MSEC-${DISTRICT_CODES[dist] || LEGACY_DISTRICT_CODES[dist] || 'VNR'}-000` : '');
      st = updateState((s) => {
        s.uid = genUid;
        s.payment.receiptNo = genUid ? `RCPT-MSEC-2027-${genUid.slice(-3)}` : '';
        s.payment.orderRef = genUid ? `#MSEC-2027-REG-${genUid.slice(-3)}` : '';
      });
    }
    return st;
  }

  function startFreshRegistrationDraft() {
    return updateState((s) => {
      s.uid = '';
      s.preferredGroup = '';
      s.athlete = deepClone(EMPTY_ATHLETE);
      s.selectedEvents = [];
      s._returningBaseApp = null;
      s.payment = Object.assign(deepClone(DEFAULT_STATE.payment), {
        receiptNo: '',
        orderRef: ''
      });
      s.allotment = deepClone(DEFAULT_STATE.allotment);
    });
  }

  function normalizeAadhaar(val) {
    return String(val || '').replace(/\D/g, '').slice(0, 12);
  }

  function maskAadhaar(val) {
    const clean = normalizeAadhaar(val);
    if (clean.length < 4) return 'Not Provided';
    return `XXXX-XXXX-${clean.slice(-4)}`;
  }

  function findByAadhaar(aadhaar) {
    const clean = normalizeAadhaar(aadhaar);
    if (clean.length !== 12) return null;
    return getApplications().find((a) => normalizeAadhaar(a.aadhaarNumber) === clean) || null;
  }

  function getAadhaarClassificationSummary() {
    const apps = getApplications();
    const map = {};
    apps.forEach((app) => {
      const aKey = normalizeAadhaar(app.aadhaarNumber) || app.uid;
      if (!map[aKey]) {
        map[aKey] = {
          aadhaar: app.aadhaarNumber || 'Not Provided',
          uid: app.uid,
          name: app.name,
          email: app.email || '',
          phone: app.phone || '',
          totalCategories: 0,
          events: [],
          totalAmount: 0
        };
      }
      const evs = Array.isArray(app.selectedEvents) ? app.selectedEvents : [];
      map[aKey].totalCategories += evs.length;
      map[aKey].events.push(...evs);
      map[aKey].totalAmount += Number(app.amount || 0);
    });
    return Object.values(map);
  }

  function sendPaymentReceiptEmail(appRecord) {
    if (!appRecord) return { ok: false, dispatchedLive: false };
    const evList = (appRecord.selectedEvents || []).map((e) => `${e.code}: ${e.title}`).join(', ') || appRecord.disciplines || 'N/A';
    const pInfo = getPaymentStatusInfo(appRecord);
    const subjectLabel = pInfo.isVerified ? 'Official Payment Receipt' : 'Payment Submission Acknowledgement';
    const statusText = pInfo.isVerified
      ? `Payment of ${formatINR(appRecord.amount)} verified`
      : `Payment proof of ${formatINR(appRecord.amount)} submitted (PENDING VERIFICATION)`;
    const receiptEntry = {
      id: 'rcpt-' + Date.now(),
      uid: appRecord.uid,
      status: pInfo.isVerified ? 'receipt' : 'acknowledgement',
      email: appRecord.email || '',
      phone: appRecord.phone || '',
      subject: `MSEC 10M Air Rifle Club ${subjectLabel} • ${appRecord.receiptNo || appRecord.uid}`,
      message: `Thank you ${appRecord.name}! ${statusText} (Ref: ${appRecord.utr || 'Pending Verification'}). UID: ${appRecord.uid} | ID: ${maskAadhaar(appRecord.aadhaarNumber)} | Events (${(appRecord.selectedEvents || []).length}): ${evList}.`,
      link: `participant-status.html?uid=${encodeURIComponent(appRecord.uid)}`,
      timestamp: new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    };
    updateState((s) => {
      s.notifications = s.notifications || [];
      s.notifications.unshift(receiptEntry);
    });
    let dispatchedLive = false;
    if (EMAIL_CONFIG.isConfigured() && appRecord.email && typeof fetch === 'function') {
      try {
        fetch(EMAIL_CONFIG.appsScriptWebhookUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({ type: 'payment_receipt' }, receiptEntry, {
            amount: appRecord.amount,
            aadhaarNumber: appRecord.aadhaarNumber,
            events: appRecord.selectedEvents || []
          }))
        }).catch(() => { });
        dispatchedLive = true;
      } catch (e) { }
    }
    return { ok: true, dispatchedLive, receiptEntry };
  }

  async function notifyAdminRegistrationAsync(appRecord, extraMeta) {
    if (!appRecord || !appRecord.uid || !appRecord.name) {
      return { ok: false, error: 'Missing registration details.' };
    }
    if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
      return { ok: true, skippedLocal: true };
    }
    const meta = extraMeta || {};
    const payload = {
      uid: String(appRecord.uid || '').trim().toUpperCase(),
      name: String(appRecord.name || '').trim().toUpperCase(),
      isReturningEntry: Boolean(meta.isReturningEntry || Number(meta.entryNumber || 1) > 1),
      entryNumber: Number(meta.entryNumber || 1),
      club: String(appRecord.club || 'Not Provided').trim(),
      competitionDistrict: String(appRecord.competitionDistrict || appRecord.district || '').trim(),
      district: String(appRecord.district || '').trim(),
      phone: String(appRecord.phone || '').trim(),
      whatsapp: String(appRecord.whatsapp || appRecord.phone || '').trim(),
      email: String(appRecord.email || '').trim(),
      aadhaarMasked: maskAadhaar(appRecord.aadhaarNumber),
      disciplines: String(appRecord.disciplines || '').trim(),
      disciplineDesc: String(appRecord.disciplineDesc || '').trim(),
      amount: Number(appRecord.amount || 0),
      feeTier: appRecord.feeTier || 'normal',
      lunchRequired: Boolean(appRecord.lunchRequired),
      lunchCount: Boolean(appRecord.lunchRequired) ? Math.max(1, parseInt(appRecord.lunchCount, 10) || 1) : 0,
      utr: String(appRecord.utr || 'Pending Verification').trim(),
      paymentMode: String(appRecord.paymentMode || 'Bank Transfer (UPI / IMPS / NEFT)').trim(),
      paymentTimestamp: String(appRecord.paymentTimestamp || formatNowIst()).trim()
    };
    try {
      const res = await fetch('/api/notify-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      return Object.assign({ ok: res.ok, status: res.status }, data);
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Network error dispatching admin email.' };
    }
  }

  function generateNextUid(users) {
    let seq = 1001 + (users ? users.length : 0);
    const list = users || [];
    while (list.some((u) => u.uid === `MSEC-RFC-2027-${seq}`)) {
      seq++;
    }
    return `MSEC-RFC-2027-${seq}`;
  }

  function loginParticipant(email, password) {
    const st = getState();
    const emailNorm = (email || '').trim().toLowerCase();
    const user = (st.users || []).find((u) => u.email && u.email.toLowerCase() === emailNorm);
    if (!user || user.password !== password) {
      return { ok: false, error: 'Invalid Registered Email ID or Password.' };
    }
    const sess = getSession();
    sess.user = {
      id: user.id,
      uid: user.uid,
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      authProvider: user.authProvider || 'email'
    };
    saveSession(sess);
    syncActiveUserToState(sess.user);
    return { ok: true, user: sess.user, completed: isRegistrationCompleted(user.uid) };
  }

  function registerParticipant({ name, email, password }) {
    if (isRegistrationLocked()) {
      return { ok: false, error: `Registration locked on ${COMPETITION_CONFIG.regDeadlineLabel}. New entries are closed.` };
    }
    const st = getState();
    const emailNorm = (email || '').trim().toLowerCase();
    const exists = (st.users || []).some((u) => u.email && u.email.toLowerCase() === emailNorm);
    if (exists) {
      return { ok: false, error: 'This Email ID is already registered. Please sign in with your password.' };
    }

    const newUid = generateNextUid(st.users);
    const newUser = {
      id: 'usr-' + Date.now(),
      uid: newUid,
      email: emailNorm,
      phone: '',
      password: password,
      name: name.trim().toUpperCase(),
      authProvider: 'email',
      role: 'participant'
    };

    updateState((s) => {
      s.users.push(newUser);
    });

    const sess = getSession();
    sess.user = {
      id: newUser.id,
      uid: newUser.uid,
      name: newUser.name,
      email: newUser.email,
      phone: '',
      authProvider: 'email'
    };
    saveSession(sess);
    syncActiveUserToState(sess.user);
    return { ok: true, user: sess.user, completed: false };
  }

  function loginWithGoogle({ name, email }) {
    const st = getState();
    const emailNorm = (email || '').trim().toLowerCase();
    if (!emailNorm || !emailNorm.includes('@')) {
      return { ok: false, error: 'Please enter a valid Google email address.' };
    }
    let user = (st.users || []).find((u) => u.email && u.email.toLowerCase() === emailNorm);
    if (!user) {
      if (isRegistrationLocked()) {
        return { ok: false, error: `Registration locked on ${COMPETITION_CONFIG.regDeadlineLabel}. Existing shooters may sign in via email/Google.` };
      }
      const newUid = generateNextUid(st.users);
      user = {
        id: 'usr-' + Date.now(),
        uid: newUid,
        email: emailNorm,
        phone: '',
        password: '',
        name: (name || emailNorm.split('@')[0]).trim().toUpperCase(),
        authProvider: 'google',
        role: 'participant'
      };
      updateState((s) => {
        s.users.push(user);
      });
    }

    const sess = getSession();
    sess.user = {
      id: user.id,
      uid: user.uid,
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      authProvider: user.authProvider || 'google'
    };
    saveSession(sess);
    syncActiveUserToState(sess.user);
    return { ok: true, user: sess.user, completed: isRegistrationCompleted(user.uid) };
  }

  function changeParticipantPassword({ currentPassword, newPassword }) {
    const sess = getSession();
    if (!sess.user) return { ok: false, error: 'Not signed in.' };
    const st = getState();
    const idx = st.users.findIndex((u) => u.uid === sess.user.uid);
    if (idx < 0) return { ok: false, error: 'User account not found.' };

    const user = st.users[idx];
    if (user.password && user.password !== currentPassword) {
      return { ok: false, error: 'Current password is incorrect.' };
    }
    if (!newPassword || newPassword.length < 4) {
      return { ok: false, error: 'New password must be at least 4 characters.' };
    }

    updateState((s) => {
      if (s.users[idx]) {
        s.users[idx].password = newPassword;
      }
    });
    return { ok: true };
  }

  function logoutParticipant() {
    const sess = getSession();
    sess.user = null;
    saveSession(sess);
  }

  // ---- Supabase REST & RPC Client (with Timeout & Abort Support) ----
  async function fetchWithTimeout(url, options, timeoutMs) {
    const ms = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 20000;
    if (typeof AbortController !== 'function') {
      return fetch(url, options);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      return await fetch(url, Object.assign({}, options || {}, { signal: ctrl.signal }));
    } finally {
      clearTimeout(timer);
    }
  }

  async function supabaseRpc(fnName, params) {
    if (!SUPABASE_CONFIG.isConfigured() || typeof fetch !== 'function') {
      return { ok: false, error: 'Supabase not configured', data: null };
    }
    try {
      const res = await fetchWithTimeout(`${SUPABASE_CONFIG.url}/rest/v1/rpc/${fnName}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_CONFIG.publishableKey,
          Authorization: `Bearer ${SUPABASE_CONFIG.publishableKey}`
        },
        body: JSON.stringify(params || {})
      }, 20000);
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
      if (!res.ok) {
        return { ok: false, status: res.status, error: (data && data.message) || `Supabase HTTP ${res.status}`, data: null };
      }
      return { ok: true, data };
    } catch (err) {
      const isAbort = err && err.name === 'AbortError';
      return {
        ok: false,
        error: isAbort ? 'Database request timed out. Please check your internet connection and retry.' : (err && err.message ? err.message : 'Network error'),
        data: null
      };
    }
  }

  async function supabaseSelect(tableAndQuery) {
    if (!SUPABASE_CONFIG.isConfigured() || typeof fetch !== 'function') {
      return { ok: false, error: 'Supabase not configured', data: null };
    }
    try {
      const res = await fetchWithTimeout(`${SUPABASE_CONFIG.url}/rest/v1/${tableAndQuery}`, {
        method: 'GET',
        headers: {
          apikey: SUPABASE_CONFIG.publishableKey,
          Authorization: `Bearer ${SUPABASE_CONFIG.publishableKey}`
        }
      }, 15000);
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, status: res.status, error: (data && data.message) || `Supabase HTTP ${res.status}`, data: null };
      }
      return { ok: true, data };
    } catch (err) {
      const isAbort = err && err.name === 'AbortError';
      return {
        ok: false,
        error: isAbort ? 'Database query timed out.' : (err && err.message ? err.message : 'Network error'),
        data: null
      };
    }
  }

  function mapAppToSupabasePayload(app) {
    const docs = (app && app.docs) || {};
    const photo = docs.photo || {};
    const aadhar = docs.aadhar || {};
    const opt = docs.birthCert || {};
    const photoState = getDocReviewState(photo, false);
    const aadharState = getDocReviewState(aadhar, false);
    const optState = getDocReviewState(opt, true);
    const dobIsoClean = toIsoDateString(app.dobIso || app.dob);
    const dobCalc = dobIsoClean ? computeAgeAndCategories(dobIsoClean, app.gender || '') : null;
    const calcAge = (dobCalc && !dobCalc.error && typeof dobCalc.years === 'number')
      ? dobCalc.years
      : (app.ageYears !== undefined && app.ageYears !== null && app.ageYears !== '' ? Number(app.ageYears) : null);

    // Explicitly exclude photo/aadhar/optional file binaries (dataUrl) — only store form details & doc statuses
    return {
      uid: String(app.uid || '').trim().toUpperCase(),
      registration_order: typeof app.registrationOrder === 'number' ? app.registrationOrder : null,
      name: String(app.name || 'SHOOTER').trim().toUpperCase(),
      gender: app.gender || '',
      dob: app.dob || '',
      dob_iso: toIsoDateString(app.dobIso || app.dob) || '',
      age_years: typeof calcAge === 'number' && !isNaN(calcAge) ? calcAge : null,
      category: app.category || 'Pending',
      category_slug: app.categorySlug || '',
      category_full: app.categoryFull || app.category || '',
      email: app.email || '',
      phone: app.phone || '',
      whatsapp: app.whatsapp || '',
      same_phone: typeof app.samePhone === 'boolean' ? app.samePhone : false,
      father_name: app.fatherName || '',
      mother_name: app.motherName || '',
      marital_status: app.maritalStatus || '',
      spouse_name: app.spouseName || '',
      nationality: app.nationality || 'Indian',
      place_of_birth: app.placeOfBirth || '',
      nrai_id: app.nraiId || '',
      aadhaar_number: normalizeAadhaar(app.aadhaarNumber),
      address: app.address || '',
      city: app.city || '',
      district: app.district || '',
      competition_district: app.competitionDistrict || app.district || '',
      state: app.state || 'Tamil Nadu',
      pincode: app.pincode || '',
      club: app.club || '',
      assoc_name: app.assocName || '',
      coach_name: app.coachName || '',
      selected_events: Array.isArray(app.selectedEvents) ? app.selectedEvents : [],
      opted_category_count: Array.isArray(app.selectedEvents) ? app.selectedEvents.length : Number(app.optedCategoryCount || 0),
      disciplines: app.disciplines || '',
      discipline_desc: app.disciplineDesc || '',
      amount: Number(app.amount || 0),
      fee_tier: app.feeTier || getPricingTier().phase,
      per_event_fee: Number(app.perEventFee || getPricingTier().perEventFee),
      is_issf_qualified: Boolean(app.isIssfQualified),
      lunch_required: Boolean(app.lunchRequired),
      lunch_count: Boolean(app.lunchRequired) ? Math.max(1, parseInt(app.lunchCount, 10) || 1) : 0,
      utr: app.utr || '',
      receipt_no: app.receiptNo || '',
      order_ref: app.orderRef || '',
      payment_mode: app.paymentMode || 'Bank Transfer (UPI / IMPS / NEFT)',
      payment_timestamp: app.paymentTimestamp || '',
      payment_status: app.paymentStatus || 'pending_verification',
      payment_proof_path: app.paymentProofPath || '',
      payment_proof_name: app.paymentProofName || '',
      payment_proof_size: app.paymentProofSize || '',
      payment_proof_mime: app.paymentProofMimeType || '',
      payment_proof_uploaded_at: app.paymentProofUploadedAt || '',
      payment_verified_at: app.paymentVerifiedAt || '',
      payment_verified_by: app.paymentVerifiedBy || '',
      payment_rejection_reason: app.paymentRejectionReason || '',
      registration_completed: Boolean(app.registrationCompleted),
      status: app.status || 'pending',
      bay: app.bay || 'Pending',
      relay_window: app.relayWindow || 'Tentative',
      photo_name: photoState.isUploaded ? (photo.name || 'Uploaded') : '',
      photo_size: photoState.isUploaded ? (photo.size || 'Attached') : '',
      photo_status: photoState.reviewStatus,
      aadhar_name: aadharState.isUploaded ? (aadhar.name || 'Uploaded') : '',
      aadhar_size: aadharState.isUploaded ? (aadhar.size || 'Attached') : '',
      aadhar_status: aadharState.reviewStatus,
      optional_cert_name: optState.isUploaded ? (opt.name || 'Uploaded') : '',
      optional_cert_size: optState.isUploaded ? (opt.size || 'Attached') : '',
      optional_cert_status: optState.reviewStatus
    };
  }

  function mapSupabaseRowToApp(row, existingLocalApp) {
    const local = existingLocalApp || {};
    const localDocs = local.docs || {};
    const hasCol = (k) => Boolean(row && Object.prototype.hasOwnProperty.call(row, k) && row[k] !== undefined);
    const hasVal = (k) => hasCol(k) && row[k] !== null && String(row[k]).trim() !== '';

    const statusLabel = (rs, isOpt, optSize) => {
      if (rs === 'approved') return 'Approved';
      if (rs === 'rejected') return 'Rejected';
      if (rs === 'not_uploaded_optional' || rs === 'missing') return 'Pending Upload';
      return isOpt && !optSize ? 'Pending Upload' : 'Pending Review';
    };

    const pStat = hasVal('photo_status') ? row.photo_status : ((localDocs.photo && localDocs.photo.reviewStatus) || 'pending');
    const aStat = hasVal('aadhar_status') ? row.aadhar_status : ((localDocs.aadhar && localDocs.aadhar.reviewStatus) || 'pending');
    const oStat = hasVal('optional_cert_status') ? row.optional_cert_status : ((localDocs.birthCert && localDocs.birthCert.reviewStatus) || 'not_uploaded_optional');

    const lunchReq = hasCol('lunch_required') ? Boolean(row.lunch_required) : Boolean(local.lunchRequired);
    const parsedDbLunchCount = parseInt(row.lunch_count, 10);
    const parsedLocalLunchCount = parseInt(local.lunchCount, 10);
    const lunchCnt = lunchReq
      ? (hasCol('lunch_count') && parsedDbLunchCount > 0
        ? parsedDbLunchCount
        : (parsedLocalLunchCount > 0 ? parsedLocalLunchCount : 1))
      : 0;

    const dbEvents = Array.isArray(row.selected_events) ? row.selected_events : [];
    const localEvents = Array.isArray(local.selectedEvents) ? local.selectedEvents : [];
    const resolvedEvents = dbEvents.length > 0 ? dbEvents : localEvents;
    const resolvedStatus = hasVal('status') ? row.status : (local.status || 'pending');
    const resolvedPayStatus = hasVal('payment_status')
      ? row.payment_status
      : (resolvedStatus === 'approved' ? 'verified' : (local.paymentStatus || 'pending_verification'));
    const resolvedOptSize = hasVal('optional_cert_size') ? row.optional_cert_size : ((localDocs.birthCert && localDocs.birthCert.size) || '');

    return {
      uid: row.uid || local.uid,
      registrationOrder: row.registration_order || local.registrationOrder || row.id || 1,
      createdAt: row.created_at || local.createdAt || '',
      updatedAt: row.updated_at || local.updatedAt || '',
      name: row.name || local.name || '',
      gender: row.gender || local.gender || '',
      dob: row.dob || local.dob || '',
      dobIso: row.dob_iso || local.dobIso || '',
      ageYears: hasCol('age_years') && row.age_years !== null ? row.age_years : local.ageYears,
      category: row.category || local.category || 'Pending',
      categorySlug: row.category_slug || local.categorySlug || '',
      categoryFull: row.category_full || row.category || local.categoryFull || '',
      email: row.email || local.email || '',
      phone: row.phone || local.phone || '',
      whatsapp: row.whatsapp || local.whatsapp || '',
      samePhone: hasCol('same_phone') && typeof row.same_phone === 'boolean' ? row.same_phone : (typeof local.samePhone === 'boolean' ? local.samePhone : false),
      fatherName: row.father_name || local.fatherName || '',
      motherName: row.mother_name || local.motherName || '',
      maritalStatus: row.marital_status || local.maritalStatus || '',
      spouseName: row.spouse_name || local.spouseName || '',
      nationality: row.nationality || local.nationality || 'Indian',
      placeOfBirth: row.place_of_birth || local.placeOfBirth || '',
      nraiId: row.nrai_id || local.nraiId || '',
      aadhaarNumber: row.aadhaar_number || local.aadhaarNumber || '',
      address: row.address || local.address || '',
      city: row.city || local.city || '',
      district: row.district || local.district || '',
      competitionDistrict: hasVal('competition_district') ? row.competition_district : (local.competitionDistrict || row.district || local.district || ''),
      state: row.state || local.state || 'Tamil Nadu',
      pincode: row.pincode || local.pincode || '',
      club: row.club || local.club || '',
      assocName: row.assoc_name || local.assocName || '',
      coachName: row.coach_name || local.coachName || '',
      selectedEvents: resolvedEvents,
      optedCategoryCount: Number(row.opted_category_count || local.optedCategoryCount || resolvedEvents.length || 0),
      disciplines: row.disciplines || local.disciplines || '',
      disciplineDesc: row.discipline_desc || local.disciplineDesc || '',
      amount: Number(hasCol('amount') && row.amount !== null ? row.amount : (local.amount || 0)),
      feeTier: hasVal('fee_tier') ? row.fee_tier : (local.feeTier || 'normal'),
      perEventFee: Number((hasCol('per_event_fee') && row.per_event_fee) ? row.per_event_fee : (local.perEventFee || COMPETITION_CONFIG.normalFee)),
      isIssfQualified: hasCol('is_issf_qualified') ? Boolean(row.is_issf_qualified) : Boolean(local.isIssfQualified),
      lunchRequired: lunchReq,
      lunchCount: lunchCnt,
      utr: hasVal('utr') ? row.utr : (local.utr || ''),
      receiptNo: row.receipt_no || local.receiptNo || '',
      orderRef: row.order_ref || local.orderRef || '',
      paymentMode: row.payment_mode || local.paymentMode || 'Bank Transfer (UPI / IMPS / NEFT)',
      paymentTimestamp: row.payment_timestamp || local.paymentTimestamp || '',
      paymentStatus: resolvedPayStatus,
      paymentProofPath: hasVal('payment_proof_path') ? row.payment_proof_path : (local.paymentProofPath || ''),
      paymentProofName: hasVal('payment_proof_name') ? row.payment_proof_name : (local.paymentProofName || ''),
      paymentProofSize: hasVal('payment_proof_size') ? row.payment_proof_size : (local.paymentProofSize || ''),
      paymentProofMimeType: hasVal('payment_proof_mime') ? row.payment_proof_mime : (local.paymentProofMimeType || ''),
      paymentProofUploadedAt: hasVal('payment_proof_uploaded_at') ? row.payment_proof_uploaded_at : (local.paymentProofUploadedAt || ''),
      paymentVerifiedAt: hasVal('payment_verified_at') ? row.payment_verified_at : (local.paymentVerifiedAt || ''),
      paymentVerifiedBy: hasVal('payment_verified_by') ? row.payment_verified_by : (local.paymentVerifiedBy || ''),
      paymentRejectionReason: hasVal('payment_rejection_reason') ? row.payment_rejection_reason : (local.paymentRejectionReason || ''),
      registrationCompleted: hasCol('registration_completed') ? (Boolean(row.registration_completed) || Boolean(local.registrationCompleted)) : Boolean(local.registrationCompleted),
      status: resolvedStatus,
      bay: hasVal('bay') ? row.bay : (local.bay || 'Pending'),
      relayWindow: hasVal('relay_window') ? row.relay_window : (local.relayWindow || 'Tentative'),
      docs: {
        photo: {
          name: (hasVal('photo_name') ? row.photo_name : '') || (localDocs.photo && localDocs.photo.name) || 'Not uploaded yet',
          size: (hasVal('photo_size') ? row.photo_size : '') || (localDocs.photo && localDocs.photo.size) || '',
          status: statusLabel(pStat, false, ''),
          reviewStatus: pStat,
          dataUrl: (localDocs.photo && localDocs.photo.dataUrl) || ''
        },
        aadhar: {
          name: (hasVal('aadhar_name') ? row.aadhar_name : '') || (localDocs.aadhar && localDocs.aadhar.name) || 'Not uploaded yet',
          size: (hasVal('aadhar_size') ? row.aadhar_size : '') || (localDocs.aadhar && localDocs.aadhar.size) || '',
          status: statusLabel(aStat, false, ''),
          reviewStatus: aStat,
          dataUrl: (localDocs.aadhar && localDocs.aadhar.dataUrl) || ''
        },
        birthCert: {
          name: (hasVal('optional_cert_name') ? row.optional_cert_name : '') || (localDocs.birthCert && localDocs.birthCert.name) || 'Not uploaded yet',
          size: resolvedOptSize,
          status: statusLabel(oStat, true, resolvedOptSize),
          reviewStatus: oStat,
          dataUrl: (localDocs.birthCert && localDocs.birthCert.dataUrl) || ''
        }
      }
    };
  }

  function validateSightCombination(selectedEvents) {
    const list = Array.isArray(selectedEvents) ? selectedEvents : [];
    let hasOpen = false;
    let hasPeep = false;
    let hasPistol = false;
    list.forEach((ev) => {
      const t = classifyEventWeaponType(ev);
      if (t === 'open') hasOpen = true;
      else if (t === 'peep') hasPeep = true;
      else if (t === 'pistol') hasPistol = true;
    });
    if (hasOpen && hasPeep) {
      return {
        ok: false,
        hasOpen,
        hasPeep,
        hasPistol,
        lockedSight: 'both',
        message: SIGHT_RESTRICTION_MESSAGE
      };
    }
    return {
      ok: true,
      hasOpen,
      hasPeep,
      hasPistol,
      lockedSight: hasPeep ? 'open' : (hasOpen ? 'peep' : null),
      message: (hasOpen || hasPeep) ? SIGHT_RESTRICTION_MESSAGE : ''
    };
  }

  function classifyEventCategoryType(ev) {
    if (!ev) return 'NR';
    const code = String(ev.code || '').trim().toUpperCase().replace(/\s+/g, '');
    const cType = String(ev.categoryType || '').trim().toUpperCase();
    const text = `${ev.weaponLabel || ''} ${ev.title || ''} ${ev.shortTitle || ''}`.toLowerCase();
    if (cType === 'ISSF' || /^S0*(?:[1-9]|1\d|2[0-8])$/.test(code) || text.includes('(issf)')) {
      return 'ISSF';
    }
    return 'NR';
  }

  function validateIssfCombination(selectedEvents, isIssfQualified) {
    const list = Array.isArray(selectedEvents) ? selectedEvents : [];
    let hasNrPeep = false;
    let hasIssfPeep = false;
    let hasNrPistol = false;
    let hasIssfPistol = false;
    let hasNrOpen = false;
    const invalidNr = [];
    const invalidIssf = [];

    list.forEach((ev) => {
      const wType = classifyEventWeaponType(ev);
      const cType = classifyEventCategoryType(ev);
      if (cType === 'NR') invalidNr.push(ev);
      else if (cType === 'ISSF') invalidIssf.push(ev);
      if (wType === 'peep') {
        if (cType === 'ISSF') hasIssfPeep = true;
        else hasNrPeep = true;
      } else if (wType === 'pistol') {
        if (cType === 'ISSF') hasIssfPistol = true;
        else hasNrPistol = true;
      } else if (wType === 'open') {
        hasNrOpen = true;
      }
    });

    const conflictingWeapons = [];
    if (hasNrPeep && hasIssfPeep) conflictingWeapons.push('peep');
    if (hasNrPistol && hasIssfPistol) conflictingWeapons.push('pistol');

    if (isIssfQualified && invalidNr.length > 0) {
      return {
        ok: false,
        message: ISSF_RESTRICTION_MESSAGE,
        invalidCodes: invalidNr.map((e) => e.code).filter(Boolean),
        conflictingWeapons,
        hasNrPeep,
        hasIssfPeep,
        hasNrPistol,
        hasIssfPistol,
        hasNrOpen
      };
    }

    if (isIssfQualified === false && invalidIssf.length > 0) {
      return {
        ok: false,
        message: ISSF_RESTRICTION_MESSAGE,
        invalidCodes: invalidIssf.map((e) => e.code).filter(Boolean),
        conflictingWeapons,
        hasNrPeep,
        hasIssfPeep,
        hasNrPistol,
        hasIssfPistol,
        hasNrOpen
      };
    }

    if (conflictingWeapons.length > 0) {
      return {
        ok: false,
        message: ISSF_RESTRICTION_MESSAGE,
        invalidCodes: [],
        conflictingWeapons,
        hasNrPeep,
        hasIssfPeep,
        hasNrPistol,
        hasIssfPistol,
        hasNrOpen
      };
    }

    return {
      ok: true,
      message: '',
      invalidCodes: [],
      conflictingWeapons: [],
      hasNrPeep,
      hasIssfPeep,
      hasNrPistol,
      hasIssfPistol,
      hasNrOpen
    };
  }

  function validateEligibleDistrict(district, allowLegacy) {
    const clean = String(district || '').trim();
    if (!clean) return { ok: false, error: 'Please select an eligible district.' };
    if (ELIGIBLE_DISTRICTS.includes(clean)) return { ok: true, district: clean };
    if (allowLegacy && LEGACY_DISTRICT_CODES[clean]) return { ok: true, district: clean, legacy: true };
    return {
      ok: false,
      error: `Selected district must be one of: ${ELIGIBLE_DISTRICTS.join(', ')}.`
    };
  }

  // ---- Secure File Storage (Singleton IndexedDB + In-Memory Cache + Supabase Private Bucket) ----
  let localFilesDbPromise = null;
  const memoryProofCache = new Map();
  const inFlightProofDownloads = new Map();

  function openLocalFilesDb() {
    if (localFilesDbPromise) return localFilesDbPromise;
    localFilesDbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        localFilesDbPromise = null;
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open('MSECPortalFilesDB', 1);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains('paymentProofs')) {
          db.createObjectStore('paymentProofs', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          localFilesDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        localFilesDbPromise = null;
        reject(req.error || new Error('Failed to open file store'));
      };
    });
    return localFilesDbPromise;
  }

  function cachePaymentProofInMemory(cacheKey, entry) {
    if (!cacheKey || !entry || !entry.blob) return;
    if (memoryProofCache.size >= 40) {
      const oldestKey = memoryProofCache.keys().next().value;
      if (oldestKey) memoryProofCache.delete(oldestKey);
    }
    memoryProofCache.set(String(cacheKey), entry);
  }

  async function savePaymentProofBlobLocally(key, fileOrBlob, meta) {
    if (!key || !fileOrBlob) return false;
    try {
      const db = await openLocalFilesDb();
      return await new Promise((resolve) => {
        const tx = db.transaction('paymentProofs', 'readwrite');
        tx.objectStore('paymentProofs').put({
          key: String(key),
          blob: fileOrBlob,
          name: (meta && meta.name) || fileOrBlob.name || 'payment-proof',
          mimeType: (meta && meta.mimeType) || fileOrBlob.type || 'image/png',
          size: (meta && meta.size) || '',
          savedAt: new Date().toISOString()
        });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) {
      return false;
    }
  }

  async function getPaymentProofBlobLocally(key) {
    if (!key) return null;
    try {
      const db = await openLocalFilesDb();
      return await new Promise((resolve) => {
        const tx = db.transaction('paymentProofs', 'readonly');
        const req = tx.objectStore('paymentProofs').get(String(key));
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (e) {
      return null;
    }
  }

  function buildRegDocLocalKey(uid, docKey) {
    const cleanUid = String(uid || 'DRAFT').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'DRAFT';
    return `regdoc:${cleanUid}:${String(docKey || '').trim()}`;
  }

  function saveRegistrationDocBlobLocally(uid, docKey, fileOrBlob, meta) {
    return savePaymentProofBlobLocally(buildRegDocLocalKey(uid, docKey), fileOrBlob, meta);
  }

  function getRegistrationDocBlobLocally(uid, docKey) {
    return getPaymentProofBlobLocally(buildRegDocLocalKey(uid, docKey));
  }

  async function deleteRegistrationDocBlobLocally(uid, docKey) {
    const key = buildRegDocLocalKey(uid, docKey);
    memoryProofCache.delete(key);
    try {
      const db = await openLocalFilesDb();
      await new Promise((resolve) => {
        const tx = db.transaction('paymentProofs', 'readwrite');
        tx.objectStore('paymentProofs').delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) { }
  }

  async function clearRegistrationDocBlobsLocally(uid) {
    try {
      const db = await openLocalFilesDb();
      const tx = db.transaction('paymentProofs', 'readwrite');
      const store = tx.objectStore('paymentProofs');
      ['photo', 'aadhar', 'birthCert'].forEach((dk) => {
        store.delete(buildRegDocLocalKey(uid, dk));
      });
    } catch (e) { }
  }

  function blobToDataUrlAsync(blob) {
    return new Promise((resolve, reject) => {
      if (!blob) {
        resolve('');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Failed to read file blob.'));
      reader.readAsDataURL(blob);
    });
  }

  function sanitizeProofExt(file) {
    const ext = String((file && file.name && file.name.split('.').pop()) || '').toLowerCase();
    const mime = String((file && file.type) || '').toLowerCase();
    if (ext === 'png' || mime === 'image/png') return 'png';
    return 'jpg';
  }

  function buildProofStoragePath(uid, file) {
    const safeUid = String(uid || 'SHOOTER').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const ext = sanitizeProofExt(file);
    const rand = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
    return `${safeUid}/${Date.now()}-${rand}.${ext}`;
  }

  async function uploadPaymentProofToSupabase(uid, file, prebuiltPath) {
    if (!file) return { ok: false, error: 'Missing payment screenshot file.' };
    const ext = String((file.name || '').split('.').pop() || '').toLowerCase();
    const mime = String(file.type || '').toLowerCase();
    const validProof = ['jpg', 'jpeg', 'png'].includes(ext) && (!mime || ['image/jpeg', 'image/png'].includes(mime));
    if (!validProof) {
      return { ok: false, error: 'Only JPG, JPEG, or PNG image screenshots are accepted.' };
    }
    if (file.size > 1024 * 1024) {
      return { ok: false, error: 'Payment proof exceeds 1 MB max upload limit.' };
    }
    const objectPath = prebuiltPath || buildProofStoragePath(uid, file);
    cachePaymentProofInMemory(objectPath, {
      blob: file,
      name: file.name || objectPath.split('/').pop(),
      source: 'memory'
    });
    if (uid) {
      cachePaymentProofInMemory(`uid:${String(uid).toUpperCase()}`, {
        blob: file,
        name: file.name || objectPath.split('/').pop(),
        source: 'memory'
      });
    }
    if (!SUPABASE_CONFIG.isConfigured() || typeof fetch !== 'function') {
      return { ok: false, path: objectPath, error: 'Supabase not configured' };
    }
    try {
      const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
      const endpoint = `${SUPABASE_CONFIG.url}/storage/v1/object/${SUPABASE_CONFIG.paymentProofBucket}/${encodedPath}`;
      const res = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_CONFIG.publishableKey,
          Authorization: `Bearer ${SUPABASE_CONFIG.publishableKey}`,
          'Content-Type': mime || (ext === 'png' ? 'image/png' : 'image/jpeg'),
          'x-upsert': 'false'
        },
        body: file
      }, 20000);
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return { ok: false, path: objectPath, status: res.status, error: errText || `Storage HTTP ${res.status}` };
      }
      return { ok: true, path: objectPath };
    } catch (err) {
      return { ok: false, path: objectPath, error: err && err.message ? err.message : 'Network error' };
    }
  }

  async function fetchPaymentProofBlobAsync(app) {
    if (!app) return { ok: false, error: 'Missing application record.' };
    const trace = perf.start('payment_proof_fetch');
    const cleanUid = app.uid ? String(app.uid).trim().toUpperCase() : '';
    const proofPath = String(app.paymentProofPath || '').trim();
    const isStoragePath = Boolean(proofPath && !proofPath.startsWith('drive:') && !proofPath.startsWith('local/'));
    const cacheKeys = [
      proofPath ? `path:${proofPath}` : '',
      proofPath,
      cleanUid ? `uid:${cleanUid}::${proofPath}` : '',
      (!proofPath && cleanUid) ? `uid:${cleanUid}` : ''
    ].filter(Boolean);

    // 1. Instant in-memory Blob cache hit (<1ms, zero IndexedDB/network)
    for (const ck of cacheKeys) {
      const mem = memoryProofCache.get(ck);
      if (mem && mem.blob && (!cleanUid || !mem.uid || mem.uid === cleanUid)) {
        perf.mark(trace, 'memoryCacheHit', { source: 'memory' });
        const perfStats = perf.end(trace, { source: 'memory', ok: true });
        return {
          ok: true,
          blob: mem.blob,
          name: app.paymentProofName || mem.name,
          source: 'memory',
          proofCount: Number(mem.proofCount || 0),
          proofIndex: Number(mem.proofIndex || 0),
          perf: perfStats
        };
      }
    }
    perf.mark(trace, 'memoryMiss');

    // 2. Fetch directly from cloud (never serve stale browser IndexedDB proof blobs)
    perf.mark(trace, 'cloudLookup');

    // 3. Direct Supabase private bucket fetch using exact DB path + in-flight deduplication + cache writeback
    if (isStoragePath && SUPABASE_CONFIG.isConfigured() && typeof fetch === 'function') {
      const inflightKey = `${cleanUid}::${proofPath}`;
      let downloadPromise = inFlightProofDownloads.get(inflightKey);
      if (!downloadPromise) {
        downloadPromise = (async () => {
          const encodedPath = proofPath.split('/').map(encodeURIComponent).join('/');
          const endpoint = `${SUPABASE_CONFIG.url}/storage/v1/object/${SUPABASE_CONFIG.paymentProofBucket}/${encodedPath}`;
          const tFetch0 = perfNow();
          const res = await fetchWithTimeout(endpoint, {
            method: 'GET',
            headers: {
              apikey: SUPABASE_CONFIG.publishableKey,
              Authorization: `Bearer ${SUPABASE_CONFIG.publishableKey}`
            }
          }, 20000);
          const fetchMs = Number((perfNow() - tFetch0).toFixed(1));
          if (!res.ok) {
            return { ok: false, status: res.status, error: res.status === 404 ? 'Payment proof file missing from storage (404).' : `Storage HTTP ${res.status}`, fetchMs };
          }
          const tBlob0 = perfNow();
          const blob = await res.blob();
          const blobMs = Number((perfNow() - tBlob0).toFixed(1));
          if (!blob || !blob.size) {
            return { ok: false, error: 'Downloaded payment proof image was empty.', fetchMs, blobMs };
          }
          const resolvedName = app.paymentProofName || proofPath.split('/').pop();
          const memEntry = { uid: cleanUid, blob, name: resolvedName, source: 'supabase' };
          cachePaymentProofInMemory(`path:${proofPath}`, memEntry);
          if (cleanUid) cachePaymentProofInMemory(`uid:${cleanUid}::${proofPath}`, memEntry);
          return { ok: true, blob, name: resolvedName, source: 'supabase', fetchMs, blobMs };
        })();
        inFlightProofDownloads.set(inflightKey, downloadPromise);
      }

      try {
        const dlRes = await downloadPromise;
        perf.mark(trace, 'supabaseStorage', { fetchMs: dlRes.fetchMs, blobMs: dlRes.blobMs, ok: dlRes.ok });
        const perfStats = perf.end(trace, { source: dlRes.source || 'supabase', ok: Boolean(dlRes.ok) });
        if (dlRes.ok) {
          return Object.assign({}, dlRes, { perf: perfStats });
        }
        return dlRes;
      } catch (err) {
        perf.end(trace, { source: 'supabase', ok: false });
        return { ok: false, error: err && err.name === 'AbortError' ? 'Payment proof download timed out.' : (err && err.message ? err.message : 'Network error') };
      } finally {
        inFlightProofDownloads.delete(inflightKey);
      }
    }

    perf.end(trace, { source: 'none', ok: false });
    return { ok: false, error: 'Payment proof screenshot not found in storage.' };
  }

  function getBatchWatermarkState(app) {
    const raw = String((app && app.relayWindow) || '').trim();
    const mBatch = raw.match(/^BATCH_STATE:PAY(\d+):APP(\d+)$/i);
    if (mBatch) {
      return { payVerifiedMax: parseInt(mBatch[1], 10) || 0, approvedMax: parseInt(mBatch[2], 10) || 0 };
    }
    const mApp = raw.match(/^APPROVED_BATCHES:(\d+)$/i);
    if (mApp) {
      const n = parseInt(mApp[1], 10) || 0;
      return { payVerifiedMax: n, approvedMax: n };
    }
    return { payVerifiedMax: 0, approvedMax: 0 };
  }

  function getPaymentStatusInfo(app) {
    const raw = String((app && app.paymentStatus) || '').toLowerCase();
    const cleanUtr = String((app && app.utr) || '').trim();
    const hasMeaningfulUtr = Boolean(cleanUtr && cleanUtr.toLowerCase() !== 'pending' && cleanUtr.toLowerCase() !== 'submitted with screenshot proof');
    const hasProof = Boolean(app && (app.paymentProofPath || app.paymentProofName || hasMeaningfulUtr || (app.payment && app.payment.submitted)));
    if (raw === 'rejected') {
      return { code: 'rejected', label: 'REJECTED', isVerified: false, hasProof };
    }
    const wm = getBatchWatermarkState(app);
    const eventsList = (app && Array.isArray(app.selectedEvents)) ? app.selectedEvents : [];
    const maxUnverifiedBatch = eventsList.reduce((mx, ev) => {
      if (ev && ev.batchPaymentVerified === false) {
        return Math.max(mx, Math.max(1, parseInt(ev.batchIndex || '1', 10) || 1));
      }
      return mx;
    }, 0);
    if (maxUnverifiedBatch > 1 && wm.payVerifiedMax < maxUnverifiedBatch) {
      return { code: 'pending_verification', label: 'PENDING VERIFICATION', isVerified: false, hasProof: true };
    }
    if (raw === 'verified') {
      return { code: 'verified', label: 'VERIFIED', isVerified: true, hasProof: true };
    }
    return { code: 'pending_verification', label: 'PENDING VERIFICATION', isVerified: false, hasProof };
  }

  async function preflightRegistrationDbAsync(appRecord) {
    if (!appRecord || !SUPABASE_CONFIG.isConfigured() || window.location.protocol === 'file:') {
      return { ok: true };
    }
    await fetchRegistrationModeAsync(2500);
    if (isRegistrationLocked()) {
      return {
        ok: false,
        locked: true,
        error: getRegistrationMode() === 'locked'
          ? 'Registration is currently LOCKED by Admin. Submissions are paused.'
          : `Online registration closed on ${COMPETITION_CONFIG.regDeadlineLabel}.`
      };
    }
    const localSight = validateSightCombination(appRecord.selectedEvents || []);
    if (!localSight.ok) return { ok: false, error: localSight.message };
    const localIssf = validateIssfCombination(appRecord.selectedEvents || [], Boolean(appRecord.isIssfQualified));
    if (!localIssf.ok) return { ok: false, error: localIssf.message };
    const localDist = validateEligibleDistrict(appRecord.competitionDistrict || appRecord.district, true);
    if (!localDist.ok) return { ok: false, error: localDist.error };
    if (normalizeAadhaar(appRecord.aadhaarNumber || '').length !== 12) {
      return { ok: false, error: 'Valid 12-digit Aadhaar Number is required before upload.' };
    }
    const res = await supabaseRpc('validate_sight_selection', {
      p_events: Array.isArray(appRecord.selectedEvents) ? appRecord.selectedEvents : [],
      p_disciplines: appRecord.disciplines || ''
    });
    if (!res.ok) {
      const errMsg = String(res.error || '');
      if (res.status !== 404) {
        return { ok: false, error: errMsg || SIGHT_RESTRICTION_MESSAGE };
      }
    }
    return { ok: true };
  }

  async function rollbackDriveUploadAsync({ fileIds, folderId, isNewFolder }) {
    const ids = Array.isArray(fileIds) ? fileIds.filter(Boolean) : [];
    if ((ids.length === 0 && !folderId) || typeof fetch !== 'function' || window.location.protocol === 'file:') {
      return { ok: false, skipped: true };
    }
    try {
      const res = await fetchWithTimeout('/api/drive/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'rollback',
          fileIds: ids,
          folderId: folderId || '',
          isNewFolder: Boolean(isNewFolder)
        })
      }, 15000);
      return await res.json().catch(() => ({ ok: res.ok }));
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Rollback failed' };
    }
  }

  async function syncRegistrationToSupabase(appRecord) {
    if (!appRecord || !appRecord.uid) return { ok: false, error: 'Missing UID' };
    const issfCheck = validateIssfCombination(appRecord.selectedEvents || [], Boolean(appRecord.isIssfQualified));
    if (!issfCheck.ok) return { ok: false, error: issfCheck.message };
    const sightCheck = validateSightCombination(appRecord.selectedEvents || []);
    if (!sightCheck.ok) return { ok: false, error: sightCheck.message };
    const distCheck = validateEligibleDistrict(appRecord.competitionDistrict || appRecord.district, true);
    if (!distCheck.ok) return { ok: false, error: distCheck.error };
    const payload = mapAppToSupabasePayload(appRecord);
    const res = await supabaseRpc('upsert_registration', { p_payload: payload });
    if (!res.ok && appRecord.isIssfQualified && /paper application/i.test(String(res.error || ''))) {
      const compatPayload = Object.assign({}, payload, { is_issf_qualified: false });
      return supabaseRpc('upsert_registration', { p_payload: compatPayload });
    }
    return res;
  }

  async function fetchPaymentStatusByUidAsync(uid) {
    const cleanUid = String(uid || '').trim().toUpperCase();
    if (!cleanUid) return { ok: false, error: 'Missing UID' };
    const res = await supabaseRpc('get_payment_status_by_uid', { p_uid: cleanUid });
    if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) {
      return { ok: false, error: res.error || 'No database record found' };
    }
    const row = res.data[0];
    const rec = {
      uid: row.uid,
      paymentStatus: row.payment_status || 'pending_verification',
      paymentMode: row.payment_mode || '',
      feeTier: row.fee_tier || 'normal',
      perEventFee: Number(row.per_event_fee || COMPETITION_CONFIG.normalFee),
      amount: Number(row.amount || 0),
      utr: row.utr || '',
      paymentTimestamp: row.payment_timestamp || '',
      paymentVerifiedAt: row.payment_verified_at || '',
      paymentVerifiedBy: row.payment_verified_by || '',
      paymentRejectionReason: row.payment_rejection_reason || '',
      status: row.status || 'pending',
      registrationCompleted: Boolean(row.registration_completed),
      lunchRequired: Boolean(row.lunch_required),
      lunchCount: Boolean(row.lunch_required) ? (parseInt(row.lunch_count, 10) > 0 ? parseInt(row.lunch_count, 10) : 1) : 0,
      isIssfQualified: Boolean(row.is_issf_qualified),
      disciplines: row.disciplines || '',
      optedCategoryCount: Number(row.opted_category_count || 0),
      receiptNo: row.receipt_no || '',
      orderRef: row.order_ref || ''
    };
    return { ok: true, data: rec, record: rec };
  }

  async function uploadDocumentToDrive({ uid, name, aadhaar, docKey, fileName, mimeType, dataUrl }) {
    if (!uid || !aadhaar || !docKey || !dataUrl || typeof fetch !== 'function') {
      return { ok: false, error: 'Missing required upload fields.' };
    }
    if (window.location && window.location.protocol === 'file:') {
      return { ok: false, skippedLocal: true, error: 'Drive API unavailable on file:// preview.' };
    }
    try {
      const res = await fetch('/api/drive/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: String(uid || '').trim().toUpperCase(),
          name: String(name || '').trim().toUpperCase(),
          aadhaar: normalizeAadhaar(aadhaar),
          docKey,
          fileName: fileName || '',
          mimeType: mimeType || '',
          dataUrl
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          status: res.status,
          error: (data && data.error) || `Drive upload failed (${res.status})`
        };
      }
      return data;
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Unable to reach document upload service.' };
    }
  }

  async function uploadDocumentBatchToDrive({ uid, name, aadhaar, documents }) {
    const docsList = Array.isArray(documents) ? documents.filter((d) => d && d.docKey && d.dataUrl) : [];
    if (!uid || !aadhaar || docsList.length === 0 || typeof fetch !== 'function') {
      return { ok: false, error: 'Missing required batch upload fields.' };
    }
    if (window.location && window.location.protocol === 'file:') {
      return { ok: false, skippedLocal: true, error: 'Drive API unavailable on file:// preview.' };
    }
    try {
      const res = await fetchWithTimeout('/api/drive/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: String(uid || '').trim().toUpperCase(),
          name: String(name || '').trim().toUpperCase(),
          aadhaar: normalizeAadhaar(aadhaar),
          documents: docsList
        })
      }, 25000);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          status: res.status,
          error: (data && data.error) || `Drive batch upload failed (${res.status})`
        };
      }
      return data;
    } catch (err) {
      return { ok: false, error: err && err.name === 'AbortError' ? 'Drive upload timed out.' : (err && err.message ? err.message : 'Unable to reach document upload service.') };
    }
  }

  async function fetchAdminDriveDocumentBlob({ uid, aadhaar, name, docKey, download, proofIndex }) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) {
      return { ok: false, error: 'Admin session expired. Please sign in again.' };
    }
    if (window.location && window.location.protocol === 'file:') {
      return { ok: false, error: 'Document preview requires hosted deployment.' };
    }
    try {
      const payload = {
        adminId: admin.adminId || admin.username,
        adminPassword: admin._authPass,
        uid: String(uid || '').trim().toUpperCase(),
        aadhaar: normalizeAadhaar(aadhaar),
        name: String(name || '').trim().toUpperCase(),
        docKey,
        download: Boolean(download)
      };
      if (typeof proofIndex === 'number' && !Number.isNaN(proofIndex)) {
        payload.proofIndex = proofIndex;
      }
      const res = await fetch('/api/drive/file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        return { ok: false, status: res.status, error: (errJson && errJson.error) || `Document fetch failed (${res.status})` };
      }
      const blob = await res.blob();
      const fileName = res.headers.get('X-Drive-File-Name') || `${uid}-${docKey}`;
      const proofCountHeader = Number(res.headers.get('X-Drive-Proof-Count') || 0);
      const proofIndexHeader = Number(res.headers.get('X-Drive-Proof-Index') || 0);
      return {
        ok: true,
        blob,
        fileName,
        mimeType: blob.type || '',
        proofCount: proofCountHeader,
        proofIndex: proofIndexHeader
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Unable to reach document service.' };
    }
  }

  function getApprovedCardPhotoUrl(app) {
    if (!app || !app.uid) return '';
    if (window.location && window.location.protocol === 'file:') return '';
    const cleanAadhaar = normalizeAadhaar(app.aadhaarNumber || '');
    if (cleanAadhaar.length !== 12) return '';
    return `/api/drive/file?mode=card_photo&uid=${encodeURIComponent(String(app.uid).toUpperCase())}&aadhaar=${encodeURIComponent(cleanAadhaar)}`;
  }

  function getReceiptPhotoUrl(app) {
    if (!app || !app.uid) return '';
    if (window.location && window.location.protocol === 'file:') return '';
    const cleanAadhaar = normalizeAadhaar(app.aadhaarNumber || '');
    if (cleanAadhaar.length !== 12) return '';
    return `/api/drive/file?mode=receipt_photo&uid=${encodeURIComponent(String(app.uid).toUpperCase())}&aadhaar=${encodeURIComponent(cleanAadhaar)}`;
  }

  async function uploadGeneratedDocToDrive(appRecord, docKey, fallbackError) {
    if (!appRecord || !appRecord.uid || !appRecord.aadhaarNumber || typeof fetch !== 'function') {
      return { ok: false, error: 'Missing registration details for Drive upload.' };
    }
    if (window.location && window.location.protocol === 'file:') {
      return { ok: false, skippedLocal: true, error: 'Drive API unavailable on file:// preview.' };
    }
    const cleanDocs = {};
    const srcDocs = appRecord.docs || {};
    for (const k of ['photo', 'aadhar', 'birthCert']) {
      if (srcDocs[k]) {
        cleanDocs[k] = {
          name: srcDocs[k].name || '',
          size: srcDocs[k].size || '',
          status: srcDocs[k].status || ''
        };
      }
    }
    const sanitizedDetails = Object.assign({}, appRecord, { docs: cleanDocs });
    try {
      const res = await fetch('/api/drive/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: String(appRecord.uid || '').trim().toUpperCase(),
          name: String(appRecord.name || '').trim().toUpperCase(),
          aadhaar: normalizeAadhaar(appRecord.aadhaarNumber),
          docKey,
          details: sanitizedDetails
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          status: res.status,
          error: (data && data.error) || `${fallbackError} (${res.status})`
        };
      }
      return data;
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Unable to reach document upload service.' };
    }
  }

  function uploadRegistrationDetailsToDrive(appRecord) {
    return uploadGeneratedDocToDrive(appRecord, 'details', 'Details PDF upload failed');
  }

  function uploadPaymentReceiptToDrive(appRecord) {
    return uploadGeneratedDocToDrive(appRecord, 'receipt', 'Payment receipt PDF upload failed');
  }

  function purgeLocalAadhaarEntries(aadhaar, extraUid) {
    const clean = normalizeAadhaar(aadhaar);
    const uidUpper = String(extraUid || '').trim().toUpperCase();
    return updateState((s) => {
      const removedUids = new Set();
      if (uidUpper) removedUids.add(uidUpper);
      if (Array.isArray(s.applications)) {
        s.applications = s.applications.filter((a) => {
          const aClean = normalizeAadhaar(a && a.aadhaarNumber);
          const aUid = String((a && a.uid) || '').trim().toUpperCase();
          if ((clean.length === 12 && aClean === clean) || (uidUpper && aUid === uidUpper)) {
            if (aUid) removedUids.add(aUid);
            return false;
          }
          return true;
        });
      }
      if (Array.isArray(s.users)) {
        s.users = s.users.filter((u) => {
          const uUid = String((u && u.uid) || '').trim().toUpperCase();
          return !removedUids.has(uUid);
        });
      }
      if (Array.isArray(s.notifications)) {
        s.notifications = s.notifications.filter((n) => !removedUids.has(String((n && n.uid) || '').trim().toUpperCase()));
      }
      if (s._remoteAadhaarApps) {
        if (clean.length === 12) delete s._remoteAadhaarApps[clean];
        Object.keys(s._remoteAadhaarApps).forEach((k) => {
          const entry = s._remoteAadhaarApps[k];
          const eUid = String((entry && entry.uid) || '').trim().toUpperCase();
          if ((clean.length === 12 && normalizeAadhaar(k) === clean) || removedUids.has(eUid)) {
            delete s._remoteAadhaarApps[k];
          }
        });
      }
      if (s._remoteAadhaarUidMap) {
        if (clean.length === 12) delete s._remoteAadhaarUidMap[clean];
        Object.keys(s._remoteAadhaarUidMap).forEach((k) => {
          const eUid = String(s._remoteAadhaarUidMap[k] || '').trim().toUpperCase();
          if ((clean.length === 12 && normalizeAadhaar(k) === clean) || removedUids.has(eUid)) {
            delete s._remoteAadhaarUidMap[k];
          }
        });
      }
      if (Array.isArray(s._remoteTakenUids)) {
        s._remoteTakenUids = s._remoteTakenUids.filter((u) => !removedUids.has(String(u || '').trim().toUpperCase()));
      }
      const retUid = String((s._returningBaseApp && s._returningBaseApp.uid) || '').trim().toUpperCase();
      const retAadhaar = normalizeAadhaar(s._returningBaseApp && s._returningBaseApp.aadhaarNumber);
      if ((clean.length === 12 && retAadhaar === clean) || (retUid && removedUids.has(retUid))) {
        s._returningBaseApp = null;
      }
      const draftUid = String(s.uid || '').trim().toUpperCase();
      const draftAadhaar = normalizeAadhaar(s.athlete && s.athlete.aadhaarNumber);
      if ((clean.length === 12 && draftAadhaar === clean && removedUids.has(draftUid)) || (uidUpper && draftUid === uidUpper)) {
        s.uid = '';
        s.selectedEvents = [];
        s._returningBaseApp = null;
        if (s.payment) {
          s.payment = Object.assign(deepClone(DEFAULT_STATE.payment), { mode: s.payment.mode || DEFAULT_STATE.payment.mode });
        }
      }
    });
  }

  function reconcileLocalWithTakenUids(remoteUidList) {
    const validSet = new Set((Array.isArray(remoteUidList) ? remoteUidList : []).map((u) => String(u || '').trim().toUpperCase()).filter(Boolean));
    return updateState((s) => {
      s._remoteTakenUids = Array.from(validSet);
      if (Array.isArray(s.applications)) {
        s.applications = s.applications.filter((a) => {
          const u = String((a && a.uid) || '').trim().toUpperCase();
          return Boolean(u && validSet.has(u));
        });
      }
      if (s._remoteAadhaarApps) {
        Object.keys(s._remoteAadhaarApps).forEach((k) => {
          const entry = s._remoteAadhaarApps[k];
          const u = String((entry && entry.uid) || '').trim().toUpperCase();
          if (!u || !validSet.has(u)) delete s._remoteAadhaarApps[k];
        });
      }
      if (s._remoteAadhaarUidMap) {
        Object.keys(s._remoteAadhaarUidMap).forEach((k) => {
          const u = String(s._remoteAadhaarUidMap[k] || '').trim().toUpperCase();
          if (!u || !validSet.has(u)) delete s._remoteAadhaarUidMap[k];
        });
      }
      if (s._returningBaseApp) {
        const retUid = String(s._returningBaseApp.uid || '').trim().toUpperCase();
        if (!retUid || !validSet.has(retUid)) {
          s._returningBaseApp = null;
          if (s.payment && (s.payment.submitted || s.payment.lastSubmittedRecord)) {
            s.payment = Object.assign(deepClone(DEFAULT_STATE.payment), { mode: s.payment.mode || DEFAULT_STATE.payment.mode });
          }
        }
      }
      if (validSet.size === 0) {
        s.users = [];
        s.notifications = [];
        if (s.payment && (s.payment.submitted || s.payment.lastSubmittedRecord)) {
          s.payment = Object.assign(deepClone(DEFAULT_STATE.payment), { mode: s.payment.mode || DEFAULT_STATE.payment.mode });
        }
      }
    });
  }

  async function fetchTakenUidsFromSupabase() {
    const res = await supabaseRpc('get_taken_uids', {});
    if (!res.ok || !Array.isArray(res.data)) return [];
    const uids = res.data.map((r) => String(r.uid || '').trim().toUpperCase()).filter(Boolean);
    reconcileLocalWithTakenUids(uids);
    return uids;
  }

  async function lookupApplicationsByAadhaarAsync(aadhaar) {
    const clean = normalizeAadhaar(aadhaar);
    if (clean.length !== 12) {
      return { ok: false, error: 'Please enter a valid 12-digit Aadhaar number.' };
    }
    const res = await supabaseRpc('get_participant_status_by_aadhaar', { p_aadhaar: clean });
    if (res.ok && Array.isArray(res.data)) {
      if (res.data.length > 0) {
        const mapped = res.data.map((row) => mapSupabaseRowToApp(row, null));
        if (mapped[0] && mapped[0].uid) {
          const canonicalUid = String(mapped[0].uid).trim().toUpperCase();
          updateState((s) => {
            s._remoteAadhaarUidMap = s._remoteAadhaarUidMap || {};
            s._remoteAadhaarApps = s._remoteAadhaarApps || {};
            s._remoteAadhaarUidMap[clean] = canonicalUid;
            s._remoteAadhaarApps[clean] = deepClone(mapped[0]);
          });
        }
        return { ok: true, aadhaar: clean, applications: mapped };
      }

      // Authoritative 0-row response from Supabase: purge all stale local/cache records for this Aadhaar
      purgeLocalAadhaarEntries(clean);
      return { ok: true, aadhaar: clean, applications: [], fromSupabaseEmpty: true };
    }
    return { ok: false, error: res.error || 'Could not reach Supabase database to verify Aadhaar. Please try again.' };
  }

  let inFlightAdminLoginPromise = null;
  let inFlightAdminLoginKey = '';

  async function loginAdmin(username, password) {
    const idTrim = String(username || '').trim();
    const passStr = String(password || '');
    const loginKey = `${idTrim.toLowerCase()}::${passStr.length}`;
    if (inFlightAdminLoginPromise && inFlightAdminLoginKey === loginKey) {
      return inFlightAdminLoginPromise;
    }

    const trace = perf.start('admin_login');
    inFlightAdminLoginKey = loginKey;
    inFlightAdminLoginPromise = (async () => {
      try {
        const res = await supabaseRpc('verify_admin_credentials', {
          p_admin_id: idTrim,
          p_password: passStr
        });
        perf.mark(trace, 'verifyRpc', { ok: res.ok });
        if (!res.ok) {
          perf.end(trace, { ok: false });
          return { ok: false, error: res.error || 'Could not reach Supabase for admin verification.' };
        }
        const rows = Array.isArray(res.data) ? res.data : [];
        if (rows.length === 0) {
          perf.end(trace, { ok: false });
          return { ok: false, error: 'Invalid Admin ID or Password. Access Denied.' };
        }
        const matched = rows[0];
        const sess = getSession();
        sess.admin = {
          adminId: matched.admin_id,
          username: matched.admin_id,
          name: matched.full_name || 'MSEC Admin',
          _authPass: passStr
        };
        saveSession(sess);
        perf.mark(trace, 'sessionSave');
        const perfStats = perf.end(trace, { ok: true });
        return { ok: true, admin: sess.admin, perf: perfStats };
      } finally {
        inFlightAdminLoginPromise = null;
        inFlightAdminLoginKey = '';
      }
    })();

    return inFlightAdminLoginPromise;
  }

  async function updateAdminCredentialsAsync({ oldPassword, newUsername, newPassword }) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) {
      return { ok: false, error: 'Admin session expired. Please sign in again.' };
    }
    const oldPassStr = String(oldPassword || '');
    const newIdTrim = String(newUsername || '').trim();
    const newPassStr = String(newPassword || '');
    const curId = String(admin.adminId || admin.username || '').trim();

    if (!oldPassStr) {
      return { ok: false, error: 'Please enter your current (old) password.' };
    }
    if (oldPassStr !== admin._authPass) {
      return { ok: false, error: 'Current (old) password is incorrect.' };
    }
    if (!newIdTrim || newIdTrim.length < 3) {
      return { ok: false, error: 'Username must be at least 3 characters long.' };
    }
    if (newPassStr && newPassStr.length < 6) {
      return { ok: false, error: 'New password must be at least 6 characters long.' };
    }
    if (!newPassStr && newIdTrim.toLowerCase() === curId.toLowerCase()) {
      return { ok: false, error: 'Enter a new username or a new password to update.' };
    }

    const res = await supabaseRpc('admin_update_credentials', {
      p_current_admin_id: curId,
      p_old_password: oldPassStr,
      p_new_admin_id: newIdTrim,
      p_new_password: newPassStr
    });

    if (!res.ok) {
      const errMsg = String(res.error || '');
      if (res.status === 404 || /Could not find the function/i.test(errMsg)) {
        return { ok: false, error: 'Database credential update function is not installed yet. Please run the latest supabase/schema.sql in your Supabase SQL Editor first.' };
      }
      return { ok: false, error: errMsg || 'Could not update Admin credentials.' };
    }

    const rows = Array.isArray(res.data) ? res.data : [];
    const updatedRow = rows[0] || { admin_id: newIdTrim, full_name: admin.name };
    const sess = getSession();
    sess.admin = {
      adminId: updatedRow.admin_id || newIdTrim,
      username: updatedRow.admin_id || newIdTrim,
      name: updatedRow.full_name || admin.name || 'MSEC Admin',
      _authPass: newPassStr || oldPassStr
    };
    saveSession(sess);
    return { ok: true, admin: sess.admin };
  }

  async function fetchAdminApplicationsAsync() {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) return { ok: false, error: 'Admin session expired. Please sign in again.', applications: [] };
    const [res, sightProbe] = await Promise.all([
      supabaseRpc('admin_list_registrations', {
        p_admin_id: admin.adminId || admin.username,
        p_password: admin._authPass
      }),
      supabaseRpc('validate_sight_selection', {
        p_events: [{ code: 'NR29', group: 'A', weaponLabel: '.177 Open Sight Air Rifle 10M (NR)' }],
        p_disciplines: 'NR29'
      }).catch(() => ({ ok: true }))
    ]);
    if (!res.ok) {
      updateState((s) => { s.applications = []; });
      return { ok: false, error: res.error || 'Failed to fetch registrations from Supabase.', applications: [] };
    }
    const remoteRows = Array.isArray(res.data) ? res.data : [];
    const schemaNeedsMigration = (sightProbe && !sightProbe.ok && sightProbe.status === 400) || remoteRows.some((r) => r && (
      !Object.prototype.hasOwnProperty.call(r, 'payment_status') ||
      !Object.prototype.hasOwnProperty.call(r, 'lunch_count')
    ));
    const remoteUidSet = new Set();
    const mapped = remoteRows.map((row) => {
      const uNorm = String(row.uid || '').trim().toUpperCase();
      if (uNorm) remoteUidSet.add(uNorm);
      return mapSupabaseRowToApp(row, null);
    });

    const merged = mapped.slice().sort((a, b) => Number(a.registrationOrder || Number.MAX_SAFE_INTEGER) - Number(b.registrationOrder || Number.MAX_SAFE_INTEGER));
    if (merged.length === 0) {
      clearAllLocalApplicationsState();
      await clearAllPaymentProofsIndexedDb();
    } else {
      updateState((s) => {
        s.applications = merged;
        s._remoteTakenUids = Array.from(remoteUidSet);
        if (s._remoteAadhaarApps) {
          Object.keys(s._remoteAadhaarApps).forEach((aadKey) => {
            const entry = s._remoteAadhaarApps[aadKey];
            const uNorm = String((entry && entry.uid) || '').trim().toUpperCase();
            if (!uNorm || !remoteUidSet.has(uNorm)) {
              delete s._remoteAadhaarApps[aadKey];
            }
          });
        }
        if (s._remoteAadhaarUidMap) {
          Object.keys(s._remoteAadhaarUidMap).forEach((aadKey) => {
            const uNorm = String(s._remoteAadhaarUidMap[aadKey] || '').trim().toUpperCase();
            if (!uNorm || !remoteUidSet.has(uNorm)) {
              delete s._remoteAadhaarUidMap[aadKey];
            }
          });
        }
        if (s._returningBaseApp) {
          const retUid = String(s._returningBaseApp.uid || '').trim().toUpperCase();
          if (!retUid || !remoteUidSet.has(retUid)) s._returningBaseApp = null;
        }
      });
    }

    return { ok: true, applications: merged, schemaNeedsMigration, localPreservedCount: 0 };
  }

  async function updateAdminApplicationAsync(uid, patch) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };
    const uidNorm = String(uid || '').trim().toUpperCase();
    const existingLocal = getApplications().find((a) => String(a.uid || '').trim().toUpperCase() === uidNorm) || null;
    const mergedDocs = Object.assign(
      {},
      (existingLocal && existingLocal.docs) || {},
      (patch && patch.docs) || {}
    );
    const patchedLocal = Object.assign(
      {},
      existingLocal || { uid: uidNorm },
      patch || {},
      (patch && patch.docs) ? { docs: mergedDocs } : {}
    );

    const dbPatch = Object.assign({}, patch || {});
    if (patch && patch.docs) {
      if (patch.docs.photo) {
        dbPatch.photo_status = patch.docs.photo.reviewStatus || (patch.docs.photo.status === 'Approved' ? 'approved' : (patch.docs.photo.status === 'Rejected' ? 'rejected' : 'pending'));
        if (patch.docs.photo.name && patch.docs.photo.name !== 'Not uploaded yet') dbPatch.photo_name = patch.docs.photo.name;
        if (patch.docs.photo.size) dbPatch.photo_size = patch.docs.photo.size;
      }
      if (patch.docs.aadhar) {
        dbPatch.aadhar_status = patch.docs.aadhar.reviewStatus || (patch.docs.aadhar.status === 'Approved' ? 'approved' : (patch.docs.aadhar.status === 'Rejected' ? 'rejected' : 'pending'));
        if (patch.docs.aadhar.name && patch.docs.aadhar.name !== 'Not uploaded yet') dbPatch.aadhar_name = patch.docs.aadhar.name;
        if (patch.docs.aadhar.size) dbPatch.aadhar_size = patch.docs.aadhar.size;
      }
      if (patch.docs.birthCert) {
        dbPatch.optional_cert_status = patch.docs.birthCert.reviewStatus || (patch.docs.birthCert.status === 'Approved' ? 'approved' : (patch.docs.birthCert.status === 'Rejected' ? 'rejected' : 'not_uploaded_optional'));
        if (patch.docs.birthCert.name && patch.docs.birthCert.name !== 'Not uploaded yet') dbPatch.optional_cert_name = patch.docs.birthCert.name;
        if (patch.docs.birthCert.size) dbPatch.optional_cert_size = patch.docs.birthCert.size;
      }
    }
    if (patch && patch.gender !== undefined) dbPatch.gender = patch.gender;
    if (patch && patch.aadhaarNumber !== undefined) dbPatch.aadhaar_number = normalizeAadhaar(patch.aadhaarNumber);
    if (patch && patch.isIssfQualified !== undefined) dbPatch.is_issf_qualified = Boolean(patch.isIssfQualified);
    if (patch && patch.whatsapp !== undefined) dbPatch.whatsapp = patch.whatsapp;
    if (patch && patch.samePhone !== undefined) dbPatch.same_phone = Boolean(patch.samePhone);
    if (patch && patch.motherName !== undefined) dbPatch.mother_name = patch.motherName;
    if (patch && patch.fatherName !== undefined) dbPatch.father_name = patch.fatherName;
    if (patch && patch.maritalStatus !== undefined) dbPatch.marital_status = patch.maritalStatus;
    if (patch && patch.spouseName !== undefined) dbPatch.spouse_name = patch.spouseName;
    if (patch && patch.nationality !== undefined) dbPatch.nationality = patch.nationality;
    if (patch && patch.placeOfBirth !== undefined) dbPatch.place_of_birth = patch.placeOfBirth;
    if (patch && patch.nraiId !== undefined) dbPatch.nrai_id = patch.nraiId;
    if (patch && patch.state !== undefined) dbPatch.state = patch.state;
    if (patch && patch.city !== undefined) dbPatch.city = patch.city;
    if (patch && patch.pincode !== undefined) dbPatch.pincode = patch.pincode;
    if (patch && patch.assocName !== undefined) dbPatch.assoc_name = patch.assocName;
    if (patch && patch.coachName !== undefined) dbPatch.coach_name = patch.coachName;
    if (patch && patch.categorySlug !== undefined) dbPatch.category_slug = patch.categorySlug;
    if (patch && patch.categoryFull !== undefined) dbPatch.category_full = patch.categoryFull;
    if (patch && patch.dobIso !== undefined) dbPatch.dob_iso = patch.dobIso;
    if (patch && patch.selectedEvents !== undefined) dbPatch.selected_events = patch.selectedEvents;
    if (patch && patch.optedCategoryCount !== undefined) dbPatch.opted_category_count = Number(patch.optedCategoryCount);
    if (patch && patch.ageYears !== undefined && patch.ageYears !== '') dbPatch.age_years = Number(patch.ageYears);
    if (patch && patch.relayWindow !== undefined) dbPatch.relay_window = patch.relayWindow;
    if (patch && patch.paymentStatus !== undefined) dbPatch.payment_status = patch.paymentStatus;
    if (patch && patch.paymentVerifiedAt !== undefined) dbPatch.payment_verified_at = patch.paymentVerifiedAt;
    if (patch && patch.paymentVerifiedBy !== undefined) dbPatch.payment_verified_by = patch.paymentVerifiedBy;
    if (patch && patch.paymentRejectionReason !== undefined) dbPatch.payment_rejection_reason = patch.paymentRejectionReason;
    if (patch && patch.competitionDistrict !== undefined) dbPatch.competition_district = patch.competitionDistrict;
    if (patch && patch.lunchRequired !== undefined) dbPatch.lunch_required = Boolean(patch.lunchRequired);
    if (patch && patch.lunchCount !== undefined) dbPatch.lunch_count = (patch.lunchRequired === false) ? 0 : Math.max(0, parseInt(patch.lunchCount, 10) || 0);
    if (patch && patch.feeTier !== undefined) dbPatch.fee_tier = patch.feeTier;
    if (patch && patch.perEventFee !== undefined) dbPatch.per_event_fee = Number(patch.perEventFee);

    const res = await supabaseRpc('admin_update_registration', {
      p_admin_id: admin.adminId || admin.username,
      p_password: admin._authPass,
      p_uid: uidNorm,
      p_patch: dbPatch
    });

    if (res.ok && res.data && res.data.uid) {
      const schemaNeedsMigration = !Object.prototype.hasOwnProperty.call(res.data, 'payment_status') ||
        !Object.prototype.hasOwnProperty.call(res.data, 'lunch_count');
      const syncedApp = mapSupabaseRowToApp(res.data, patchedLocal);
      updateApplication(syncedApp.uid, syncedApp);
      return { ok: true, data: syncedApp, schemaNeedsMigration };
    }

    // If the record only exists locally (not yet synced to Supabase), apply the admin update locally and attempt sync
    if (existingLocal && (existingLocal.isDemoLocalhost || (res && res.ok && !res.data))) {
      updateApplication(existingLocal.uid, patchedLocal);
      if (!existingLocal.isDemoLocalhost && existingLocal.registrationCompleted) {
        syncRegistrationToSupabase(patchedLocal).catch(() => { });
      }
      return { ok: true, data: patchedLocal, localOnly: true };
    }

    return { ok: false, error: (res && res.error) || 'Failed to save approval status to database.' };
  }

  const UNDO_BACKUP_KEY = 'msec_rifle_undo_backup_v1';

  function sanitizeAppsForUndoBackup(appsList) {
    return (Array.isArray(appsList) ? appsList : []).map((a) => {
      const copy = deepClone(a);
      if (copy && copy.docs) {
        ['photo', 'aadhar', 'birthCert'].forEach((k) => {
          if (copy.docs[k] && copy.docs[k].dataUrl && String(copy.docs[k].dataUrl).length > 8192) {
            delete copy.docs[k].dataUrl;
          }
        });
      }
      return copy;
    });
  }

  function saveLocalUndoBackup(kind, appsList, resultsState) {
    try {
      const cleanApps = sanitizeAppsForUndoBackup(appsList);
      const cleanRes = resultsState ? deepClone(resultsState) : { released: false, releasedAt: '', entries: [] };
      if (cleanApps.length === 0 && (!cleanRes.entries || cleanRes.entries.length === 0)) return false;
      localStorage.setItem(UNDO_BACKUP_KEY, JSON.stringify({
        kind: kind || 'delete_all',
        createdAt: new Date().toISOString(),
        apps: cleanApps,
        results: cleanRes
      }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function getLocalUndoBackup() {
    try {
      const raw = localStorage.getItem(UNDO_BACKUP_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.apps)) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function clearLocalUndoBackup() {
    try {
      localStorage.removeItem(UNDO_BACKUP_KEY);
    } catch (e) { }
  }

  async function callAdminDriveSyncAction(action, extraPayload) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) {
      return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };
    }
    if (typeof fetch !== 'function' || (window.location && window.location.protocol === 'file:')) {
      return { ok: false, skippedLocal: true, error: 'Drive API unavailable on file:// preview.' };
    }
    const opts = extraPayload && typeof extraPayload === 'object' ? Object.assign({}, extraPayload) : {};
    const expectBlob = Boolean(opts.expectBlob);
    delete opts.expectBlob;
    try {
      const res = await fetch('/api/drive/file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({}, opts, {
          action,
          adminId: admin.adminId || admin.username,
          adminPassword: admin._authPass
        }))
      });
      if (expectBlob) {
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          return { ok: false, status: res.status, error: (errJson && errJson.error) || `Drive file fetch failed (${res.status})` };
        }
        const blob = await res.blob();
        return {
          ok: true,
          blob,
          fileName: res.headers.get('X-Drive-File-Name') || opts.fileName || 'drive-file',
          mimeType: blob.type || opts.mimeType || ''
        };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data || !data.ok) {
        return {
          ok: false,
          status: res.status,
          data,
          error: (data && data.error) || `Drive sync action failed (${res.status})`
        };
      }
      return { ok: true, status: res.status, data };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Unable to reach Drive sync service.' };
    }
  }

  async function restoreUidFromDeletedSnapshotAsync(uid) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) {
      return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };
    }
    const uidNorm = String(uid || '').trim().toUpperCase();
    if (!uidNorm) return { ok: false, error: 'Missing UID to restore.' };
    const rpcRes = await supabaseRpc('admin_restore_uid_from_snapshot', {
      p_admin_id: admin.adminId || admin.username,
      p_password: admin._authPass,
      p_uid: uidNorm
    });
    if (!rpcRes || !rpcRes.ok) {
      return { ok: false, error: (rpcRes && rpcRes.error) || `Could not check DB backup snapshot for ${uidNorm}.` };
    }
    const dataObj = rpcRes.data || {};
    const restoredCount = Number(dataObj.restored_registrations || 0);
    const foundInSnap = Boolean(dataObj.ok && dataObj.found !== false && restoredCount > 0);
    if (!foundInSnap) {
      return {
        ok: false,
        notFoundInSnapshots: true,
        uid: uidNorm,
        error: `${uidNorm} has no DB deletion backup (registration likely failed sync before saving to Supabase). Use "Inspect Files / Recover" to insert from Drive files.`
      };
    }
    await callAdminDriveSyncAction('restore_trashed_folders', { uids: [uidNorm] }).catch(() => ({}));
    await Promise.allSettled([fetchAdminApplicationsAsync(), fetchAdminResultsAsync()]);
    return { ok: true, uid: uidNorm, restoredRegistrations: restoredCount, data: dataObj };
  }

  async function recoverOrphanRegistrationToDbAsync(appRecord) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) {
      return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };
    }
    if (!appRecord || !appRecord.uid) {
      return { ok: false, error: 'Missing UID for recovery.' };
    }
    const nowIso = new Date().toISOString();
    const nowIst = formatNowIst();
    const existingApps = getApplications() || [];
    const maxOrder = existingApps.reduce((mx, a) => Math.max(mx, Number((a && a.registrationOrder) || 0)), 0);
    const stampedEvents = (Array.isArray(appRecord.selectedEvents) ? appRecord.selectedEvents : []).map((ev) => Object.assign({}, ev, {
      batchIndex: Number((ev && ev.batchIndex) || 1),
      batchDateIso: nowIso,
      batchDateLabel: nowIst
    }));
    const freshRecord = Object.assign({}, appRecord, {
      registrationOrder: maxOrder + 1,
      createdAt: nowIso,
      paymentTimestamp: appRecord.paymentTimestamp || nowIst,
      paymentProofUploadedAt: nowIst,
      selectedEvents: stampedEvents
    });
    const upsertRes = await syncRegistrationToSupabase(freshRecord);
    if (!upsertRes || !upsertRes.ok) {
      return { ok: false, error: (upsertRes && upsertRes.error) || 'Failed to recover registration into Supabase.' };
    }
    if (freshRecord.paymentStatus === 'verified' || freshRecord.status === 'approved' || freshRecord.status === 'flagged') {
      await updateAdminApplicationAsync(freshRecord.uid, {
        paymentStatus: freshRecord.paymentStatus || 'pending_verification',
        paymentVerifiedAt: freshRecord.paymentVerifiedAt || '',
        paymentVerifiedBy: freshRecord.paymentVerifiedBy || '',
        status: freshRecord.status || 'pending',
        relayWindow: freshRecord.relayWindow || 'Tentative'
      }).catch(() => ({}));
    }
    await fetchAdminApplicationsAsync();
    return { ok: true, uid: String(freshRecord.uid).trim().toUpperCase() };
  }

  async function deleteAdminApplicationAsync(uid) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };
    const uidNorm = String(uid || '').trim().toUpperCase();
    const res = await supabaseRpc('admin_delete_registration', {
      p_admin_id: admin.adminId || admin.username,
      p_password: admin._authPass,
      p_uid: uidNorm
    });
    if (res && res.ok) {
      clearLocalUndoBackup();
      deleteApplication(uidNorm);
      await clearRegistrationDocBlobsLocally(uidNorm);
      let driveRes = await callAdminDriveSyncAction('trash_participant_folder', { uid: uidNorm }).catch(() => ({ ok: false }));
      if (driveRes && !driveRes.ok && !driveRes.skippedLocal) {
        await new Promise((r) => setTimeout(r, 600));
        driveRes = await callAdminDriveSyncAction('trash_participant_folder', { uid: uidNorm }).catch(() => ({ ok: false }));
      }
      return {
        ok: true,
        uid: uidNorm,
        driveTrashedCount: (driveRes && driveRes.data && driveRes.data.updatedCount) || 0,
        driveSyncOk: Boolean(driveRes && (driveRes.ok || driveRes.skippedLocal)),
        driveError: (driveRes && !driveRes.ok && !driveRes.skippedLocal) ? (driveRes.error || 'Could not trash Drive folder') : ''
      };
    }
    return { ok: false, error: (res && res.error) || 'Failed to delete registration from Supabase database.' };
  }

  async function clearAllPaymentProofsIndexedDb() {
    try {
      const db = await openLocalFilesDb();
      await new Promise((resolve) => {
        const tx = db.transaction('paymentProofs', 'readwrite');
        tx.objectStore('paymentProofs').clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) { }
    memoryProofCache.clear();
  }

  function clearAllLocalApplicationsState() {
    const modeKeep = getRegistrationMode();
    try {
      const nextClean = Object.assign(deepClone(DEFAULT_STATE), { registrationOverride: modeKeep });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextClean));
    } catch (e) {
      updateState((s) => {
        s.uid = '';
        s.preferredGroup = '';
        s.athlete = deepClone(EMPTY_ATHLETE);
        s.selectedEvents = [];
        s.applications = [];
        s.users = [];
        s.notifications = [];
        s._remoteAadhaarApps = {};
        s._remoteAadhaarUidMap = {};
        s._remoteTakenUids = [];
        s._deletedUids = [];
        s._returningBaseApp = null;
        s.resultsPublication = { released: false, releasedAt: '', entries: [] };
        s.payment = deepClone(DEFAULT_STATE.payment);
        s.allotment = deepClone(DEFAULT_STATE.allotment);
      });
    }
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (e) { }
    memoryProofCache.clear();
  }

  async function deleteAllAdminApplicationsAsync() {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };

    const adminId = admin.adminId || admin.username;
    const pass = admin._authPass;

    let res = await supabaseRpc('admin_delete_all_registrations', {
      p_admin_id: adminId,
      p_password: pass
    });

    // Compatibility fallback if SQL schema in Supabase does not yet include admin_delete_all_registrations
    const isMissingFn = !res.ok && (res.status === 404 || /Could not find the function/i.test(res.error || ''));
    if (isMissingFn) {
      const listRes = await supabaseRpc('admin_list_registrations', {
        p_admin_id: adminId,
        p_password: pass
      });
      if (!listRes.ok) {
        return { ok: false, error: listRes.error || 'Could not fetch live database rows to delete.' };
      }
      const remoteUids = Array.from(new Set((Array.isArray(listRes.data) ? listRes.data : [])
        .map((r) => String((r && r.uid) || '').trim().toUpperCase())
        .filter(Boolean)));
      const delResults = await Promise.all(remoteUids.map((u) => supabaseRpc('admin_delete_registration', {
        p_admin_id: adminId,
        p_password: pass,
        p_uid: u
      })));
      const failedDel = delResults.find((r) => !r || !r.ok);
      if (failedDel) {
        return { ok: false, error: failedDel.error || 'Failed to delete one or more registrations from database.' };
      }
      const resList = await supabaseRpc('admin_list_results', {
        p_admin_id: adminId,
        p_password: pass
      });
      const entries = (resList.ok && Array.isArray(resList.data) && resList.data[0] && Array.isArray(resList.data[0].entries))
        ? resList.data[0].entries
        : [];
      await Promise.all(entries.map((ent) => ent && ent.id ? supabaseRpc('admin_delete_result', {
        p_admin_id: adminId,
        p_password: pass,
        p_entry_id: ent.id
      }) : Promise.resolve({ ok: true })));
      res = { ok: true, data: { deleted_registrations: remoteUids.length, deleted_results: entries.length }, fallbackUsed: true };
    }

    if (!res.ok) {
      return { ok: false, error: res.error || 'Failed to delete all database records.' };
    }

    // Verify in live Supabase that 0 registration rows remain; clean up any stragglers individually if needed
    let remainingUids = await fetchTakenUidsFromSupabase().catch(() => []);
    if (Array.isArray(remainingUids) && remainingUids.length > 0) {
      await Promise.all(remainingUids.map((u) => supabaseRpc('admin_delete_registration', {
        p_admin_id: adminId,
        p_password: pass,
        p_uid: u
      }).catch(() => null)));
      remainingUids = await fetchTakenUidsFromSupabase().catch(() => remainingUids);
      if (Array.isArray(remainingUids) && remainingUids.length > 0) {
        return {
          ok: false,
          remainingCount: remainingUids.length,
          error: `${remainingUids.length} registration(s) could not be deleted from Supabase. Run the latest supabase/schema.sql in Supabase SQL Editor and retry.`
        };
      }
    }

    clearLocalUndoBackup();
    clearAllLocalApplicationsState();
    await clearAllPaymentProofsIndexedDb();
    const driveRes = await callAdminDriveSyncAction('trash_all_participant_folders', {}).catch(() => ({ ok: false }));
    return {
      ok: true,
      deletedRegistrations: (res.data && res.data.deleted_registrations) || 0,
      deletedResults: (res.data && res.data.deleted_results) || 0,
      snapshotId: (res.data && res.data.snapshot_id) || null,
      fallbackUsed: Boolean(res.fallbackUsed),
      driveTrashedCount: (driveRes && driveRes.data && driveRes.data.updatedCount) || 0
    };
  }

  async function deleteAdminApplicationsByGenderAsync(targetGender) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };

    const rawG = String(targetGender || '').trim().toLowerCase();
    const normGender = (rawG === 'male' || rawG === 'men' || rawG === 'm')
      ? 'Male'
      : ((rawG === 'female' || rawG === 'women' || rawG === 'f') ? 'Female' : '');
    if (!normGender) {
      return { ok: false, error: 'Please choose Male or Female to delete.' };
    }

    const adminId = admin.adminId || admin.username;
    const pass = admin._authPass;
    let deletedUids = [];
    let deletedRegs = 0;
    let deletedRes = 0;
    let fallbackUsed = false;

    const rpcRes = await supabaseRpc('admin_delete_registrations_by_gender', {
      p_admin_id: adminId,
      p_password: pass,
      p_gender: normGender
    });

    const isMissingFn = !rpcRes.ok && (rpcRes.status === 404 || /Could not find the function/i.test(rpcRes.error || ''));
    if (isMissingFn) {
      fallbackUsed = true;
      const listRes = await supabaseRpc('admin_list_registrations', {
        p_admin_id: adminId,
        p_password: pass
      });
      if (!listRes.ok) {
        return { ok: false, error: listRes.error || 'Could not fetch live database rows to delete.' };
      }
      const targetRows = (Array.isArray(listRes.data) ? listRes.data : []).filter(
        (r) => String((r && r.gender) || '').trim().toLowerCase() === normGender.toLowerCase()
      );
      deletedUids = Array.from(new Set(targetRows.map((r) => String((r && r.uid) || '').trim().toUpperCase()).filter(Boolean)));
      for (let i = 0; i < deletedUids.length; i += 5) {
        const chunk = deletedUids.slice(i, i + 5);
        const resChunk = await Promise.all(chunk.map((u) => supabaseRpc('admin_delete_registration', {
          p_admin_id: adminId,
          p_password: pass,
          p_uid: u
        })));
        const bad = resChunk.find((r) => !r || !r.ok);
        if (bad) {
          return { ok: false, error: bad.error || `Failed to delete ${normGender} records from database.` };
        }
      }
      deletedRegs = deletedUids.length;
    } else if (!rpcRes.ok) {
      return { ok: false, error: rpcRes.error || `Failed to delete ${normGender} records from database.` };
    } else {
      const d = rpcRes.data || {};
      deletedRegs = Number(d.deleted_registrations || 0);
      deletedRes = Number(d.deleted_results || 0);
      deletedUids = Array.isArray(d.deleted_uids)
        ? d.deleted_uids.map((u) => String(u || '').trim().toUpperCase()).filter(Boolean)
        : [];
    }

    clearLocalUndoBackup();
    for (const u of deletedUids) {
      deleteApplication(u);
      await clearRegistrationDocBlobsLocally(u);
    }

    let driveRes = { ok: true, updatedCount: 0, skippedLocal: true };
    if (deletedUids.length > 0) {
      driveRes = await callAdminDriveSyncAction('trash_participant_folder', { uids: deletedUids }).catch(() => ({ ok: false }));
    }

    await Promise.allSettled([fetchAdminApplicationsAsync(), fetchAdminResultsAsync()]);

    return {
      ok: true,
      gender: normGender,
      deletedRegistrations: deletedRegs,
      deletedResults: deletedRes,
      deletedUids,
      fallbackUsed,
      driveTrashedCount: (driveRes && driveRes.data && driveRes.data.updatedCount) || 0,
      driveSyncOk: Boolean(driveRes && (driveRes.ok || driveRes.skippedLocal))
    };
  }

  async function getDeletedBackupStatusAsync() {
    const admin = requireAdminAuth();
    clearLocalUndoBackup();
    if (admin && admin._authPass) {
      const rpcRes = await supabaseRpc('admin_get_latest_deleted_snapshot', {
        p_admin_id: admin.adminId || admin.username,
        p_password: admin._authPass
      });
      if (rpcRes.ok && rpcRes.data && rpcRes.data.has_snapshot) {
        return {
          ok: true,
          hasBackup: true,
          source: 'supabase',
          snapshotId: rpcRes.data.snapshot_id || null,
          kind: rpcRes.data.snapshot_kind || 'delete_all',
          count: Number(rpcRes.data.registrations_count || 0),
          resultsCount: Number(rpcRes.data.results_count || 0),
          createdAt: rpcRes.data.created_at || ''
        };
      }
    }
    return { ok: true, hasBackup: false, count: 0, resultsCount: 0 };
  }

  async function restoreDeletedBackupAsync() {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };

    const adminId = admin.adminId || admin.username;
    const pass = admin._authPass;

    // Cloud snapshot restore from Supabase only
    const rpcRes = await supabaseRpc('admin_restore_deleted_snapshot', {
      p_admin_id: adminId,
      p_password: pass,
      p_snapshot_id: null
    });
    if (rpcRes.ok && rpcRes.data && rpcRes.data.ok) {
      clearLocalUndoBackup();
      updateState((s) => { s._deletedUids = []; });
      await Promise.allSettled([fetchAdminApplicationsAsync(), fetchAdminResultsAsync()]);
      const restoredUids = (getApplications() || []).map((a) => String(a && a.uid || '').trim().toUpperCase()).filter(Boolean);
      if (restoredUids.length > 0) {
        await callAdminDriveSyncAction('restore_trashed_folders', { uids: restoredUids }).catch(() => ({}));
      }
      return {
        ok: true,
        source: 'supabase',
        restoredRegistrations: Number(rpcRes.data.restored_registrations || 0),
        restoredResults: Number(rpcRes.data.restored_results || 0)
      };
    }

    return { ok: false, error: (rpcRes && rpcRes.error) || 'No Supabase deleted snapshot found to retrieve.' };
  }

  async function fetchPublicResultsAsync() {
    const settingsRes = await supabaseSelect('results_settings?select=released,released_at&limit=1');
    if (!settingsRes.ok || !Array.isArray(settingsRes.data) || settingsRes.data.length === 0) {
      return { released: false, releasedAt: '', entries: [] };
    }
    const cfg = settingsRes.data[0];
    if (!cfg.released) {
      updateState((s) => {
        s.resultsPublication = { released: false, releasedAt: '', entries: (s.resultsPublication && s.resultsPublication.entries) || [] };
      });
      return { released: false, releasedAt: '', entries: [] };
    }
    const entriesRes = await supabaseSelect('result_entries?select=*&order=category_code.asc,position.asc');
    const localApps = getApplications();
    const mappedEntries = (entriesRes.ok && Array.isArray(entriesRes.data) ? entriesRes.data : [])
      .filter((r) => [1, 2, 3].includes(Number(r.position)))
      .map((r) => {
        const pos = Number(r.position);
        const app = localApps.find((a) => String(a.uid || '').toUpperCase() === String(r.uid || '').toUpperCase());
        return {
          id: r.id,
          categoryCode: r.category_code,
          categoryLabel: r.category_label,
          weaponLabel: r.weapon_label,
          uid: r.uid,
          name: r.name,
          club: (app && app.club) || r.club || 'Unspecified Club',
          photoDataUrl: (app && app.docs && app.docs.photo && app.docs.photo.dataUrl) || r.photo_data_url || '',
          position: pos,
          points: PRIZE_POINTS[pos],
          score: r.score || '',
          updatedAt: r.updated_at || ''
        };
      });
    updateState((s) => {
      s.resultsPublication = {
        released: true,
        releasedAt: cfg.released_at || '',
        entries: mappedEntries
      };
    });
    return { released: true, releasedAt: cfg.released_at || '', entries: mappedEntries };
  }

  async function fetchAdminResultsAsync() {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) return getResultsState(false);
    const res = await supabaseRpc('admin_list_results', {
      p_admin_id: admin.adminId || admin.username,
      p_password: admin._authPass
    });
    if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) {
      return { released: false, releasedAt: '', entries: [] };
    }
    const row = res.data[0];
    const localApps = getApplications();
    const entries = (Array.isArray(row.entries) ? row.entries : [])
      .filter((r) => [1, 2, 3].includes(Number(r.position)))
      .map((r) => {
        const pos = Number(r.position);
        const app = localApps.find((a) => String(a.uid || '').toUpperCase() === String(r.uid || '').toUpperCase());
        return {
          id: r.id,
          category_code: r.category_code,
          categoryCode: r.category_code,
          categoryLabel: r.category_label,
          weaponLabel: r.weapon_label,
          uid: r.uid,
          name: r.name,
          club: (app && app.club) || r.club || 'Unspecified Club',
          photoDataUrl: (app && app.docs && app.docs.photo && app.docs.photo.dataUrl) || r.photo_data_url || '',
          position: pos,
          points: PRIZE_POINTS[pos],
          score: r.score || '',
          updatedAt: r.updated_at || ''
        };
      });
    updateState((s) => {
      s.resultsPublication = {
        released: Boolean(row.released),
        releasedAt: row.released_at || '',
        entries
      };
    });
    return { released: Boolean(row.released), releasedAt: row.released_at || '', entries };
  }

  async function saveAdminResultAsync(payload) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };
    const localRes = saveResultEntry(payload);
    if (!localRes.ok) return localRes;
    const e = localRes.entry;
    const rpcRes = await supabaseRpc('admin_save_result', {
      p_admin_id: admin.adminId || admin.username,
      p_password: admin._authPass,
      p_entry: {
        id: e.id,
        category_code: e.categoryCode,
        category_label: e.categoryLabel,
        weapon_label: e.weaponLabel,
        uid: e.uid,
        name: e.name,
        club: e.club,
        position: e.position,
        points: e.points,
        score: e.score,
        updated_at: e.updatedAt
      }
    });
    if (!rpcRes.ok) return { ok: false, error: rpcRes.error || 'Failed to save result to Supabase.' };
    return localRes;
  }

  async function deleteAdminResultAsync(entryId) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };
    deleteResultEntry(entryId);
    return supabaseRpc('admin_delete_result', {
      p_admin_id: admin.adminId || admin.username,
      p_password: admin._authPass,
      p_entry_id: entryId
    });
  }

  async function setAdminResultsReleasedAsync(isReleased) {
    const admin = requireAdminAuth();
    if (!admin || !admin._authPass) return { ok: false, error: 'Unauthorized: Please sign in as Admin.' };
    const localRes = setResultsReleased(isReleased);
    if (!localRes.ok) return localRes;
    const rpcRes = await supabaseRpc('admin_set_results_released', {
      p_admin_id: admin.adminId || admin.username,
      p_password: admin._authPass,
      p_released: localRes.released,
      p_released_at: localRes.releasedAt
    });
    if (!rpcRes.ok) return { ok: false, error: rpcRes.error || 'Failed to update release status in Supabase.' };
    return localRes;
  }

  function logoutAdmin() {
    const sess = getSession();
    sess.admin = null;
    saveSession(sess);
  }

  function requireParticipantAuth(redirectTarget) {
    const sess = getSession();
    if (!sess.user) {
      const target = redirectTarget || (window.location.pathname.split('/').pop() + window.location.search);
      window.location.replace(`login.html?redirect=${encodeURIComponent(target)}`);
      return null;
    }
    return sess.user;
  }

  function requireAdminAuth() {
    const sess = getSession();
    return sess.admin || null;
  }

  // ---- DB CRUD Operations & Notifications ----
  function getApplications() {
    const apps = getState().applications || [];
    return apps.slice().sort((a, b) => {
      const oa = typeof a.registrationOrder === 'number' ? a.registrationOrder : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.registrationOrder === 'number' ? b.registrationOrder : Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return 0;
    });
  }

  function buildCompetitorCardLoginLink() {
    const base = window.location.origin && window.location.origin !== 'null'
      ? window.location.origin + window.location.pathname.replace(/[^/]*$/, '')
      : '';
    return `${base}login.html?redirect=${encodeURIComponent('user-dashboard.html')}`;
  }

  function dispatchStatusNotification(uid, status) {
    const st = getState();
    const app = st.applications.find((a) => a.uid === uid);
    if (!app) return null;

    const downloadLink = buildCompetitorCardLoginLink();
    const nowStr = new Date().toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
    });

    let subject = '';
    let message = '';
    if (status === 'approved') {
      subject = `Approved! Download Your Competitor Card (${app.uid})`;
      message = `Hello ${app.name}, your MSEC Air Rifle Club registration (${app.uid}) is VERIFIED & APPROVED. You can now download your Competitor Card on the Participant Status page: ${downloadLink}`;
    } else if (status === 'flagged') {
      subject = `Action Required on Your Registration (${app.uid})`;
      message = `Hello ${app.name}, please check your registration status in your User Portal (${downloadLink}) for ${app.uid}.`;
    } else {
      subject = `Application Status Updated (${app.uid})`;
      message = `Hello ${app.name}, your application (${app.uid}) status is currently Pending Review. Check updates in your portal: ${downloadLink}`;
    }

    const entry = {
      id: 'ntf-' + Date.now(),
      uid: app.uid,
      name: app.name,
      email: app.email || 'Not provided',
      phone: app.phone || 'Not provided',
      status,
      subject,
      message,
      link: downloadLink,
      timestamp: nowStr
    };

    updateState((s) => {
      s.notifications = [entry].concat(s.notifications || []);
    });
    return entry;
  }

  function getUserNotifications(uid) {
    return (getState().notifications || []).filter((n) => n.uid === uid);
  }

  function updateApplication(uid, patch) {
    const uidNorm = String(uid || '').trim().toUpperCase();
    return updateState((s) => {
      if (Array.isArray(s._deletedUids)) {
        s._deletedUids = s._deletedUids.filter((u) => String(u || '').trim().toUpperCase() !== uidNorm);
      }
      const idx = s.applications.findIndex((a) => String(a.uid || '').trim().toUpperCase() === uidNorm);
      if (idx >= 0) {
        s.applications[idx] = Object.assign({}, s.applications[idx], patch);
      } else {
        const nextOrder = s.applications.reduce((mx, a) => Math.max(mx, Number(a.registrationOrder || 0)), 0) + 1;
        s.applications.push(Object.assign({ uid: uidNorm || uid, registrationOrder: nextOrder }, patch));
      }
      if (String(s.uid || '').trim().toUpperCase() === uidNorm) {
        if (patch.name) s.athlete.name = patch.name;
        if (patch.gender) s.athlete.gender = patch.gender;
        if (patch.phone) s.athlete.phone = patch.phone;
        if (patch.whatsapp) s.athlete.whatsapp = patch.whatsapp;
        if (patch.dobIso) s.athlete.dob = patch.dobIso;
        if (patch.club) s.athlete.clubName = patch.club;
        if (patch.assocName) s.athlete.assocName = patch.assocName;
        if (patch.coachName) s.athlete.coachName = patch.coachName;
        if (patch.motherName) s.athlete.motherName = patch.motherName;
        if (patch.fatherName) s.athlete.fatherName = patch.fatherName;
        if (patch.placeOfBirth) s.athlete.placeOfBirth = patch.placeOfBirth;
        if (patch.nraiId !== undefined) s.athlete.nraiId = patch.nraiId;
        if (patch.aadhaarNumber !== undefined) s.athlete.aadhaarNumber = patch.aadhaarNumber;
        if (patch.lunchRequired !== undefined) s.athlete.lunchRequired = Boolean(patch.lunchRequired);
        if (patch.lunchCount !== undefined) s.athlete.lunchCount = s.athlete.lunchRequired ? Math.max(1, parseInt(patch.lunchCount, 10) || 1) : 0;
        if (patch.isIssfQualified !== undefined) s.athlete.isIssfQualified = Boolean(patch.isIssfQualified);
        if (patch.address) s.athlete.address = patch.address;
        if (patch.city) s.athlete.city = patch.city;
        if (patch.district !== undefined) s.athlete.district = patch.district;
        if (patch.competitionDistrict !== undefined) s.athlete.competitionDistrict = patch.competitionDistrict;
        if (patch.state) s.athlete.state = patch.state;
        if (patch.pincode) s.athlete.pincode = patch.pincode;
        if (patch.categorySlug) s.athlete.categorySlug = patch.categorySlug;
        if (patch.category) s.athlete.categoryBadge = patch.category;
        if (patch.utr !== undefined) s.payment.utr = patch.utr;
        if (patch.paymentStatus) s.payment.paymentStatus = patch.paymentStatus;
        if (patch.paymentVerifiedAt !== undefined) s.payment.verifiedAt = patch.paymentVerifiedAt;
        if (patch.paymentVerifiedBy !== undefined) s.payment.verifiedBy = patch.paymentVerifiedBy;
        if (patch.paymentRejectionReason !== undefined) s.payment.rejectionReason = patch.paymentRejectionReason;
        if (patch.paymentProofPath !== undefined) s.payment.proofPath = patch.paymentProofPath;
        if (patch.paymentProofName !== undefined) s.payment.proofName = patch.paymentProofName;
        if (patch.paymentProofSize !== undefined) s.payment.proofSize = patch.paymentProofSize;
        if (patch.docs) s.athlete.docs = deepClone(patch.docs);
        if (patch.status) {
          s.payment.status = patch.status === 'flagged' ? 'action' : patch.status;
        }
        if (patch.bay) s.allotment.bay = patch.bay;
        if (patch.relayWindow) s.allotment.relayWindow = patch.relayWindow;
      }
    });
  }

  function normalizeMobile(phone) {
    return String(phone || '').replace(/\D/g, '').slice(-10);
  }

  function lookupApplicationsByAadhaar(aadhaar) {
    const aadhaarNorm = normalizeAadhaar(aadhaar);
    if (aadhaarNorm.length !== 12) {
      return { ok: false, error: 'Please enter a valid 12-digit Aadhaar number.' };
    }
    const apps = getApplications().filter((app) => normalizeAadhaar(app.aadhaarNumber) === aadhaarNorm);
    if (apps.length === 0) {
      return { ok: false, error: 'No participant registration found for this Aadhaar number.' };
    }
    return { ok: true, aadhaar: aadhaarNorm, applications: apps };
  }

  function classifyEventWeaponType(ev) {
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
    if (grp === 'A' || text.includes('open sight') || /^OSAR(?:\d+|$)/.test(code) || /^NOR(?:\d+|$)/.test(code)) return 'open';
    if (grp === 'B' || grp === 'SB' || text.includes('peep sight') || text.includes('air rifle') || /^PSAR(?:\d+|$)/.test(code) || /^NPR(?:\d+|$)/.test(code)) return 'peep';
    if (grp === 'C' || grp === 'SC' || text.includes('pistol') || /^AP(?:\d+|$)/.test(code) || /^NP(?:\d+|$)/.test(code)) return 'pistol';
    return null;
  }

  function getAdminDashboardStats(applications) {
    const apps = Array.isArray(applications) ? applications : getApplications();
    const uniqueUids = new Set();
    const distinctParticipants = new Set();
    const openParticipants = new Set();
    const peepParticipants = new Set();
    const pistolParticipants = new Set();
    const distinctClubs = new Set();

    let pendingCount = 0;
    let approvedCount = 0;
    let flaggedCount = 0;
    let totalFee = 0;
    let lunchYesParticipants = 0;
    let lunchNoParticipants = 0;
    let totalLunchesRequired = 0;

    apps.forEach((app) => {
      if (!app) return;
      if (app.uid) uniqueUids.add(String(app.uid).trim().toUpperCase());
      const aadhaarKey = normalizeAadhaar(app.aadhaarNumber) || String(app.uid || '').trim().toUpperCase();
      if (aadhaarKey) distinctParticipants.add(aadhaarKey);

      if (app.lunchRequired) {
        lunchYesParticipants++;
        const lc = parseInt(app.lunchCount, 10);
        totalLunchesRequired += (lc > 0 ? lc : 1);
      } else {
        lunchNoParticipants++;
      }

      const clubNorm = String(app.club || '').trim().toLowerCase();
      if (clubNorm && clubNorm !== 'pending' && clubNorm !== 'n/a') {
        distinctClubs.add(clubNorm);
      }

      const evs = Array.isArray(app.selectedEvents) && app.selectedEvents.length
        ? app.selectedEvents
        : String(app.disciplines || '').split(/[•,]/).map((c) => ({ code: c.trim() })).filter((x) => x.code);

      evs.forEach((ev) => {
        const wType = classifyEventWeaponType(ev);
        if (wType === 'open' && aadhaarKey) openParticipants.add(aadhaarKey);
        else if (wType === 'peep' && aadhaarKey) peepParticipants.add(aadhaarKey);
        else if (wType === 'pistol' && aadhaarKey) pistolParticipants.add(aadhaarKey);
      });

      const docEval = evaluateDocumentVerification(app);
      if (app.status === 'approved' && docEval.canGenerateCards) approvedCount++;
      else if (app.status === 'flagged' || docEval.hasRejected) flaggedCount++;
      else pendingCount++;

      const regBatches = getRegistrationPaymentBatches(app);
      totalFee += regBatches.length > 0
        ? regBatches.reduce((sum, b) => sum + Number(b.amount || 0), 0)
        : Number(app.amount || 0);
    });

    return {
      totalRegistrations: uniqueUids.size || apps.length,
      totalParticipants: distinctParticipants.size,
      openSightParticipants: openParticipants.size,
      peepSightParticipants: peepParticipants.size,
      pistolParticipants: pistolParticipants.size,
      totalClubs: distinctClubs.size,
      pendingCount,
      approvedCount,
      flaggedCount,
      totalFee,
      lunchYesParticipants,
      lunchNoParticipants,
      totalLunchesRequired
    };
  }

  function classifyEventGender(ev, app) {
    const text = `${(ev && ev.title) || ''} ${(ev && ev.shortTitle) || ''} ${(ev && ev.categoryLabel) || ''} ${(ev && ev.categoryName) || ''}`;
    if (/\bwomen\b/i.test(text) || /\bfemale\b/i.test(text)) return 'women';
    if (/\bmen\b/i.test(text) || /\bmale\b/i.test(text)) return 'men';
    const g = String((app && app.gender) || '').trim().toLowerCase();
    if (g === 'female') return 'women';
    if (g === 'male') return 'men';
    return null;
  }

  function getAppEventsList(app) {
    if (!app) return [];
    if (Array.isArray(app.selectedEvents) && app.selectedEvents.length) {
      return app.selectedEvents;
    }
    return String(app.disciplines || '')
      .split(/[•,]/)
      .map((c) => c.trim())
      .filter((c) => c && c !== 'Pending')
      .map((code) => ({ code, title: app.disciplineDesc || '' }));
  }

  function appMatchesNrIssfFilter(app, nrIssfFilter) {
    const target = String(nrIssfFilter || 'all').trim().toUpperCase();
    if (!target || target === 'ALL') return true;
    const evs = getAppEventsList(app);
    if (evs.length === 0) {
      return target === 'ISSF' ? Boolean(app && app.isIssfQualified) : !Boolean(app && app.isIssfQualified);
    }
    return evs.some((ev) => classifyEventCategoryType(ev) === target);
  }

  function appMatchesReportFilter(app, filterKey, clubFilter, nrIssfFilter) {
    if (!app) return false;
    if (nrIssfFilter && String(nrIssfFilter).toLowerCase() !== 'all' && !appMatchesNrIssfFilter(app, nrIssfFilter)) {
      return false;
    }
    if (!filterKey || filterKey === 'overall') return true;
    if (filterKey === 'club_wise') {
      if (!clubFilter || clubFilter === '__ALL__') return true;
      return String(app.club || '').trim().toLowerCase() === String(clubFilter).trim().toLowerCase();
    }

    const evs = getAppEventsList(app);
    const targetType = (nrIssfFilter && String(nrIssfFilter).toLowerCase() !== 'all')
      ? String(nrIssfFilter).trim().toUpperCase()
      : '';
    return evs.some((ev) => {
      if (targetType && classifyEventCategoryType(ev) !== targetType) return false;
      const wType = classifyEventWeaponType(ev);
      const gType = classifyEventGender(ev, app);
      if (filterKey === 'open_men') return wType === 'open' && gType === 'men';
      if (filterKey === 'open_women') return wType === 'open' && gType === 'women';
      if (filterKey === 'peep_men') return wType === 'peep' && gType === 'men';
      if (filterKey === 'peep_women') return wType === 'peep' && gType === 'women';
      if (filterKey === 'pistol_men') return wType === 'pistol' && gType === 'men';
      if (filterKey === 'pistol_women') return wType === 'pistol' && gType === 'women';
      return false;
    });
  }

  function deduplicateParticipantsFromApps(apps) {
    const map = new Map();
    (apps || []).forEach((app) => {
      const aadhaarClean = normalizeAadhaar(app.aadhaarNumber);
      const key = aadhaarClean || String(app.uid || '').trim().toUpperCase();
      if (!key) return;
      const appPhone = String(app.phone || '').trim();
      const appWhatsapp = String(app.whatsapp || app.phone || '').trim();
      const appClub = String(app.club || '').trim();
      const latestTs = getLatestSubmissionTimestamp(app);
      const appCreatedAt = latestTs.isoOrRaw || app.createdAt || app.paymentProofUploadedAt || app.paymentTimestamp || '';
      if (!map.has(key)) {
        map.set(key, {
          name: String(app.name || 'Participant').trim().toUpperCase(),
          aadhaar: aadhaarClean || String(app.aadhaarNumber || 'Not Provided'),
          uid: app.uid || '',
          phone: appPhone || appWhatsapp || 'Not Provided',
          whatsapp: appWhatsapp || appPhone || 'Not Provided',
          club: appClub && appClub !== 'Pending' ? appClub : 'Not Provided',
          compDistrict: app.competitionDistrict || app.district || '',
          status: app.status || 'pending',
          createdAt: appCreatedAt,
          _latestEpoch: latestTs.epoch || 0,
          categories: [],
          _catSeen: new Set()
        });
      }
      const entry = map.get(key);
      if ((!entry.phone || entry.phone === 'Not Provided') && (appPhone || appWhatsapp)) entry.phone = appPhone || appWhatsapp;
      if (((!entry.whatsapp || entry.whatsapp === 'Not Provided') && appWhatsapp) || (app.whatsapp && String(app.whatsapp).trim())) {
        entry.whatsapp = String(app.whatsapp || appWhatsapp).trim();
      }
      if ((!entry.club || entry.club === 'Not Provided') && appClub && appClub !== 'Pending') entry.club = appClub;
      if ((latestTs.epoch > (entry._latestEpoch || 0)) || (!entry.createdAt && appCreatedAt)) {
        entry.createdAt = appCreatedAt;
        entry._latestEpoch = latestTs.epoch || 0;
      }
      getParticipantCategories(app).forEach((cat) => {
        const cKey = String(cat.code || cat.category || '').trim().toUpperCase();
        if (!cKey || entry._catSeen.has(cKey)) return;
        entry._catSeen.add(cKey);
        entry.categories.push(cat);
      });
    });
    return Array.from(map.values()).map((entry) => {
      const cats = entry.categories;
      const codes = cats.map((c) => c.code).filter(Boolean);
      const lines = cats.map((c) => (c.code ? `${c.code} — ${c.category}` : c.category));
      return {
        name: entry.name,
        aadhaar: entry.aadhaar,
        uid: entry.uid,
        phone: entry.phone,
        whatsapp: entry.whatsapp,
        club: entry.club,
        compDistrict: entry.compDistrict,
        status: entry.status,
        createdAt: entry.createdAt,
        categories: cats,
        categoryCount: cats.length,
        categoryCodesText: codes.join(', '),
        categoryDetailsText: lines.join('\n')
      };
    });
  }

  function getFilteredParticipantsForReport(filterKey, clubFilter, nrIssfFilter) {
    const apps = getApplications();
    const matchedApps = apps.filter((app) => appMatchesReportFilter(app, filterKey, clubFilter, nrIssfFilter));
    const participants = deduplicateParticipantsFromApps(matchedApps);

    const titles = {
      overall: 'Overall Participants List',
      open_men: 'Open Sight Rifle — Men Participants',
      open_women: 'Open Sight Rifle — Women Participants',
      peep_men: 'Peep Sight Rifle — Men Participants',
      peep_women: 'Peep Sight Rifle — Women Participants',
      pistol_men: '10M Air Pistol — Men Participants',
      pistol_women: '10M Air Pistol — Women Participants',
      club_wise: clubFilter && clubFilter !== '__ALL__'
        ? `Club Wise Participants — ${clubFilter}`
        : 'Club Wise Participants (All Clubs)'
    };
    const baseTitle = titles[filterKey] || 'Participants List';
    const typeTag = nrIssfFilter && String(nrIssfFilter).toLowerCase() !== 'all'
      ? ` (${String(nrIssfFilter).toUpperCase()} Only)`
      : '';

    return {
      filterKey: filterKey || 'overall',
      title: `${baseTitle}${typeTag}`,
      applications: matchedApps,
      participants
    };
  }

  function getClubWiseParticipantsBreakdown() {
    const apps = getApplications();
    const clubMap = new Map();
    apps.forEach((app) => {
      const rawClub = String(app.club || '').trim();
      const clubLabel = rawClub && rawClub !== 'Pending' ? rawClub : 'Unspecified Club';
      const key = clubLabel.toLowerCase();
      if (!clubMap.has(key)) {
        clubMap.set(key, { club: clubLabel, applications: [] });
      }
      clubMap.get(key).applications.push(app);
    });
    return Array.from(clubMap.values())
      .map((entry) => ({
        club: entry.club,
        applications: entry.applications,
        participants: deduplicateParticipantsFromApps(entry.applications)
      }))
      .sort((a, b) => a.club.localeCompare(b.club));
  }

  // ---- Result Publication & Overall Club Leaderboard (Admin Controlled) ----
  const PRIZE_POINTS = { 1: 10, 2: 7, 3: 4 };

  function getPrizePoints(position) {
    return PRIZE_POINTS[Number(position)] || 0;
  }

  function getPrizeLabel(position) {
    const pos = Number(position);
    if (pos === 1) return '1st Prize';
    if (pos === 2) return '2nd Prize';
    if (pos === 3) return '3rd Prize';
    return `${pos}th Prize`;
  }
  function getAllCompetitionCategories() {
    const list = [];
    const orderedBrackets = AGE_BRACKETS.slice().sort(
      (a, b) => (BROCHURE_CODE_ORDER[a.slug] || 99) - (BROCHURE_CODE_ORDER[b.slug] || 99)
    );
    WEAPON_GROUPS.forEach((wg) => {
      ['Male', 'Female'].forEach((gender) => {
        const suffix = gender === 'Female' ? 'Women' : 'Men';
        orderedBrackets.forEach((b) => {
          const code = getBrochureEventCode(wg, b.slug, gender);
          const bracketLabel = b.slug === 'senior' ? suffix : `${b.circularLabel} - ${suffix}`;
          list.push({
            code,
            group: wg.group,
            categoryType: wg.categoryType,
            weaponType: wg.weaponType,
            weaponLabel: wg.label,
            gender,
            bracketLabel,
            title: `${wg.label} — ${bracketLabel}`,
            label: `${wg.label} — ${bracketLabel} (${code})`,
            shortLabel: `${wg.shortPrefix} ${bracketLabel}`
          });
        });
      });
    });
    return list;
  }

  function lookupParticipantByUid(uid) {
    const uidNorm = String(uid || '').trim().toUpperCase();
    if (!uidNorm) return null;
    const app = getApplications().find((a) => String(a.uid || '').trim().toUpperCase() === uidNorm);
    if (!app) return null;
    const docs = app.docs || {};
    return {
      uid: app.uid,
      name: String(app.name || 'Participant').trim().toUpperCase(),
      club: String(app.club || 'Unspecified Club').trim(),
      gender: app.gender || '',
      category: app.category || '',
      aadhaarNumber: app.aadhaarNumber || '',
      photoDataUrl: (docs.photo && docs.photo.dataUrl) || ''
    };
  }

  function getResultsState(onlyIfReleased) {
    const st = getState();
    const pub = st.resultsPublication || { released: false, releasedAt: '', entries: [] };
    const entries = Array.isArray(pub.entries) ? pub.entries : [];
    if (onlyIfReleased && !pub.released) {
      return { released: false, releasedAt: '', entries: [] };
    }
    return {
      released: Boolean(pub.released),
      releasedAt: pub.releasedAt || '',
      entries: deepClone(entries)
    };
  }

  function saveResultEntry(payload) {
    if (!requireAdminAuth()) {
      return { ok: false, error: 'Unauthorized: Only Admin can publish or update results.' };
    }
    const p = payload || {};
    const catCode = String(p.categoryCode || '').trim();
    const catLabel = String(p.categoryLabel || '').trim();
    const weaponLabel = String(p.weaponLabel || '').trim();
    let uidNorm = String(p.uid || '').trim().toUpperCase();
    const enteredName = String(p.name || '').trim().toUpperCase();
    const enteredClub = String(p.club || '').trim();
    const position = parseInt(p.position || '0', 10);
    const score = String(p.score || '').trim();

    if (!catCode || !catLabel) {
      return { ok: false, error: 'Please select a competition category.' };
    }
    if (!uidNorm && !enteredName) {
      return { ok: false, error: 'Please enter a Participant Name or UID.' };
    }
    if (![1, 2, 3].includes(position)) {
      return { ok: false, error: 'Invalid prize position. Please select 1st Prize, 2nd Prize, or 3rd Prize.' };
    }

    const points = PRIZE_POINTS[position];
    let participant = uidNorm ? lookupParticipantByUid(uidNorm) : null;
    if (!participant && !uidNorm && enteredName) {
      const nameMatches = getApplications().filter((a) => String((a && a.name) || '').trim().toUpperCase() === enteredName);
      if (nameMatches.length === 1) {
        participant = lookupParticipantByUid(nameMatches[0].uid);
        if (participant) uidNorm = String(participant.uid || '').trim().toUpperCase();
      }
    }
    if (!participant && !enteredName) {
      return { ok: false, error: `No registered participant found with UID "${uidNorm}". Please enter Participant Name.` };
    }
    const finalUid = (participant && participant.uid) || uidNorm || (`MANUAL-${Date.now().toString(36).toUpperCase()}`);
    const finalName = enteredName || (participant && participant.name) || 'PARTICIPANT';
    const finalClub = enteredClub || (participant && participant.club) || 'Unspecified Club';

    const st = getState();
    const existingList = (st.resultsPublication && Array.isArray(st.resultsPublication.entries))
      ? st.resultsPublication.entries
      : [];
    const duplicateEntry = existingList.find((e) =>
      String(e.categoryCode || '').trim().toUpperCase() === catCode.toUpperCase() &&
      String(e.uid || '').trim().toUpperCase() === finalUid.toUpperCase() &&
      (!p.id || e.id !== p.id)
    );
    if (duplicateEntry) {
      return { ok: false, error: `Participant ${finalName} (${finalUid}) already has ${getPrizeLabel(duplicateEntry.position)} assigned in ${catCode}.` };
    }

    const nowLabel = new Date().toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
    });

    let savedEntry = null;
    updateState((s) => {
      if (!s.resultsPublication) s.resultsPublication = { released: false, releasedAt: '', entries: [] };
      const list = Array.isArray(s.resultsPublication.entries) ? s.resultsPublication.entries : [];
      const existingIdx = p.id ? list.findIndex((e) => e.id === p.id) : -1;

      savedEntry = {
        id: existingIdx >= 0 ? list[existingIdx].id : ('res-' + Date.now() + '-' + Math.floor(Math.random() * 1000)),
        categoryCode: catCode,
        categoryLabel: catLabel,
        weaponLabel: weaponLabel || catLabel.split('—')[0].trim(),
        uid: finalUid,
        name: finalName,
        club: finalClub,
        photoDataUrl: String(p.photoDataUrl || (participant && participant.photoDataUrl) || '').trim(),
        position,
        points,
        score,
        updatedAt: nowLabel
      };

      if (existingIdx >= 0) list[existingIdx] = savedEntry;
      else list.push(savedEntry);
      s.resultsPublication.entries = list;
    });

    return { ok: true, entry: savedEntry };
  }

  function deleteResultEntry(entryId) {
    if (!requireAdminAuth()) {
      return { ok: false, error: 'Unauthorized: Only Admin can remove results.' };
    }
    updateState((s) => {
      if (!s.resultsPublication) return;
      s.resultsPublication.entries = (s.resultsPublication.entries || []).filter((e) => e.id !== entryId);
    });
    return { ok: true };
  }

  function setResultsReleased(isReleased) {
    if (!requireAdminAuth()) {
      return { ok: false, error: 'Unauthorized: Only Admin can release or unpublish results.' };
    }
    const releasedFlag = Boolean(isReleased);
    const ts = releasedFlag
      ? new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }) + ' IST'
      : '';
    updateState((s) => {
      if (!s.resultsPublication) s.resultsPublication = { released: false, releasedAt: '', entries: [] };
      s.resultsPublication.released = releasedFlag;
      s.resultsPublication.releasedAt = ts;
    });
    return { ok: true, released: releasedFlag, releasedAt: ts };
  }

  const RESULT_PHOTO_MEMORY_CACHE = new Map();

  function getWinnerPhotoSrc(entryOrUid, allowPublicDriveRoute) {
    const uidNorm = String((typeof entryOrUid === 'string' ? entryOrUid : (entryOrUid && entryOrUid.uid)) || '').trim().toUpperCase();
    if (!uidNorm) return '';
    const directUrl = (entryOrUid && typeof entryOrUid === 'object' && entryOrUid.photoDataUrl) ? String(entryOrUid.photoDataUrl) : '';
    if (directUrl) return directUrl;
    if (RESULT_PHOTO_MEMORY_CACHE.has(uidNorm)) {
      return RESULT_PHOTO_MEMORY_CACHE.get(uidNorm) || '';
    }
    const app = getApplications().find((a) => String(a && a.uid || '').trim().toUpperCase() === uidNorm);
    const appPhoto = (app && app.docs && app.docs.photo && app.docs.photo.dataUrl) || '';
    if (appPhoto) {
      RESULT_PHOTO_MEMORY_CACHE.set(uidNorm, appPhoto);
      return appPhoto;
    }
    if (allowPublicDriveRoute && typeof window !== 'undefined' && window.location && window.location.protocol !== 'file:') {
      return `/api/drive/file?mode=winner_photo&uid=${encodeURIComponent(uidNorm)}`;
    }
    return '';
  }

  async function resolveParticipantPhotoDataUrlAsync(app, maxDim = 220) {
    if (!app || !app.uid) return '';
    const uidNorm = String(app.uid || '').trim().toUpperCase();
    const existing = (app.docs && app.docs.photo && app.docs.photo.dataUrl) || RESULT_PHOTO_MEMORY_CACHE.get(uidNorm) || '';
    if (existing) {
      RESULT_PHOTO_MEMORY_CACHE.set(uidNorm, existing);
      return existing;
    }

    let blob = null;
    try {
      const localRec = await getRegistrationDocBlobLocally(uidNorm, 'photo');
      if (localRec && localRec.blob) blob = localRec.blob;
    } catch (e) { }

    if (!blob && requireAdminAuth()) {
      const driveRes = await fetchAdminDriveDocumentBlob({
        uid: uidNorm,
        aadhaar: app.aadhaarNumber || '',
        name: app.name || '',
        docKey: 'photo',
        download: false
      }).catch(() => null);
      if (driveRes && driveRes.ok && driveRes.blob) {
        blob = driveRes.blob;
      }
    }

    if (!blob) return '';
    let dataUrl = '';
    try {
      if (typeof Image !== 'undefined' && typeof document !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
        dataUrl = await new Promise((resolve) => {
          const objUrl = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => {
            try {
              const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
              const w = Math.max(1, Math.round((img.width || maxDim) * scale));
              const h = Math.max(1, Math.round((img.height || maxDim) * scale));
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              if (!ctx) { resolve(''); return; }
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, w, h);
              ctx.drawImage(img, 0, 0, w, h);
              resolve(canvas.toDataURL('image/jpeg', 0.84));
            } catch (err) {
              resolve('');
            } finally {
              URL.revokeObjectURL(objUrl);
            }
          };
          img.onerror = () => {
            URL.revokeObjectURL(objUrl);
            resolve('');
          };
          img.src = objUrl;
        });
      }
    } catch (e) { }
    if (!dataUrl) {
      dataUrl = await blobToDataUrlAsync(blob).catch(() => '');
    }
    if (dataUrl) {
      RESULT_PHOTO_MEMORY_CACHE.set(uidNorm, dataUrl);
      if (app.docs && app.docs.photo) app.docs.photo.dataUrl = dataUrl;
    }
    return dataUrl;
  }

  function resolvePrizeEntryDetails(e, appsMap) {
    const pos = Number(e && e.position);
    if (![1, 2, 3].includes(pos)) return null;
    const uidNorm = String((e && e.uid) || '').trim().toUpperCase();
    const matchedApp = appsMap.get(uidNorm);
    const clubName = String((matchedApp && matchedApp.club) || (e && e.club) || '').trim();
    if (!clubName || clubName === 'Pending') return null;
    const resolvedPhoto = String(
      (e && e.photoDataUrl) ||
      (matchedApp && matchedApp.docs && matchedApp.docs.photo && matchedApp.docs.photo.dataUrl) ||
      RESULT_PHOTO_MEMORY_CACHE.get(uidNorm) ||
      ''
    );
    return Object.assign({}, e, {
      uid: uidNorm,
      name: (matchedApp && matchedApp.name) || (e && e.name) || 'Participant',
      club: clubName,
      photoDataUrl: resolvedPhoto,
      position: pos,
      prizeLabel: getPrizeLabel(pos),
      points: PRIZE_POINTS[pos]
    });
  }

  function getClubLeaderboard(entries) {
    const list = Array.isArray(entries) ? entries : getResultsState(false).entries;
    const appsMap = new Map();
    getApplications().forEach((a) => {
      if (a && a.uid) appsMap.set(String(a.uid).trim().toUpperCase(), a);
    });
    const map = new Map();

    list.forEach((raw) => {
      const e = resolvePrizeEntryDetails(raw, appsMap);
      if (!e || e.points <= 0) return;
      const key = e.club.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          club: e.club,
          totalPoints: 0,
          entryCount: 0,
          firstCount: 0,
          secondCount: 0,
          thirdCount: 0,
          winners: []
        });
      }
      const row = map.get(key);
      row.totalPoints += e.points;
      row.entryCount += 1;
      if (e.position === 1) row.firstCount += 1;
      else if (e.position === 2) row.secondCount += 1;
      else if (e.position === 3) row.thirdCount += 1;
      row.winners.push(e);
    });

    const sorted = Array.from(map.values())
      .filter((c) => c.totalPoints > 0 && c.winners.length > 0)
      .sort((a, b) => {
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
        if (b.firstCount !== a.firstCount) return b.firstCount - a.firstCount;
        if (b.secondCount !== a.secondCount) return b.secondCount - a.secondCount;
        if (b.thirdCount !== a.thirdCount) return b.thirdCount - a.thirdCount;
        return a.club.localeCompare(b.club);
      });

    let lastPoints = null;
    let currentRank = 0;
    sorted.forEach((clubRow, idx) => {
      if (lastPoints === null || clubRow.totalPoints !== lastPoints) {
        currentRank = idx + 1;
        lastPoints = clubRow.totalPoints;
      }
      clubRow.rank = currentRank;
    });

    return {
      allClubs: sorted,
      topThree: sorted.slice(0, 3)
    };
  }

  function getClubPrizeBreakdown(entries) {
    const lb = getClubLeaderboard(entries);
    return lb.allClubs.map((c) => ({
      rank: c.rank,
      club: c.club,
      totalPoints: c.totalPoints,
      entries: c.winners.slice().sort((a, b) => a.position - b.position || String(a.categoryCode || '').localeCompare(String(b.categoryCode || '')))
    }));
  }

  function getCategoryWinnersGrouped(entries) {
    const list = Array.isArray(entries) ? entries : getResultsState(false).entries;
    const appsMap = new Map();
    getApplications().forEach((a) => {
      if (a && a.uid) appsMap.set(String(a.uid).trim().toUpperCase(), a);
    });
    const catMap = new Map();

    list.forEach((raw) => {
      const e = resolvePrizeEntryDetails(raw, appsMap);
      if (!e) return;
      const key = String(e.categoryCode || e.categoryLabel || 'CATEGORY').toUpperCase();
      if (!catMap.has(key)) {
        catMap.set(key, {
          categoryCode: e.categoryCode || '',
          categoryLabel: e.categoryLabel || key,
          weaponLabel: e.weaponLabel || '',
          winners: []
        });
      }
      catMap.get(key).winners.push(e);
    });

    return Array.from(catMap.values()).map((cat) => {
      cat.winners.sort((a, b) => {
        const pa = Number(a.position || 99);
        const pb = Number(b.position || 99);
        if (pa !== pb) return pa - pb;
        return Number(b.points || 0) - Number(a.points || 0);
      });
      return cat;
    });
  }

  function lookupVerifiedApplication(uid, mobile) {
    const uidNorm = String(uid || '').trim().toUpperCase();
    const mobNorm = normalizeMobile(mobile);
    if (!uidNorm || mobNorm.length !== 10) {
      return { ok: false, error: 'Please enter both your UID and 10-digit registered mobile number.' };
    }
    const apps = getApplications();
    const match = apps.find((app) => {
      const appUid = String(app.uid || '').trim().toUpperCase();
      const appMob = normalizeMobile(app.phone);
      return appUid === uidNorm && appMob === mobNorm;
    });
    if (!match) {
      return { ok: false, error: 'UID and registered mobile number do not match any participant record.' };
    }
    return { ok: true, application: match };
  }

  function getDocReviewState(doc, isOptional) {
    const hasName = Boolean(doc && doc.name && doc.name !== 'Not uploaded yet');
    const hasExplicitDecision = Boolean(doc && (doc.reviewStatus === 'approved' || doc.reviewStatus === 'rejected'));
    const isUploaded = Boolean(doc && (doc.size || hasName || hasExplicitDecision));
    if (!isUploaded) {
      return {
        isUploaded: false,
        reviewStatus: isOptional ? 'not_uploaded_optional' : 'missing',
        label: isOptional ? 'Not Uploaded (Optional)' : 'Not Uploaded'
      };
    }
    let rs = doc.reviewStatus;
    if (!rs || rs === 'missing' || (isOptional && rs === 'not_uploaded_optional')) {
      if (doc.status === 'Approved') rs = 'approved';
      else if (doc.status === 'Rejected') rs = 'rejected';
      else rs = 'pending';
    }
    const labelMap = {
      approved: 'Approved',
      rejected: 'Rejected',
      pending: 'Pending Verification'
    };
    return {
      isUploaded: true,
      reviewStatus: rs,
      label: labelMap[rs] || 'Pending Verification'
    };
  }

  function evaluateDocumentVerification(app) {
    const docs = (app && app.docs) || {};
    const photo = getDocReviewState(docs.photo, false);
    const aadhar = getDocReviewState(docs.aadhar, false);
    const optionalCert = getDocReviewState(docs.birthCert, true);

    const missingCompulsory = !photo.isUploaded || !aadhar.isUploaded;
    const hasDocRejected =
      photo.reviewStatus === 'rejected' ||
      aadhar.reviewStatus === 'rejected' ||
      (optionalCert.isUploaded && optionalCert.reviewStatus === 'rejected');
    const hasRejected = hasDocRejected || Boolean(app && app.status === 'flagged');
    const hasPending =
      photo.reviewStatus === 'pending' ||
      aadhar.reviewStatus === 'pending' ||
      (optionalCert.isUploaded && optionalCert.reviewStatus === 'pending');

    const allSubmittedDocsApproved =
      !missingCompulsory &&
      !hasDocRejected &&
      !hasPending &&
      photo.reviewStatus === 'approved' &&
      aadhar.reviewStatus === 'approved' &&
      (!optionalCert.isUploaded || optionalCert.reviewStatus === 'approved');

    const uploadedDocs = [photo, aadhar, optionalCert].filter((d) => d.isUploaded);
    const uploadedCount = uploadedDocs.length;
    const approvedCount = uploadedDocs.filter((d) => d.reviewStatus === 'approved').length;
    const pendingCount = uploadedDocs.filter((d) => d.reviewStatus === 'pending').length;
    const rejectedCount = uploadedDocs.filter((d) => d.reviewStatus === 'rejected').length;

    const isPaymentVerified = getPaymentStatusInfo(app).isVerified;
    const canGenerateCards = Boolean(app && app.status === 'approved' && allSubmittedDocsApproved && isPaymentVerified);

    return {
      photo,
      aadhar,
      optionalCert,
      missingCompulsory,
      hasDocRejected,
      hasRejected,
      hasPending,
      allSubmittedDocsApproved,
      isPaymentVerified,
      canGenerateCards,
      uploadedCount,
      approvedCount,
      pendingCount,
      rejectedCount
    };
  }

  function toIsoDateString(dobStr) {
    const parts = parseCalendarDateParts(dobStr);
    return parts ? parts.iso : '';
  }

  function getParticipantAge(app) {
    if (!app) return 'N/A';
    const iso = toIsoDateString(app.dobIso || app.dob);
    if (iso) {
      const calc = computeAgeAndCategories(iso, app.gender || '');
      if (calc && !calc.error && typeof calc.years === 'number') {
        return `${calc.years} Years`;
      }
    }
    if (app.ageYears !== undefined && app.ageYears !== null && app.ageYears !== '') {
      return `${app.ageYears} Years`;
    }
    return 'N/A';
  }

  function resolveLegacyCategoryFallback(codeNorm, fallbackLabel) {
    const raw = String(fallbackLabel || codeNorm || '').trim();
    const brackets = ['Sub Youth', 'Youth', 'Juniors', '', 'Masters', 'Senior Masters', 'Super Masters'];
    const m = codeNorm.match(/^(PSAR|OSAR|AP)(\d+)$/);
    if (m) {
      const idx = parseInt(m[2], 10);
      const isWomen = idx > 7;
      const bLabel = brackets[(isWomen ? idx - 8 : idx - 1)] || '';
      const genderLabel = isWomen ? 'Women' : 'Men';
      const wLabel = m[1] === 'PSAR' ? '10M Air Rifle Peep Sight (NR)' : (m[1] === 'OSAR' ? '10M Open Sight Air Rifle (NR)' : '10M Air Pistol (NR)');
      return bLabel ? `${wLabel} — ${bLabel} - ${genderLabel}` : `${wLabel} — ${genderLabel}`;
    }
    return raw;
  }

  function getParticipantCategories(app) {
    if (!app) return [];
    const allCats = getAllCompetitionCategories();
    const seen = new Set();
    const list = [];
    const resolveFullCategoryLabel = (code, fallbackLabel) => {
      const codeNorm = String(code || '').trim().toUpperCase();
      const matched = codeNorm ? allCats.find((c) => c.code.toUpperCase() === codeNorm) : null;
      if (matched) {
        return `${matched.weaponLabel} — ${matched.bracketLabel}`;
      }
      return resolveLegacyCategoryFallback(codeNorm, fallbackLabel);
    };
    if (Array.isArray(app.selectedEvents) && app.selectedEvents.length > 0) {
      app.selectedEvents.forEach((ev) => {
        const code = (ev && ev.code) ? String(ev.code).trim().toUpperCase() : '';
        const rawLabel = (ev && (ev.title || ev.shortTitle || ev.code)) ? String(ev.title || ev.shortTitle || ev.code).trim() : '';
        const label = resolveFullCategoryLabel(code, rawLabel);
        const key = code || label.toUpperCase();
        if (label && !seen.has(key)) {
          seen.add(key);
          list.push({
            code,
            category: label
          });
        }
      });
      return list;
    }

    const rawDisc = String(app.disciplines || '').trim();
    if (rawDisc && rawDisc !== 'Pending' && rawDisc !== 'Draft (Events Pending)') {
      rawDisc.split(/[•,]/).map((s) => s.trim()).filter(Boolean).forEach((code) => {
        const key = code.toUpperCase();
        if (!seen.has(key)) {
          seen.add(key);
          const catSuffix = app.category && app.category !== 'Pending' ? ` — ${app.category}` : '';
          list.push({ code: key, category: resolveFullCategoryLabel(key, `${key}${catSuffix}`) });
        }
      });
    }
    return list;
  }

  function getParticipantCardBatches(app) {
    if (!app) return [];
    const allCats = getAllCompetitionCategories();
    const resolveFull = (code, fallbackLabel) => {
      const codeNorm = String(code || '').trim().toUpperCase();
      const matched = codeNorm ? allCats.find((c) => c.code.toUpperCase() === codeNorm) : null;
      if (matched) return `${matched.weaponLabel} — ${matched.bracketLabel}`;
      return resolveLegacyCategoryFallback(codeNorm, fallbackLabel);
    };

    const rawEvents = (Array.isArray(app.selectedEvents) && app.selectedEvents.length > 0)
      ? app.selectedEvents
      : getParticipantCategories(app).map((c) => ({ code: c.code, title: c.category, batchIndex: 1 }));

    const pInfo = getPaymentStatusInfo(app);
    const wm = getBatchWatermarkState(app);
    const appApprovedAndPaid = Boolean(app && app.status === 'approved' && pInfo.isVerified);
    const batchMap = new Map();
    const seenCodes = new Set();
    rawEvents.forEach((ev) => {
      const code = String((ev && ev.code) || '').trim().toUpperCase();
      const rawTitle = (ev && (ev.title || ev.shortTitle || ev.category || ev.code)) || '';
      const category = resolveFull(code, rawTitle);
      const dedupKey = code || category.toUpperCase();
      if (!category || seenCodes.has(dedupKey)) return;
      seenCodes.add(dedupKey);

      const batchIdx = Math.max(1, parseInt((ev && ev.batchIndex) || '1', 10) || 1);
      const evBatchApproved = (ev && typeof ev.batchApproved === 'boolean') ? ev.batchApproved : null;
      if (!batchMap.has(batchIdx)) batchMap.set(batchIdx, []);
      batchMap.get(batchIdx).push({
        code,
        category,
        batchApproved: evBatchApproved,
        fee: Number((ev && ev.fee) || 0),
        batchAmount: Number((ev && ev.batchAmount) || 0),
        batchDateIso: (ev && ev.batchDateIso) || '',
        batchDateLabel: (ev && ev.batchDateLabel) || '',
        batchUtr: (ev && ev.batchUtr) || ''
      });
    });

    const sortedKeys = Array.from(batchMap.keys()).sort((a, b) => a - b);
    const maxBatchKey = sortedKeys.length > 0 ? sortedKeys[sortedKeys.length - 1] : 1;

    return sortedKeys
      .map((batchIdx, i) => {
        const items = batchMap.get(batchIdx);
        const codes = items.map((x) => x.code).filter(Boolean);
        const hasExplicitFalse = items.some((x) => x.batchApproved === false);
        const hasExplicitTrue = items.some((x) => x.batchApproved === true);
        const watermarkApproved = wm.approvedMax > 0 && wm.approvedMax >= batchIdx;
        const isLatestBatch = batchIdx === maxBatchKey;
        const isApproved = appApprovedAndPaid
          ? true
          : (hasExplicitFalse
            ? false
            : (watermarkApproved || (!isLatestBatch && hasExplicitTrue)));
        const explicitBatchAmount = items.reduce((mx, x) => Math.max(mx, x.batchAmount || 0), 0);
        const explicitDateIso = (items.find((x) => x.batchDateIso) || {}).batchDateIso || '';
        const explicitDateLabel = (items.find((x) => x.batchDateLabel) || {}).batchDateLabel || '';
        const explicitUtr = (items.find((x) => x.batchUtr) || {}).batchUtr || '';
        return {
          batchIndex: batchIdx,
          entryNumber: i + 1,
          isApproved,
          isSecondOrLater: batchIdx > 1 || i > 0,
          codes,
          codesText: codes.join(' • '),
          batchAmount: explicitBatchAmount,
          sumEventFees: items.reduce((sum, x) => sum + (x.fee || 0), 0),
          allEventsHaveFee: items.length > 0 && items.every((x) => Number(x.fee || 0) > 0),
          batchDateIso: explicitDateIso,
          batchDateLabel: explicitDateLabel,
          batchUtr: explicitUtr,
          categories: items.map(({ code, category }) => ({ code, category })),
          categorySummary: items.map((x) => (x.code ? `${x.code}: ${x.category}` : x.category)).join('\n'),
          categoryBanner: items.length === 1
            ? items[0].category
            : `${items.length} Categories (${codes.join(', ')})`
        };
      });
  }

  function hasPendingAdditionalRegistration(app) {
    if (!app) return { hasPending: false, pendingBatches: [], approvedBatches: [], pendingCodes: [], maxPendingBatchIndex: 0 };
    const batches = getParticipantCardBatches(app);
    const pendingBatches = batches.filter((b) => b.isSecondOrLater && !b.isApproved);
    const approvedBatches = batches.filter((b) => b.isApproved);
    const pendingCodes = pendingBatches.reduce((acc, b) => acc.concat(b.codes || []), []);
    const maxPendingBatchIndex = pendingBatches.reduce((mx, b) => Math.max(mx, b.batchIndex || 0), 0);
    return {
      hasPending: pendingBatches.length > 0,
      pendingBatches,
      approvedBatches,
      pendingCodes,
      maxPendingBatchIndex
    };
  }

  function getRegistrationPaymentBatches(app) {
    if (!app) return [];
    const batches = getParticipantCardBatches(app);
    const totalAppAmount = Number(app.amount || 0);
    const perEventDefault = Number(app.perEventFee || COMPETITION_CONFIG.normalFee || 500);

    if (batches.length <= 1) {
      const only = batches[0];
      const catCount = only && Array.isArray(only.categories) ? only.categories.length : 0;
      const fromEvents = (only && only.allEventsHaveFee && only.sumEventFees > 0) ? only.sumEventFees : 0;
      const expectedCatAmt = catCount > 0 ? (fromEvents > 0 ? fromEvents : catCount * perEventDefault) : 0;
      const validSingleAppAmt = totalAppAmount > 0 && (
        catCount === 0 ||
        totalAppAmount === expectedCatAmt ||
        totalAppAmount === catCount * 500 ||
        totalAppAmount === catCount * 1500
      );
      return [{
        batchIndex: 1,
        entryNumber: 1,
        entryLabel: '1st Entry',
        codesText: only ? only.codesText : String(app.disciplines || ''),
        amount: validSingleAppAmt ? totalAppAmount : (expectedCatAmt || totalAppAmount),
        dateIso: (only && only.batchDateIso) || app.createdAt || app.paymentTimestamp || '',
        dateLabel: (only && only.batchDateLabel) || '',
        isApproved: Boolean(only ? only.isApproved : app.status === 'approved')
      }];
    }

    const batchAmounts = batches.map((b) => {
      const catCount = Math.max(1, (b.categories || []).length);
      const fromEventSum = (b.allEventsHaveFee && b.sumEventFees > 0) ? b.sumEventFees : 0;
      if (fromEventSum > 0) return fromEventSum;
      const isValidExplicitBatchAmt = b.batchAmount > 0 && (
        b.batchAmount === catCount * 500 ||
        b.batchAmount === catCount * 1500 ||
        b.batchAmount === catCount * perEventDefault
      );
      if (isValidExplicitBatchAmt) return b.batchAmount;
      return catCount * perEventDefault;
    });

    const ordinalLabel = (n) => (n === 1 ? '1st Entry' : n === 2 ? '2nd Entry' : n === 3 ? '3rd Entry' : `Entry #${n}`);
    return batches.map((b, i) => ({
      batchIndex: b.batchIndex,
      entryNumber: b.entryNumber,
      entryLabel: ordinalLabel(b.batchIndex || (i + 1)),
      codesText: b.codesText || '',
      amount: batchAmounts[i],
      dateIso: b.batchDateIso || b.batchDateLabel || (i === 0 ? (app.createdAt || app.paymentTimestamp || '') : (app.paymentProofUploadedAt || app.paymentTimestamp || app.updatedAt || app.createdAt || '')),
      dateLabel: b.batchDateLabel || '',
      isApproved: b.isApproved
    }));
  }

  function isLocalhost5500Origin() {
    try {
      if (!window.location) return false;
      if (window.location.protocol === 'file:') return true;
      const host = window.location.hostname;
      return (
        (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
        (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]')
      );
    } catch (e) {
      return false;
    }
  }

  function buildDemoTestCases() {
    return [
      {
        user: {
          id: 'usr-demo-msec-rfc-2026-1001',
          uid: 'MSEC-RFC-2026-1001',
          email: 'demo.localhost@msec.edu.in',
          phone: '9876543210',
          password: 'DemoUser@123',
          name: 'ARJUN KARTHICK R',
          authProvider: 'email',
          role: 'participant',
          isDemoLocalhost: true
        },
        application: {
          uid: 'MSEC-RFC-2026-1001',
          name: 'ARJUN KARTHICK R',
          gender: 'Male',
          email: 'demo.localhost@msec.edu.in',
          club: 'MSEC Air Rifle Club',
          assocName: 'Virudhunagar District Rifle Association',
          coachName: 'Range Scrutiny Demo Coach',
          category: 'Youth Men',
          categorySlug: 'youth',
          categoryFull: 'Youth Men (Below 19 Years) [Born 2008–2011]',
          dob: '15/05/2009',
          dobIso: '2009-05-15',
          phone: '9876543210',
          whatsapp: '9876543210',
          motherName: 'KAVITHA R',
          fatherName: 'RAMESH K',
          maritalStatus: 'Unmarried',
          spouseName: '',
          placeOfBirth: 'SIVAKASI',
          nraiId: 'NRAI-DEMO-1001',
          aadhaarNumber: '123456789012',
          address: 'MSEC 10M Air Rifle Range, Sivakasi',
          state: 'Tamil Nadu',
          district: 'Virudhunagar',
          city: 'Sivakasi',
          pincode: '626005',
          docs: {
            photo: {
              name: 'arjun-passport-photo.jpg',
              size: '120 KB',
              status: 'Approved',
              reviewStatus: 'approved'
            },
            aadhar: {
              name: 'arjun-aadhaar-card.pdf',
              size: '240 KB',
              status: 'Approved',
              reviewStatus: 'approved'
            },
            birthCert: {
              name: 'arjun-school-id-certificate.pdf',
              size: '185 KB',
              status: 'Approved',
              reviewStatus: 'approved'
            }
          },
          selectedEvents: [
            {
              code: 'OSAR2',
              title: '10M Open Sight — Youth - Men',
              shortTitle: '10M Open Sight Youth - Men',
              subtitle: 'Below 19 years (Born 2008–2011) • Range A-2',
              categoryLabel: 'Youth Men',
              dates: '23 & 24 Jan 2027',
              fee: 500,
              spotFee: 1500,
              group: 'A'
            },
            {
              code: 'AP2',
              title: '10M Air Pistol (NR) — Youth - Men',
              shortTitle: '10M Air Pistol NR Youth - Men',
              subtitle: 'Below 19 years (Born 2008–2011)',
              categoryLabel: 'Youth Men',
              dates: '23 & 24 Jan 2027',
              fee: 500,
              spotFee: 1500,
              group: 'C'
            }
          ],
          disciplines: 'OSAR2 • AP2',
          disciplineDesc: '10M Open Sight Youth - Men, 10M Air Pistol NR Youth - Men',
          amount: 1000,
          feeTier: 'normal',
          perEventFee: 500,
          isIssfQualified: false,
          lunchRequired: true,
          lunchCount: 1,
          utr: 'DEMOTXN20271001',
          utr: 'TMB419283746501',
          paymentProofName: 'demo-payment-1001.jpg',
          paymentProofSize: '184 KB',
          paymentStatus: 'verified',
          paymentVerifiedAt: '21 Dec 2026, 10:00 AM IST',
          paymentVerifiedBy: 'MSEC Scrutiny Admin',
          receiptNo: 'RCPT-MSEC-2027-1001',
          orderRef: '#MSEC-2027-REG-1001',
          paymentMode: 'Bank Transfer (UPI / IMPS / NEFT)',
          paymentTimestamp: '21 Dec 2026, 09:58 AM IST',
          registrationCompleted: true,
          registrationOrder: 1,
          status: 'approved',
          bay: 'Range A • Lane 07',
          relayWindow: '23 Jan 2027 • 09:00 AM',
          isDemoLocalhost: true,
          demoSeedVersion: 5
        }
      },
      {
        user: {
          id: 'usr-demo-msec-rfc-2026-1002',
          uid: 'MSEC-RFC-2026-1002',
          email: 'demo2.localhost@msec.edu.in',
          phone: '9876543211',
          password: 'DemoUser@123',
          name: 'PRIYA DHARSHINI S',
          authProvider: 'email',
          role: 'participant',
          isDemoLocalhost: true
        },
        application: {
          uid: 'MSEC-RFC-2026-1002',
          name: 'PRIYA DHARSHINI S',
          gender: 'Female',
          email: 'demo2.localhost@msec.edu.in',
          club: 'MSEC Air Rifle Club',
          assocName: 'Virudhunagar District Rifle Association',
          coachName: 'Range Scrutiny Demo Coach',
          category: 'Juniors Women',
          categorySlug: 'junior',
          categoryFull: 'Juniors Women (Below 21 years) [Born 2006–2008]',
          dob: '20/08/2006',
          dobIso: '2006-08-20',
          phone: '9876543211',
          whatsapp: '9876543211',
          motherName: 'MEENA S',
          fatherName: 'SURESH BABU',
          maritalStatus: 'Unmarried',
          spouseName: '',
          placeOfBirth: 'VIRUDHUNAGAR',
          nraiId: 'NRAI-DEMO-1002',
          aadhaarNumber: '987654321098',
          address: 'MSEC Ladies Hostel Block, Sivakasi',
          state: 'Tamil Nadu',
          district: 'Virudhunagar',
          city: 'Sivakasi',
          pincode: '626005',
          docs: {
            photo: {
              name: 'priya-passport-photo.jpg',
              size: '115 KB',
              status: 'Approved',
              reviewStatus: 'approved'
            },
            aadhar: {
              name: 'priya-aadhaar-card.pdf',
              size: '260 KB',
              status: 'Pending Review',
              reviewStatus: 'pending'
            },
            birthCert: {
              name: 'priya-college-id-certificate.pdf',
              size: '195 KB',
              status: 'Pending Review',
              reviewStatus: 'pending'
            }
          },
          selectedEvents: [
            {
              code: 'PSAR10',
              title: '10M Air Rifle (NR) — Juniors - Women',
              shortTitle: '10M Air Rifle NR (Peep Sight) Juniors - Women',
              subtitle: 'Below 21 years (Born 2006–2008) • Bay Bravo-3',
              categoryLabel: 'Junior Women',
              dates: '23 & 24 Jan 2027',
              fee: 500,
              spotFee: 1500,
              group: 'B'
            },
            {
              code: 'PSAR11',
              title: '10M Air Rifle (NR) — Women',
              shortTitle: '10M Air Rifle NR (Peep Sight) Women',
              subtitle: 'Above 21 years Step-Up',
              categoryLabel: 'Women',
              dates: '23 & 24 Jan 2027',
              fee: 500,
              spotFee: 1500,
              group: 'B'
            }
          ],
          disciplines: 'PSAR10 • PSAR11',
          disciplineDesc: '10M Air Rifle NR (Peep Sight) Juniors - Women, Women',
          amount: 1000,
          feeTier: 'normal',
          perEventFee: 500,
          isIssfQualified: false,
          lunchRequired: false,
          lunchCount: 0,
          utr: 'Pending',
          paymentProofName: '',
          paymentProofSize: '',
          paymentStatus: 'pending_verification',
          receiptNo: 'RCPT-MSEC-2027-1002',
          orderRef: '#MSEC-2027-REG-1002',
          paymentMode: 'Bank Transfer (UPI / IMPS / NEFT)',
          paymentTimestamp: '21 Dec 2026, 09:15 AM IST',
          registrationCompleted: true,
          registrationOrder: 2,
          status: 'pending',
          bay: 'Pending',
          relayWindow: '23 Jan 2027 • Tentative',
          isDemoLocalhost: true,
          demoSeedVersion: 5
        }
      }
    ];
  }

  function ensureLocalhostDemoTestCases(forceReset = false) {
    if (!isLocalhost5500Origin()) return [];

    const demos = buildDemoTestCases();
    const st = getState();
    const needsSync = forceReset || demos.some((d) => {
      const app = (st.applications || []).find((a) => a && a.uid === d.application.uid);
      const usr = (st.users || []).find((u) => u && u.uid === d.user.uid);
      return !app || !usr || app.demoSeedVersion !== 5;
    });

    if (needsSync) {
      updateState((s) => {
        demos.forEach((d) => {
          const uIdx = s.users.findIndex((u) => u && u.uid === d.user.uid);
          if (uIdx < 0) {
            s.users.push(deepClone(d.user));
          } else if (forceReset || (s.applications.find((a) => a && a.uid === d.application.uid)?.demoSeedVersion !== 5)) {
            s.users[uIdx] = deepClone(d.user);
          }

          const aIdx = s.applications.findIndex((a) => a && a.uid === d.application.uid);
          if (aIdx < 0) {
            s.applications.push(deepClone(d.application));
          } else if (forceReset || s.applications[aIdx].demoSeedVersion !== 5) {
            s.applications[aIdx] = deepClone(d.application);
          }
        });
      });
    }

    const latest = getState();
    return demos
      .map((d) => (latest.applications || []).find((a) => a && a.uid === d.application.uid))
      .filter(Boolean);
  }

  function ensureLocalhostDemoParticipant() {
    const list = ensureLocalhostDemoTestCases(false);
    return list[0] || null;
  }

  function deleteApplication(uid) {
    const uidNorm = String(uid || '').trim().toUpperCase();
    memoryProofCache.forEach((_, key) => {
      if (key.includes(uidNorm)) memoryProofCache.delete(key);
    });
    return updateState((s) => {
      s.applications = s.applications.filter((a) => String(a.uid || '').trim().toUpperCase() !== uidNorm);
      s.users = s.users.filter((u) => String(u.uid || '').trim().toUpperCase() !== uidNorm);
      s.notifications = (s.notifications || []).filter((n) => String(n.uid || '').trim().toUpperCase() !== uidNorm);
      if (s._remoteAadhaarApps) {
        Object.keys(s._remoteAadhaarApps).forEach((aadKey) => {
          const entry = s._remoteAadhaarApps[aadKey];
          if (entry && String(entry.uid || '').trim().toUpperCase() === uidNorm) {
            delete s._remoteAadhaarApps[aadKey];
          }
        });
      }
      if (s._remoteAadhaarUidMap) {
        Object.keys(s._remoteAadhaarUidMap).forEach((aadKey) => {
          if (String(s._remoteAadhaarUidMap[aadKey] || '').trim().toUpperCase() === uidNorm) {
            delete s._remoteAadhaarUidMap[aadKey];
          }
        });
      }
      if (Array.isArray(s._remoteTakenUids)) {
        s._remoteTakenUids = s._remoteTakenUids.filter((u) => String(u || '').trim().toUpperCase() !== uidNorm);
      }
      if (s._returningBaseApp && String(s._returningBaseApp.uid || '').trim().toUpperCase() === uidNorm) {
        s._returningBaseApp = null;
      }
      if (uidNorm) {
        const prevDeleted = Array.isArray(s._deletedUids) ? s._deletedUids : [];
        if (!prevDeleted.includes(uidNorm)) prevDeleted.push(uidNorm);
        s._deletedUids = prevDeleted.slice(-100);
      }
      if (String(s.uid || '').trim().toUpperCase() === uidNorm) {
        s.uid = '';
        s.selectedEvents = [];
        s.athlete = deepClone(EMPTY_ATHLETE);
        s.payment = Object.assign(deepClone(DEFAULT_STATE.payment), { mode: (s.payment && s.payment.mode) || DEFAULT_STATE.payment.mode });
      }
    });
  }

  // ---- Formatting Helpers ----
  function formatINR(amount) {
    return '₹' + Number(amount || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function formatDisplayDob(dateStr) {
    const raw = String(dateStr || '').trim();
    if (!raw) return 'Not set';
    const parts = parseCalendarDateParts(raw);
    return parts ? parts.display : raw;
  }

  function parseFlexibleTimestampMs(rawVal) {
    const raw = String(rawVal || '').trim();
    if (!raw) return 0;
    const direct = Date.parse(raw);
    if (!isNaN(direct)) return direct;
    // Parse IST display format such as "28 Dec 2026, 12:15 pm IST"
    const mIst = raw.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i);
    if (mIst) {
      const monthIdxMap = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
      const mIdx = monthIdxMap[mIst[2].slice(0, 3).toLowerCase()];
      if (mIdx !== undefined) {
        const day = parseInt(mIst[1], 10);
        const year = parseInt(mIst[3], 10);
        let hr = mIst[4] ? parseInt(mIst[4], 10) : 0;
        const min = mIst[5] ? parseInt(mIst[5], 10) : 0;
        const sec = mIst[6] ? parseInt(mIst[6], 10) : 0;
        const ampm = (mIst[7] || '').toLowerCase();
        if (ampm === 'pm' && hr < 12) hr += 12;
        if (ampm === 'am' && hr === 12) hr = 0;
        const utcMs = Date.UTC(year, mIdx, day, hr, min, sec) - (330 * 60000);
        if (!isNaN(utcMs)) return utcMs;
      }
    }
    return 0;
  }

  function getLatestSubmissionTimestamp(app) {
    if (!app) return { epoch: 0, isoOrRaw: '' };
    const candidates = [];
    const pushCand = (val) => {
      const str = String(val || '').trim();
      if (!str) return;
      const ms = parseFlexibleTimestampMs(str);
      candidates.push({ ms, str });
    };
    if (Array.isArray(app.selectedEvents)) {
      app.selectedEvents.forEach((ev) => {
        if (!ev) return;
        pushCand(ev.batchDateIso);
        pushCand(ev.batchDateLabel);
      });
    }
    pushCand(app.paymentProofUploadedAt);
    pushCand(app.paymentTimestamp);
    pushCand(app.createdAt);

    let bestMs = 0;
    let bestStr = '';
    candidates.forEach((c) => {
      if (c.ms > bestMs) {
        bestMs = c.ms;
        bestStr = c.str;
      } else if (!bestStr && c.str) {
        bestStr = c.str;
      }
    });
    return { epoch: bestMs, isoOrRaw: bestStr };
  }

  function formatNowIst() {
    return new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata'
    }) + ' IST';
  }

  function calculateTotals(state, nowMs) {
    const events = (state && state.selectedEvents) || [];
    const tier = getPricingTier(nowMs);
    const isVerifiedPaid = Boolean(state && state.payment && state.payment.paymentStatus === 'verified' && Number(state.amount || state.payment.verifiedAmount || 0) > 0);
    const perEventFee = isVerifiedPaid && events.length > 0
      ? Number(state.perEventFee || (Number(state.amount || state.payment.verifiedAmount) / events.length) || tier.perEventFee)
      : tier.perEventFee;
    const baseTotal = isVerifiedPaid
      ? Number(state.amount || state.payment.verifiedAmount)
      : events.length * perEventFee;
    return {
      baseTotal,
      ammo: 0,
      affiliation: 0,
      grandTotal: baseTotal,
      eventCount: events.length,
      perEventFee,
      feeTier: (isVerifiedPaid && state.feeTier) || tier.phase,
      isLate: (isVerifiedPaid ? state.feeTier === 'late' : tier.isLate)
    };
  }

  function showToast(message, tone = 'info') {
    let container = document.getElementById('msecPortalToastWrap');
    if (!container) {
      container = document.createElement('div');
      container.id = 'msecPortalToastWrap';
      container.className = 'fixed bottom-5 right-5 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none';
      document.body.appendChild(container);
    }

    const palette = {
      success: 'bg-emerald-900 text-white border-emerald-700',
      error: 'bg-error text-on-error border-error',
      warning: 'bg-amber-900 text-white border-amber-700',
      info: 'bg-primary text-on-primary border-primary-container'
    };
    const icons = {
      success: 'check_circle',
      error: 'error',
      warning: 'warning',
      info: 'info'
    };

    const toast = document.createElement('div');
    toast.className = `pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-body-sm font-medium transition-all duration-200 ${palette[tone] || palette.info}`;
    toast.innerHTML = `
      <span class="material-symbols-outlined text-title-md shrink-0">${icons[tone] || 'info'}</span>
      <span class="flex-1 leading-snug">${message}</span>
      <button type="button" class="opacity-75 hover:opacity-100 shrink-0" aria-label="Close">
        <span class="material-symbols-outlined text-body-md">close</span>
      </button>
    `;
    toast.querySelector('button').addEventListener('click', () => toast.remove());
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      setTimeout(() => toast.remove(), 220);
    }, 4200);
  }

  function openInfoModal(title, bodyHtml) {
    let modal = document.getElementById('msecPortalModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'msecPortalModal';
      modal.className = 'fixed inset-0 z-[110] hidden items-center justify-center bg-on-surface/50 backdrop-blur-sm p-4';
      modal.innerHTML = `
        <div class="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl shadow-xl max-w-lg w-full overflow-hidden">
          <div class="px-6 py-4 bg-surface-container-low border-b border-outline-variant/40 flex items-center justify-between">
            <h3 id="msecModalTitle" class="font-headline-sm text-headline-sm font-bold text-primary"></h3>
            <button type="button" id="msecModalClose" class="w-8 h-8 rounded-lg hover:bg-surface-container flex items-center justify-center text-secondary">
              <span class="material-symbols-outlined text-title-md">close</span>
            </button>
          </div>
          <div id="msecModalBody" class="p-6 text-body-md text-on-surface-variant space-y-3"></div>
          <div class="px-6 py-3 bg-surface-container-low border-t border-outline-variant/40 flex justify-end">
            <button type="button" id="msecModalOk" class="px-4 py-2 rounded-lg bg-primary text-on-primary font-label-lg font-bold hover:bg-primary-container transition-colors">Close</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      const close = () => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
      };
      modal.querySelector('#msecModalClose').addEventListener('click', close);
      modal.querySelector('#msecModalOk').addEventListener('click', close);
      modal.addEventListener('click', (e) => {
        if (e.target === modal) close();
      });
    }
    modal.querySelector('#msecModalTitle').textContent = title;
    modal.querySelector('#msecModalBody').innerHTML = bodyHtml;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function wireGlobalNavigation() {
    ensureLocalhostDemoParticipant();
    const sess = getSession();
    const completed = sess.user ? isRegistrationCompleted(sess.user.uid) : false;

    // Direct Registration Flow (no separate User Dashboard or forced User Login):
    // Hide My Dashboard everywhere; keep Register/Registration Wizard directly accessible
    document.querySelectorAll('nav a[data-path="user-dashboard"], nav a[data-path="login"]').forEach((link) => {
      link.classList.add('hidden');
    });
    document.querySelectorAll('nav a[data-path="registration-wizard"]').forEach((link) => {
      link.classList.remove('hidden');
      if (!link.textContent.trim()) link.textContent = 'Register';
    });

    // All "Register" / "Register Now" / "login.html" public CTAs go straight to registration-wizard.html
    document.querySelectorAll('a[data-path="registration-wizard"], a[href^="registration-wizard.html"], a[href^="login.html"]').forEach((link) => {
      const href = link.getAttribute('href') || '';
      if (href.includes('admin-login.html')) return;
      let target = 'registration-wizard.html';
      if (href.includes('?')) {
        target = 'registration-wizard.html?' + href.split('?')[1].replace(/&?redirect=[^&]*/g, '');
      }
      if (!link.closest('nav')) {
        link.setAttribute('href', target);
      }
      link.addEventListener('click', (e) => {
        if (isRegistrationLocked()) {
          e.preventDefault();
          showToast(
            getRegistrationMode() === 'locked'
              ? 'Registration is currently locked by Admin.'
              : `Registration locked on ${COMPETITION_CONFIG.regDeadlineLabel}.`,
            'warning'
          );
        }
      });
    });

    // Admin Dashboard link goes to admin-login.html unless logged in as Admin
    document.querySelectorAll('a[data-path="admin-dashboard"], a[href="admin-dashboard.html"], a[href="admin-login.html"]').forEach((link) => {
      if (sess.admin) {
        link.setAttribute('href', 'admin-dashboard.html');
      } else {
        link.setAttribute('href', 'admin-login.html');
      }
    });

    // Generic data-path fallback
    document.querySelectorAll('a[data-path]').forEach((link) => {
      const key = link.getAttribute('data-path');
      if (ROUTES[key] && (!link.getAttribute('href') || link.getAttribute('href') === '#')) {
        link.setAttribute('href', ROUTES[key]);
      }
    });

    // Close Admin Portal dropdown when clicking outside
    document.addEventListener('click', (e) => {
      document.querySelectorAll('.admin-portal-menu').forEach((menu) => {
        const wrapper = menu.closest('.admin-portal-wrapper');
        if (wrapper && !wrapper.contains(e.target)) {
          menu.classList.add('hidden');
        }
      });
    });

    const footerContent = {
      'Privacy Policy': `
        <p><strong>MSEC Air Rifle Club Data Policy:</strong> Athlete profiles, municipal birth certificates, and masked Aadhaar records (showing only last 4 digits) are collected strictly for age-bracket verification under NRAI &amp; TNSSA district competition rules.</p>
        <p>Submitted records are reviewed exclusively by authorized Range Marshals and the Match Secretary of Mepco Schlenk Engineering College.</p>
      `,
      'Armory Safety Rules': `
        <ul class="list-disc pl-5 space-y-1.5">
          <li>All .177 (4.5mm) air rifles and air pistols must comply with NRAI specifications and remain cased with safety flags inserted until on the firing line.</li>
          <li>Organisers will not supply arms or ammunition; participants / affiliated units must bring their own.</li>
          <li>Shooting practice outside the range, photography inside the range (except authorised photographers), and mobile phones are strictly prohibited.</li>
          <li>Dress code strictly enforced: chappals/sandals, jeans, sleeveless tops, miniskirts, and cargo pants/shorts with external pockets are prohibited.</li>
        </ul>
      `,
      'System Architecture': `
        <p><strong>Competition Portal Flow:</strong></p>
        <ol class="list-decimal pl-5 space-y-1">
          <li><strong>Registration Wizard:</strong> DOB Rule 11 category selection, Peep vs Open Sight check, Lunch preference, and document upload.</li>
          <li><strong>Online Payment Checkout:</strong> Server-calculated ₹500 normal / ₹1,500 late fee per event via approved website online gateway (Test Mode until live keys set).</li>
          <li><strong>Admin Verification &amp; Competitor Card:</strong> Admin approves documents &amp; payment before unlocking Official Payment Receipt &amp; Competitor Card.</li>
        </ol>
      `
    };

    document.querySelectorAll('footer a').forEach((a) => {
      const text = a.textContent.trim();
      if (footerContent[text]) {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          openInfoModal(text, footerContent[text]);
        });
      }
    });
  }

  function openRangeModal() {
    let modal = document.getElementById('msecRangeMapModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'msecRangeMapModal';
      modal.className = 'fixed inset-0 z-[115] hidden items-center justify-center bg-on-surface/60 backdrop-blur-sm p-4';
      modal.innerHTML = `
        <div class="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl shadow-2xl max-w-4xl w-full overflow-hidden max-h-[92vh] flex flex-col">
          <div class="px-6 py-4 bg-primary text-on-primary flex items-center justify-between gap-4">
            <div class="flex items-center gap-2.5">
              <span class="material-symbols-outlined text-headline-sm">pin_drop</span>
              <div>
                <h3 class="font-headline-sm font-bold text-on-primary">${COMPETITION_CONFIG.venueName}</h3>
                <p class="font-body-sm text-on-primary-container">${COMPETITION_CONFIG.venueAddress} • ${COMPETITION_CONFIG.dmsLabel}</p>
              </div>
            </div>
            <button type="button" id="msecRangeModalClose" class="w-9 h-9 rounded-lg bg-on-primary/10 hover:bg-on-primary/20 flex items-center justify-center text-on-primary">
              <span class="material-symbols-outlined text-title-md">close</span>
            </button>
          </div>

          <div class="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 bg-surface">
            <!-- Virtual Range View Panel (Live Street View Embed + Indoor Photo Toggle) -->
            <div class="bg-surface-container-lowest border border-outline-variant/50 rounded-xl overflow-hidden flex flex-col justify-between shadow-sm">
              <div class="relative h-64 bg-surface-container">
                <iframe
                  id="msecStreetViewEmbed"
                  title="MSEC 10M Air Rifle Range 360 Virtual View"
                  class="w-full h-full border-0"
                  loading="lazy"
                  allowfullscreen
                  referrerpolicy="no-referrer-when-downgrade"
                  src="${COMPETITION_CONFIG.getStreetViewEmbedUrl()}">
                </iframe>
                <img id="msecIndoorPhoto" src="assets/indoor-range.png" alt="MSEC 10M Air Rifle Range Indoor View" class="hidden w-full h-full object-cover">
                <span class="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-primary text-on-primary font-label-sm font-bold flex items-center gap-1 shadow pointer-events-none">
                  <span class="material-symbols-outlined text-body-sm">360</span>
                  Virtual View (${COMPETITION_CONFIG.dmsLabel})
                </span>
                <button type="button" onclick="const sv=document.getElementById('msecStreetViewEmbed'),im=document.getElementById('msecIndoorPhoto');const showImg=im.classList.contains('hidden');im.classList.toggle('hidden',!showImg);sv.classList.toggle('hidden',showImg);this.textContent=showImg?'Show 360° Street View':'Show Indoor Photo';" class="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-surface-container-lowest/95 text-primary border border-primary/30 font-label-sm font-bold shadow hover:bg-primary hover:text-white transition-colors">
                  Show Indoor Photo
                </button>
              </div>
              <div class="p-4 space-y-3">
                <div>
                  <h4 class="font-title-md font-bold text-on-surface">${COMPETITION_CONFIG.venueName} — 360° Virtual Tour</h4>
                  <p class="font-body-sm text-on-surface-variant mt-0.5">Exact Rifle Club Pin: <strong>${COMPETITION_CONFIG.dmsLabel}</strong> (${COMPETITION_CONFIG.lat}, ${COMPETITION_CONFIG.lng}).</p>
                </div>
                <a href="${COMPETITION_CONFIG.getStreetViewUrl()}" target="_blank" rel="noopener noreferrer" class="w-full py-2.5 px-4 rounded-lg bg-secondary hover:bg-primary text-on-secondary font-label-lg font-bold flex items-center justify-center gap-1.5 transition-colors">
                  <span class="material-symbols-outlined text-body-md">streetview</span>
                  <span>Open Fullscreen 360° Street View</span>
                </a>
              </div>
            </div>

            <!-- Live Google Maps Panel -->
            <div class="bg-surface-container-lowest border border-outline-variant/50 rounded-xl overflow-hidden flex flex-col justify-between shadow-sm">
              <div class="h-64 bg-surface-container relative">
                <iframe
                  title="MSEC 10M Air Rifle Range Google Map"
                  class="w-full h-full border-0"
                  loading="lazy"
                  referrerpolicy="no-referrer-when-downgrade"
                  src="${COMPETITION_CONFIG.getEmbedMapUrl()}">
                </iframe>
              </div>
              <div class="p-4 space-y-3">
                <div>
                  <h4 class="font-title-md font-bold text-on-surface">${COMPETITION_CONFIG.venueName}</h4>
                  <p class="font-body-sm text-on-surface-variant mt-0.5">${COMPETITION_CONFIG.venueAddress}</p>
                </div>
                <a href="https://maps.app.goo.gl/bXa4pUEQGt6HipxV6" target="_blank" rel="noopener noreferrer" class="w-full py-2.5 px-4 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-label-lg font-bold flex items-center justify-center gap-1.5 transition-colors shadow-sm">
                  <span class="material-symbols-outlined text-body-md">pin_drop</span>
                  <span>View Venue on Google Maps</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      const closeModal = () => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
      };
      modal.querySelector('#msecRangeModalClose').addEventListener('click', closeModal);
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
      });
    }
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  const PDF_LOGO_CACHE = { crestLogo: '', clubLogo: '', promise: null };

  function loadAssetAsPngDataUrl(src, maxDimension = 180) {
    return new Promise((resolve) => {
      if (!src || typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve('');
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const maxDim = Math.max(80, Number(maxDimension) || 180);
          const nw = img.naturalWidth || maxDim;
          const nh = img.naturalHeight || maxDim;
          const scale = Math.min(1, maxDim / Math.max(nw, nh));
          const w = Math.max(1, Math.round(nw * scale));
          const h = Math.max(1, Math.round(nh * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        } catch (e) {
          resolve('');
        }
      };
      img.onerror = () => resolve('');
      img.src = src;
    });
  }

  async function loadReceiptPhotoDataUrl(app) {
    if (!app) return '';
    const directSrc = app.photoDataUrl || (app.docs && app.docs.photo && app.docs.photo.dataUrl) || '';
    if (directSrc) {
      const normalized = await loadAssetAsPngDataUrl(directSrc, 320);
      if (normalized) return normalized;
    }
    if (app.uid) {
      try {
        const localRec = await getRegistrationDocBlobLocally(app.uid, 'photo');
        if (localRec && localRec.blob) {
          const dataUrl = await blobToDataUrlAsync(localRec.blob);
          const normalized = await loadAssetAsPngDataUrl(dataUrl, 320);
          if (normalized) return normalized;
        }
      } catch (e) { }
    }
    const remoteUrl = getReceiptPhotoUrl(app) || getApprovedCardPhotoUrl(app);
    if (remoteUrl) {
      try {
        const loaded = await Promise.race([
          loadAssetAsPngDataUrl(remoteUrl, 320),
          new Promise((resolve) => setTimeout(() => resolve(''), 4500))
        ]);
        if (loaded) return loaded;
      } catch (e) { }
    }
    return '';
  }

  function loadOfficialPdfLogos() {
    if (PDF_LOGO_CACHE.crestLogo && PDF_LOGO_CACHE.clubLogo) {
      return Promise.resolve({ crestLogo: PDF_LOGO_CACHE.crestLogo, clubLogo: PDF_LOGO_CACHE.clubLogo });
    }
    if (!PDF_LOGO_CACHE.promise) {
      PDF_LOGO_CACHE.promise = Promise.all([
        loadAssetAsPngDataUrl('assets/msec-crest.png'),
        loadAssetAsPngDataUrl('assets/club-shield.png')
      ]).then(([crestLogo, clubLogo]) => {
        PDF_LOGO_CACHE.crestLogo = crestLogo || '';
        PDF_LOGO_CACHE.clubLogo = clubLogo || '';
        return { crestLogo: PDF_LOGO_CACHE.crestLogo, clubLogo: PDF_LOGO_CACHE.clubLogo };
      }).catch(() => ({ crestLogo: '', clubLogo: '' }));
    }
    return PDF_LOGO_CACHE.promise;
  }

  function addPdfImageAuto(doc, dataUrl, x, y, w, h) {
    if (!dataUrl) return;
    const fmt = String(dataUrl).startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    try { doc.addImage(dataUrl, fmt, x, y, w, h); } catch (e) { }
  }

  function drawOfficialPdfWatermark(doc, logos, opts) {
    if (!doc) return;
    const resolvedLogos = logos && (logos.clubLogo || logos.crestLogo)
      ? logos
      : { crestLogo: PDF_LOGO_CACHE.crestLogo, clubLogo: PDF_LOGO_CACHE.clubLogo };
    const wmImg = resolvedLogos.clubLogo || resolvedLogos.crestLogo;
    if (!wmImg) return;
    if (typeof doc.GState !== 'function' || typeof doc.setGState !== 'function') return;

    const cfg = opts || {};
    const size = cfg.size || 116;
    const x = typeof cfg.x === 'number' ? cfg.x : (210 - size) / 2;
    const y = typeof cfg.y === 'number' ? cfg.y : (297 - size) / 2 + 8;
    const opacity = typeof cfg.opacity === 'number' ? cfg.opacity : 0.11;
    const fmt = String(wmImg).startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';

    try {
      if (typeof doc.saveGraphicsState === 'function') doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity }));
      doc.addImage(wmImg, fmt, x, y, size, size);
      if (typeof doc.restoreGraphicsState === 'function') {
        doc.restoreGraphicsState();
      } else {
        doc.setGState(new doc.GState({ opacity: 1 }));
      }
    } catch (e) {
      try { doc.setGState(new doc.GState({ opacity: 1 })); } catch (e2) { }
    }
  }

  function drawOfficialPdfLetterhead(doc, logos, topY = 10) {
    const resolvedLogos = logos && (logos.crestLogo || logos.clubLogo)
      ? logos
      : { crestLogo: PDF_LOGO_CACHE.crestLogo, clubLogo: PDF_LOGO_CACHE.clubLogo };

    addPdfImageAuto(doc, resolvedLogos.crestLogo, 14, topY + 1, 20, 20);
    addPdfImageAuto(doc, resolvedLogos.clubLogo, 176, topY + 1, 20, 20);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(0, 63, 138);
    doc.text('MEPCO SCHLENK ENGINEERING COLLEGE, SIVAKASI', 105, topY + 5.5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(65, 112, 166);
    doc.text('(An Autonomous Institution)', 105, topY + 10.0, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('MSEC AIR RIFLE CLUB', 105, topY + 14.8, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(65, 112, 166);
    doc.text('In Association with Mepco Sports Academy  •  Under the auspices of Tamil Nadu Shooting Association', 105, topY + 19.3, { align: 'center' });

    return topY + 25;
  }

  function buildPaymentDocumentPdfBlob(app, kindOverride, logos) {
    const pInfo = getPaymentStatusInfo(app);
    const isVerifiedReceipt = pInfo.isVerified;
    const isReceiptDownload = kindOverride === 'receipt' || isVerifiedReceipt;
    const docTitle = isVerifiedReceipt
      ? 'OFFICIAL PAYMENT RECEIPT'
      : (isReceiptDownload ? 'PAYMENT RECEIPT' : 'PAYMENT ACKNOWLEDGEMENT');
    const statusLabel = isVerifiedReceipt
      ? 'VERIFIED & PAID'
      : (pInfo.code === 'rejected' ? 'REJECTED — RE-UPLOAD REQUIRED' : 'SUBMITTED (PENDING ADMIN VERIFICATION)');
    const docNoLabel = isReceiptDownload ? 'Receipt No' : 'Acknowledgement Ref No';
    const allCategories = getParticipantCategories(app);
    const paidEvents = (Array.isArray(app && app.lastPaymentEvents) && app.lastPaymentEvents.length > 0)
      ? getParticipantCategories({ selectedEvents: app.lastPaymentEvents })
      : allCategories;
    const hasSeparateCurrentPayment = Boolean(
      Array.isArray(app && app.lastPaymentEvents) &&
      app.lastPaymentEvents.length > 0 &&
      allCategories.length > paidEvents.length
    );
    const computedPerEventFee = Number((app && app.perEventFee) || (app && app.feeTier === 'late' ? 1500 : 500));
    const receiptAmount = (app && typeof app.lastPaymentAmount === 'number' && app.lastPaymentAmount > 0)
      ? Number(app.lastPaymentAmount)
      : (hasSeparateCurrentPayment
        ? paidEvents.length * computedPerEventFee
        : Number((app && app.amount) || (paidEvents.length * computedPerEventFee) || 0));
    const feeLabel = isVerifiedReceipt
      ? (hasSeparateCurrentPayment ? 'Amount Paid (This Entry)' : 'Total Amount Paid')
      : (hasSeparateCurrentPayment ? 'Current Entry Fee Paid' : 'Registration Fee Paid');
    const formatCatList = (items) => {
      if (!items || items.length === 0) return String((app && app.disciplines) || 'N/A');
      return items.map((c) => `${c.code ? c.code + ': ' : ''}${c.category}`).join('\n');
    };
    const paidCategoriesText = formatCatList(paidEvents);
    const allCategoriesText = formatCatList(allCategories);
    const cleanUtr = (app && app.utr && !/^pending/i.test(String(app.utr).trim())) ? String(app.utr).trim() : '';

    if (window.jspdf && window.jspdf.jsPDF) {
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

      // Single clean institutional letterhead (logos appear once only, compressed <= 15KB each)
      let curY = drawOfficialPdfLetterhead(doc, logos, 12);

      // Navy Header Band with centered title & dynamic height
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      const subtitleLines = doc.splitTextToSize(`${COMPETITION_CONFIG.title}  •  ${COMPETITION_CONFIG.matchDatesLabel}`, 172);
      const bannerH = 12 + subtitleLines.length * 4.2;
      doc.setFillColor(0, 63, 138);
      doc.roundedRect(14, curY, 182, bannerH, 2, 2, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(docTitle, 105, curY + 7.2, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(219, 234, 254);
      doc.text(subtitleLines, 105, curY + 12.2, { align: 'center' });
      curY += bannerH + 5;

      // Clean Status Banner (centered, no border clutter)
      if (isVerifiedReceipt) {
        doc.setFillColor(220, 252, 231);
        doc.setTextColor(20, 83, 45);
      } else {
        doc.setFillColor(239, 244, 255);
        doc.setTextColor(0, 63, 138);
      }
      doc.roundedRect(14, curY, 182, 10, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(`STATUS: ${statusLabel}`, 105, curY + 6.5, { align: 'center' });

      let y = curY + 15;
      const photoW = 30;
      const photoH = 37;
      const photoX = 166;
      const photoY = y;
      const photoEndY = photoY + photoH + 2;
      const compactMode = (allCategories.length + paidEvents.length) > 6;
      let rowIndex = 0;

      // Borderless alternating shaded rows (zero divider lines, zero overlapping text or photo)
      const drawCleanRow = (label, val) => {
        const besidePhoto = y < photoEndY;
        const rowW = besidePhoto ? 148 : 182;
        const labelMaxW = besidePhoto ? 42 : 50;
        const valX = besidePhoto ? 63 : 74;
        const valMaxW = besidePhoto ? 95 : 114;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        const labelLines = doc.splitTextToSize(String(label).toUpperCase(), labelMaxW);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        const valLines = doc.splitTextToSize(String(val || 'N/A'), valMaxW);

        const rowLines = Math.max(labelLines.length, valLines.length);
        const rowH = compactMode
          ? Math.max(7.6, rowLines * 4.4 + 3.4)
          : Math.max(8.5, rowLines * 4.8 + 4.2);

        if (rowIndex % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(14, y, rowW, rowH, 'F');
        }

        const textTop = y + (compactMode ? 5.1 : 5.6);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(71, 85, 105);
        doc.text(labelLines, 19, textTop);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(11, 28, 48);
        doc.text(valLines, valX, textTop);

        y += rowH;
        rowIndex += 1;
      };

      const feeTierLabel = (app && app.feeTier === 'late') ? 'Late Entry (Rs. 1,500 / event)' : 'Normal Entry (Rs. 500 / event incl. GST)';
      drawCleanRow(docNoLabel, (app && app.receiptNo) || (app && app.uid) || 'N/A');
      drawCleanRow('Participant UID', (app && app.uid) || 'N/A');
      drawCleanRow('Participant Name', String((app && app.name) || 'N/A').toUpperCase());
      drawCleanRow('District & Club', `${(app && (app.competitionDistrict || app.district)) || 'N/A'}  •  ${(app && app.club) || 'N/A'}`);
      drawCleanRow('Venue & Dates', `${COMPETITION_CONFIG.venueName}, Sivakasi  •  ${COMPETITION_CONFIG.matchDatesLabel}`);
      if (hasSeparateCurrentPayment) {
        drawCleanRow(`Paid Categories (${paidEvents.length})`, paidCategoriesText);
        drawCleanRow(`All UID Categories (${allCategories.length})`, allCategoriesText);
      } else {
        drawCleanRow(`Selected Categories (${allCategories.length || 1})`, allCategoriesText);
      }
      drawCleanRow('Fee Tier & Rate', feeTierLabel);
      drawCleanRow(feeLabel, `INR ${Number(receiptAmount || 0).toFixed(2)}`);
      drawCleanRow('Lunch Preference', (app && app.lunchRequired) ? `Yes (${Math.max(1, parseInt(app.lunchCount, 10) || 1)})` : 'No');
      drawCleanRow('Payment Mode', (app && app.paymentMode) || 'Bank Transfer (UPI / IMPS / NEFT)');
      if (cleanUtr) {
        drawCleanRow('UTR / Transaction Ref', cleanUtr);
      }
      drawCleanRow('Status', statusLabel);
      drawCleanRow('Submitted At', (app && (app.paymentProofUploadedAt || app.paymentTimestamp)) || 'Recorded');
      if (isVerifiedReceipt) {
        drawCleanRow('Verified At', (app && app.paymentVerifiedAt) || 'Admin Verified');
        drawCleanRow('Verified By', (app && app.paymentVerifiedBy) || 'MSEC Scrutiny Admin');
      }

      y = Math.max(y, photoEndY + 2) + 8;
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.2);
      doc.setTextColor(100, 116, 139);
      const footNote = isVerifiedReceipt
        ? 'Verified Official Payment Receipt — MSEC Air Rifle Club, Sivakasi (under the auspices of Tamil Nadu Shooting Association).'
        : 'System-generated Payment Receipt upon registration & payment screenshot submission. Subject to Admin verification.';
      doc.text(doc.splitTextToSize(footNote, 180), 14, Math.min(y, 282));
      drawOfficialPdfWatermark(doc, logos, { y: 120, size: 112 });

      // Draw opaque white-backed Passport Photo frame AFTER watermark so watermark sits strictly behind photo
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(195, 198, 211);
      doc.setLineWidth(0.45);
      doc.roundedRect(photoX, photoY, photoW, photoH, 2.5, 2.5, 'FD');
      const receiptPhoto = (app && app.photoDataUrl) || '';
      if (receiptPhoto) {
        addPdfImageAuto(doc, receiptPhoto, photoX + 0.8, photoY + 0.8, photoW - 1.6, photoH - 1.6);
      } else {
        doc.setTextColor(115, 119, 131);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text('PASSPORT', photoX + photoW / 2, photoY + photoH / 2 - 1.5, { align: 'center' });
        doc.text('PHOTO', photoX + photoW / 2, photoY + photoH / 2 + 2.5, { align: 'center' });
      }

      return {
        blob: doc.output('blob'),
        filename: `${isReceiptDownload ? 'Payment-Receipt' : 'Payment-Acknowledgement'}-${(app && app.uid) || 'MSEC'}.pdf`,
        isOfficialReceipt: isVerifiedReceipt
      };
    }

    // Minimal plain PDF fallback when jsPDF CDN is unavailable
    const lines = [
      `MSEC AIR RIFLE CLUB - ${docTitle}`,
      `${COMPETITION_CONFIG.title}`,
      `Dates: ${COMPETITION_CONFIG.matchDatesLabel} | Venue: ${COMPETITION_CONFIG.venueName}`,
      `Status: ${statusLabel}`,
      `${docNoLabel}: ${(app && app.receiptNo) || 'N/A'}`,
      `UID: ${(app && app.uid) || 'N/A'} | Name: ${(app && app.name) || 'N/A'}`,
      `Events: ${allCategoriesText.replace(/\n/g, ' | ')}`,
      `${feeLabel}: INR ${Number(receiptAmount || 0).toFixed(2)} (${(app && app.feeTier === 'late') ? 'Late Rs.1500/event' : 'Normal Rs.500/event'})`,
      `Lunch: ${(app && app.lunchRequired) ? `Yes (${Math.max(1, parseInt(app.lunchCount, 10) || 1)})` : 'No'} | Status: ${statusLabel}`,
      cleanUtr ? `UTR / Ref: ${cleanUtr}` : 'Payment Mode: Bank Transfer (UPI / IMPS / NEFT)'
    ];
    const esc = (t) => String(t || '').replace(/[^\x20-\x7E]/g, '-').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    let stream = '';
    lines.forEach((ln, i) => { stream += `BT /F1 10 Tf 40 ${780 - i * 18} Td (${esc(ln)}) Tj ET\n`; });
    const objs = [
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
      `4 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
      '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objs.forEach((o) => { offsets.push(pdf.length); pdf += o; });
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
    return {
      blob: new Blob([pdf], { type: 'application/pdf' }),
      filename: `${isReceiptDownload ? 'Payment-Receipt' : 'Payment-Acknowledgement'}-${(app && app.uid) || 'MSEC'}.pdf`,
      isOfficialReceipt: isVerifiedReceipt
    };
  }

  async function downloadPaymentDocumentPdf(app, requestedType) {
    if (!app) {
      showToast('Registration record not found.', 'error');
      return { ok: false };
    }
    const pInfo = getPaymentStatusInfo(app);
    if (!pInfo.hasProof && !pInfo.isVerified) {
      showToast('Please upload your payment proof screenshot first.', 'warning');
      return { ok: false };
    }
    const [logos, photoDataUrl] = await Promise.all([
      loadOfficialPdfLogos(),
      loadReceiptPhotoDataUrl(app)
    ]);
    const pdfApp = photoDataUrl ? Object.assign({}, app, { photoDataUrl }) : app;
    const built = buildPaymentDocumentPdfBlob(pdfApp, requestedType, logos);
    const url = URL.createObjectURL(built.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = built.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Downloaded ${built.filename}`, 'success');
    return { ok: true, filename: built.filename, isOfficialReceipt: built.isOfficialReceipt };
  }

  window.MSECPortal = {
    ROUTES,
    BANK_CONFIG,
    EMAIL_CONFIG,
    SUPABASE_CONFIG,
    COMPETITION_CONFIG,
    DISTRICT_CODES,
    LEGACY_DISTRICT_CODES,
    ELIGIBLE_DISTRICTS,
    CLUB_CATALOG,
    WEAPON_GROUPS,
    ELIGIBLE_BRACKET_MAP,
    MEET_CUTOFF_DATE,
    AGE_BRACKETS,
    SIGHT_RESTRICTION_MESSAGE,
    ISSF_RESTRICTION_MESSAGE,
    getBrochureEventCode,
    classifyEventCategoryType,
    validateIssfCombination,
    DEFAULT_STATE,
    EMPTY_ATHLETE,
    getRegistrationMode,
    setRegistrationMode,
    fetchRegistrationModeAsync,
    setAdminRegistrationModeAsync,
    getPricingTier,
    isRegistrationLocked,
    openRangeModal,
    getEligibleWeaponEvents,
    classifyEventWeaponType,
    validateSightCombination,
    validateEligibleDistrict,
    mergeUniqueEvents,
    findExistingParticipantByAadhaar,
    generateDistrictAadhaarUid,
    generateRandomUid,
    ensureRegistrationDraft,
    startFreshRegistrationDraft,
    findByAadhaar,
    getAadhaarClassificationSummary,
    sendPaymentReceiptEmail,
    savePaymentProofBlobLocally,
    getPaymentProofBlobLocally,
    saveRegistrationDocBlobLocally,
    getRegistrationDocBlobLocally,
    deleteRegistrationDocBlobLocally,
    clearRegistrationDocBlobsLocally,
    blobToDataUrlAsync,
    uploadPaymentProofToSupabase,
    buildProofStoragePath,
    cachePaymentProofInMemory,
    fetchPaymentProofBlobAsync,
    getPaymentStatusInfo,
    downloadPaymentDocumentPdf,
    loadOfficialPdfLogos,
    getApprovedCardPhotoUrl,
    getReceiptPhotoUrl,
    drawOfficialPdfLetterhead,
    drawOfficialPdfWatermark,
    getWinnerPhotoSrc,
    resolveParticipantPhotoDataUrlAsync,
    getCategoriesByGender,
    computeAgeAndCategories,
    getState,
    saveState,
    updateState,
    getSession,
    isRegistrationCompleted,
    loginParticipant,
    registerParticipant,
    loginWithGoogle,
    changeParticipantPassword,
    logoutParticipant,
    loginAdmin,
    updateAdminCredentialsAsync,
    logoutAdmin,
    requireParticipantAuth,
    requireAdminAuth,
    getApplications,
    updateApplication,
    deleteApplication,
    normalizeMobile,
    lookupVerifiedApplication,
    lookupApplicationsByAadhaar,
    lookupApplicationsByAadhaarAsync,
    purgeLocalAadhaarEntries,
    reconcileLocalWithTakenUids,
    preflightRegistrationDbAsync,
    rollbackDriveUploadAsync,
    syncRegistrationToSupabase,
    fetchPaymentStatusByUidAsync,
    uploadDocumentToDrive,
    uploadDocumentBatchToDrive,
    perf,
    uploadRegistrationDetailsToDrive,
    uploadPaymentReceiptToDrive,
    fetchAdminDriveDocumentBlob,
    getApprovedCardPhotoUrl,
    fetchTakenUidsFromSupabase,
    fetchAdminApplicationsAsync,
    callAdminDriveSyncAction,
    restoreUidFromDeletedSnapshotAsync,
    recoverOrphanRegistrationToDbAsync,
    updateAdminApplicationAsync,
    deleteAdminApplicationAsync,
    deleteAllAdminApplicationsAsync,
    deleteAdminApplicationsByGenderAsync,
    getDeletedBackupStatusAsync,
    restoreDeletedBackupAsync,
    fetchPublicResultsAsync,
    fetchAdminResultsAsync,
    saveAdminResultAsync,
    deleteAdminResultAsync,
    setAdminResultsReleasedAsync,
    getAdminDashboardStats,
    appMatchesNrIssfFilter,
    appMatchesReportFilter,
    deduplicateParticipantsFromApps,
    getFilteredParticipantsForReport,
    getClubWiseParticipantsBreakdown,
    DISTRICT_CODES,
    getAllCompetitionCategories,
    lookupParticipantByUid,
    PRIZE_POINTS,
    getPrizePoints,
    getPrizeLabel,
    getResultsState,
    saveResultEntry,
    deleteResultEntry,
    setResultsReleased,
    getClubLeaderboard,
    getClubPrizeBreakdown,
    getCategoryWinnersGrouped,
    normalizeAadhaar,
    maskAadhaar,
    getDocReviewState,
    evaluateDocumentVerification,
    getParticipantCategories,
    getParticipantCardBatches,
    getBatchWatermarkState,
    hasPendingAdditionalRegistration,
    getRegistrationPaymentBatches,
    getParticipantAge,
    isLocalhost5500Origin,
    ensureLocalhostDemoParticipant,
    ensureLocalhostDemoTestCases,
    dispatchStatusNotification,
    notifyAdminRegistrationAsync,
    getUserNotifications,
    formatINR,
    formatDisplayDob,
    parseAndValidateDob,
    getMaxAllowedDobIso,
    toIsoDateString,
    parseFlexibleTimestampMs,
    getLatestSubmissionTimestamp,
    formatNowIst,
    calculateTotals,
    showToast,
    openInfoModal
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      wireGlobalNavigation();
      fetchRegistrationModeAsync();
      loadOfficialPdfLogos();
    });
  } else {
    wireGlobalNavigation();
    fetchRegistrationModeAsync();
    loadOfficialPdfLogos();
  }
})();
