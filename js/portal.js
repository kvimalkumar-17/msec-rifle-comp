/**
 * MSEC Air Rifle Club Portal — Shared Navigation, Auth Sessions, DB CRUD & Notifications
 */
(function () {
  const STORAGE_KEY = 'msec_rifle_portal_v5';
  const SESSION_KEY = 'msec_rifle_session_v5';
  const MEET_CUTOFF_DATE = '2026-01-24';

  // Configure your Official Rifle Club Bank Account & IFSC here before launch
  const BANK_CONFIG = {
    accountName: 'MSEC AIR RIFLE CLUB',
    bankName: 'Configure Official Bank Desk',
    accountNumber: 'SET_CLUB_ACCOUNT_NO',
    ifscCode: 'SET_IFSC_CODE',
    isConfigured() {
      return (
        this.accountNumber &&
        this.ifscCode &&
        !this.accountNumber.startsWith('SET_') &&
        !this.ifscCode.startsWith('SET_')
      );
    },
    getIfscUpiVpa() {
      return `${this.accountNumber}@${this.ifscCode}.ifsc.npci`;
    },
    buildUpiUri(amount, note) {
      const pa = this.isConfigured() ? this.getIfscUpiVpa() : 'ACCOUNTNO@IFSCCODE.ifsc.npci';
      const params = new URLSearchParams({
        pa,
        pn: this.accountName,
        am: Number(amount || 1).toFixed(2),
        cu: 'INR',
        tn: note || 'MSEC Rifle Entry'
      });
      return `upi://pay?${params.toString()}`;
    }
  };

  // 7 Statutory NRAI Age Brackets (Competition: Jan 2026) x 2 Genders = 14 Categories
  const AGE_BRACKETS = [
    { slug: 'sub-youth', label: 'Sub Youth', ageLabel: '12 to 16 Years', bornLabel: 'Born 2010–2014', minAge: 12, maxAge: 15 },
    { slug: 'youth', label: 'Youth', ageLabel: '16 to 18 Years', bornLabel: 'Born 2008–2010', minAge: 16, maxAge: 17 },
    { slug: 'junior', label: 'Junior', ageLabel: '18 to 22 Years', bornLabel: 'Born 2004–2008', minAge: 18, maxAge: 22 },
    { slug: 'senior', label: 'Senior', ageLabel: '23 to 45 Years', bornLabel: 'Born 1981–2003', minAge: 23, maxAge: 45 },
    { slug: 'master', label: 'Master', ageLabel: '46 to 60 Years', bornLabel: 'Born 1966–1980', minAge: 46, maxAge: 60 },
    { slug: 'senior-master', label: 'Senior Master', ageLabel: '61 to 69 Years', bornLabel: 'Born 1957–1965', minAge: 61, maxAge: 69 },
    { slug: 'super-master', label: 'Super Master', ageLabel: '70+ Years', bornLabel: 'Born 1956 or before', minAge: 70, maxAge: 120 }
  ];

  function getCategoriesByGender(gender) {
    const gNorm = (gender || '').trim().toLowerCase();
    const targets = gNorm === 'male' ? ['Male'] : (gNorm === 'female' ? ['Female'] : ['Male', 'Female']);
    const list = [];
    targets.forEach((g) => {
      const suffix = g === 'Male' ? 'Men' : 'Women';
      const divCode = g === 'Male' ? 'men' : 'women';
      AGE_BRACKETS.forEach((b) => {
        list.push({
          slug: b.slug,
          name: `${b.label} ${suffix}`,
          baseLabel: b.label,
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

  function computeAgeAndCategories(dobIso, gender) {
    if (!dobIso) return null;
    const dob = new Date(dobIso + 'T00:00:00');
    const meet = new Date(MEET_CUTOFF_DATE + 'T00:00:00');
    if (isNaN(dob.getTime()) || dob > meet) {
      return { error: 'Date of birth cannot be in the future.' };
    }
    let years = meet.getFullYear() - dob.getFullYear();
    const dayDiff = meet.getDate() - dob.getDate();
    let months = meet.getMonth() - dob.getMonth();
    if (dayDiff < 0) months--;
    if (months < 0) {
      years--;
      months += 12;
    }

    let matchedSlug = 'super-master';
    if (years < 12) matchedSlug = 'under-12';
    else if (years >= 12 && years < 16) matchedSlug = 'sub-youth';
    else if (years >= 16 && years < 18) matchedSlug = 'youth';
    else if (years >= 18 && years <= 22) matchedSlug = 'junior';
    else if (years >= 23 && years <= 45) matchedSlug = 'senior';
    else if (years >= 46 && years <= 60) matchedSlug = 'master';
    else if (years >= 61 && years <= 69) matchedSlug = 'senior-master';

    const matchedBracket = AGE_BRACKETS.find((b) => b.slug === matchedSlug) || null;
    const suffix = (gender || '').toLowerCase() === 'female' ? 'Women' : ((gender || '').toLowerCase() === 'male' ? 'Men' : 'Men & Women');
    const matchedName = matchedBracket ? `${matchedBracket.label} ${suffix}` : `Under-12 (Scrutiny Required)`;

    const availableCategories = getCategoriesByGender(gender).map((cat) => {
      const isMatched = cat.slug === matchedSlug;
      const isSeniorOpenEligible = cat.slug === 'senior' && years >= 12 && years < 23;
      const isEligible = isMatched || isSeniorOpenEligible;
      return Object.assign({}, cat, { isMatched, isEligible });
    });

    return {
      years,
      months,
      under12: years < 12,
      matchedSlug,
      matchedBracket,
      matchedName,
      fullDescription: matchedBracket
        ? `${matchedBracket.label} ${suffix} (${matchedBracket.ageLabel}) [${matchedBracket.bornLabel}]`
        : 'Under-12 (Special Scrutiny Approval Required)',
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
    'official-admit-card': 'official-admit-card.html',
    'admin-dashboard': 'admin-dashboard.html'
  };

  const EMPTY_ATHLETE = {
    name: '',
    gender: '',
    dob: '',
    ageYears: '',
    ageMonths: '',
    category: '',
    categorySlug: '',
    categoryBadge: '',
    phone: '',
    whatsapp: '',
    samePhone: true,
    motherName: '',
    fatherName: '',
    maritalStatus: 'Unmarried',
    spouseName: '',
    placeOfBirth: '',
    nraiId: '',
    aadhaarNumber: '',
    nationality: 'INDIAN',
    state: 'Tamil Nadu',
    district: 'Virudhunagar',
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
    users: [],
    admins: [
      {
        username: 'admin@msec.edu.in',
        password: 'MSEC@2026Admin',
        name: 'Dr. S. Rajkumaran (Match Secretary)'
      }
    ],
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
      mode: 'UPI QR Transfer',
      timestamp: '',
      submitted: false,
      status: 'pending'
    },
    allotment: {
      bay: 'Pending Clearance',
      relayWindow: '23 Jan 2026 • Tentative',
      confirmedBay: 'Bay Alpha-3 • Lane 07',
      confirmedRelay: '23 Jan 2026 • 08:30 AM'
    },
    notifications: [],
    applications: []
  };

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return deepClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return Object.assign(deepClone(DEFAULT_STATE), parsed, {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        admins: deepClone(DEFAULT_STATE.admins),
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        applications: Array.isArray(parsed.applications) ? parsed.applications : [],
        athlete: Object.assign(deepClone(EMPTY_ATHLETE), parsed.athlete || {}),
        fees: Object.assign(deepClone(DEFAULT_STATE.fees), parsed.fees || {}),
        payment: Object.assign(deepClone(DEFAULT_STATE.payment), parsed.payment || {}),
        allotment: Object.assign(deepClone(DEFAULT_STATE.allotment), parsed.allotment || {})
      });
    } catch (e) {
      return deepClone(DEFAULT_STATE);
    }
  }

  function saveState(nextState) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch (e) {}
    return nextState;
  }

  function updateState(mutator) {
    const state = getState();
    mutator(state);
    return saveState(state);
  }

  // ---- Auth Session Management ----
  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return { user: null, admin: null };
      const parsed = JSON.parse(raw);
      return { user: parsed.user || null, admin: parsed.admin || null };
    } catch (e) {
      return { user: null, admin: null };
    }
  }

  function saveSession(session) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch (e) {}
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
          maritalStatus: app.maritalStatus || 'Unmarried',
          spouseName: app.spouseName || '',
          placeOfBirth: app.placeOfBirth || '',
          nraiId: app.nraiId || '',
          aadhaarNumber: app.aadhaarNumber || '',
          state: app.state || 'Tamil Nadu',
          district: app.district || 'Virudhunagar',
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
          receiptNo: app.receiptNo || `RCPT-MSEC-2026-${user.uid.slice(-4)}`,
          orderRef: app.orderRef || `#MSEC-2026-REG-${user.uid.slice(-4)}`,
          utr: app.utr && app.utr !== 'Pending' ? app.utr : '',
          mode: app.paymentMode || 'UPI QR Transfer',
          timestamp: app.paymentTimestamp || '',
          submitted: Boolean(app.registrationCompleted),
          status: app.status === 'flagged' ? 'action' : (app.status || 'pending')
        });
        s.allotment.bay = app.bay || 'Pending Clearance';
        s.allotment.relayWindow = app.relayWindow || '23 Jan 2026 • Tentative';
      } else {
        s.athlete = Object.assign(deepClone(EMPTY_ATHLETE), {
          name: user.name || '',
          phone: user.phone || '',
          whatsapp: user.phone || ''
        });
        s.selectedEvents = [];
        s.payment = Object.assign(deepClone(DEFAULT_STATE.payment), {
          receiptNo: `RCPT-MSEC-2026-${user.uid.slice(-4)}`,
          orderRef: `#MSEC-2026-REG-${user.uid.slice(-4)}`
        });
        s.allotment = deepClone(DEFAULT_STATE.allotment);
      }
    });
  }

  function generateNextUid(users) {
    let seq = 1001 + (users ? users.length : 0);
    const list = users || [];
    while (list.some((u) => u.uid === `MSEC-RFC-2026-${seq}`)) {
      seq++;
    }
    return `MSEC-RFC-2026-${seq}`;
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

  function loginAdmin(username, password) {
    const st = getState();
    const uNorm = (username || '').trim().toLowerCase();
    const admin = (st.admins || []).find((a) =>
      a.username.toLowerCase() === uNorm && a.password === password
    );
    if (!admin) {
      return { ok: false, error: 'Invalid Admin ID or Password. Access Denied.' };
    }
    const sess = getSession();
    sess.admin = { username: admin.username, name: admin.name };
    saveSession(sess);
    return { ok: true, admin: sess.admin };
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
    return getState().applications || [];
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
      message = `Hello ${app.name}, your MSEC Air Rifle Club registration (${app.uid}) is VERIFIED & APPROVED (${app.bay || 'Bay A-07'}). You can now download your Competitor Card after logging in here: ${downloadLink}`;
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
    return updateState((s) => {
      const idx = s.applications.findIndex((a) => a.uid === uid);
      if (idx >= 0) {
        s.applications[idx] = Object.assign({}, s.applications[idx], patch);
      } else {
        s.applications.unshift(Object.assign({ uid }, patch));
      }
      if (s.uid === uid) {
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
        if (patch.address) s.athlete.address = patch.address;
        if (patch.city) s.athlete.city = patch.city;
        if (patch.district) s.athlete.district = patch.district;
        if (patch.state) s.athlete.state = patch.state;
        if (patch.pincode) s.athlete.pincode = patch.pincode;
        if (patch.categorySlug) s.athlete.categorySlug = patch.categorySlug;
        if (patch.category) s.athlete.categoryBadge = patch.category;
        if (patch.utr) s.payment.utr = patch.utr;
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
    const isUploaded = Boolean(doc && doc.size);
    if (!isUploaded) {
      return {
        isUploaded: false,
        reviewStatus: isOptional ? 'not_uploaded_optional' : 'missing',
        label: isOptional ? 'Not Uploaded (Optional)' : 'Not Uploaded'
      };
    }
    let rs = doc.reviewStatus;
    if (!rs) {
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
    const hasRejected =
      photo.reviewStatus === 'rejected' ||
      aadhar.reviewStatus === 'rejected' ||
      (optionalCert.isUploaded && optionalCert.reviewStatus === 'rejected') ||
      Boolean(app && app.status === 'flagged');
    const hasPending =
      photo.reviewStatus === 'pending' ||
      aadhar.reviewStatus === 'pending' ||
      (optionalCert.isUploaded && optionalCert.reviewStatus === 'pending');

    const allSubmittedDocsApproved =
      !missingCompulsory &&
      !hasRejected &&
      !hasPending &&
      photo.reviewStatus === 'approved' &&
      aadhar.reviewStatus === 'approved' &&
      (!optionalCert.isUploaded || optionalCert.reviewStatus === 'approved');

    const uploadedDocs = [photo, aadhar, optionalCert].filter((d) => d.isUploaded);
    const uploadedCount = uploadedDocs.length;
    const approvedCount = uploadedDocs.filter((d) => d.reviewStatus === 'approved').length;
    const pendingCount = uploadedDocs.filter((d) => d.reviewStatus === 'pending').length;
    const rejectedCount = uploadedDocs.filter((d) => d.reviewStatus === 'rejected').length;

    const canGenerateCards = Boolean(app && app.status === 'approved' && allSubmittedDocsApproved);

    return {
      photo,
      aadhar,
      optionalCert,
      missingCompulsory,
      hasRejected,
      hasPending,
      allSubmittedDocsApproved,
      canGenerateCards,
      uploadedCount,
      approvedCount,
      pendingCount,
      rejectedCount
    };
  }

  function toIsoDateString(dobStr) {
    const raw = String(dobStr || '').trim();
    if (!raw) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const m = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return '';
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

  function getParticipantCategories(app) {
    if (!app) return [];
    const seen = new Set();
    const list = [];
    if (Array.isArray(app.selectedEvents) && app.selectedEvents.length > 0) {
      app.selectedEvents.forEach((ev) => {
        const label = (ev && (ev.title || ev.shortTitle || ev.code)) ? String(ev.title || ev.shortTitle || ev.code).trim() : '';
        const key = ((ev && ev.code) ? String(ev.code).trim().toUpperCase() : label.toUpperCase());
        if (label && !seen.has(key)) {
          seen.add(key);
          list.push({
            code: (ev && ev.code) || '',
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
          list.push({ code, category: `${code}${catSuffix}` });
        }
      });
    }
    return list;
  }

  function isLocalhost5500Origin() {
    try {
      return Boolean(
        window.location &&
        window.location.protocol === 'http:' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
        window.location.port === '5500'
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
          club: 'MSEC Rifle & Pistol Shooting Academy',
          assocName: 'Virudhunagar District Rifle Association',
          coachName: 'Range Scrutiny Demo Coach',
          category: 'Youth Men',
          categorySlug: 'youth',
          categoryFull: 'Youth Men (16 to 18 Years) [Born 2008–2010]',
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
          address: 'MSEC Indoor Range Campus, Sivakasi',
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
              code: 'NOR 2',
              title: '10M Open Sight Air Rifle Youth Men | NR',
              shortTitle: '10M Open Sight Youth Men',
              subtitle: '16 to 18 Years (Born 2008–2010) • Bay Alpha-2',
              categoryLabel: 'Youth Men',
              dates: '23–24 Jan 2026',
              fee: 1,
              spotFee: 1,
              group: 'A'
            },
            {
              code: 'NR 2',
              title: '10M Peep Sight Air Rifle Youth Men | NR',
              shortTitle: '10M Peep Sight Youth Men',
              subtitle: '16 to 18 Years (Born 2008–2010) • Bay Alpha-3',
              categoryLabel: 'Youth Men',
              dates: '23–24 Jan 2026',
              fee: 1,
              spotFee: 1,
              group: 'A'
            }
          ],
          disciplines: 'NOR 2 • NR 2',
          disciplineDesc: '10M Open Sight Youth Men, 10M Peep Sight Youth Men',
          amount: 2,
          utr: 'DEMOUTR20261001',
          paymentProofName: 'demo-payment-1001.png',
          paymentProofSize: '85 KB',
          receiptNo: 'RCPT-MSEC-2026-1001',
          orderRef: '#MSEC-2026-REG-1001',
          paymentMode: 'UPI QR Transfer',
          paymentTimestamp: '08 Dec 2026, 11:55 PM IST',
          registrationCompleted: true,
          status: 'approved',
          bay: 'Bay Alpha-3 • Lane 07',
          relayWindow: '23 Jan 2026 • 08:30 AM',
          isDemoLocalhost: true,
          demoSeedVersion: 2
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
          club: 'MSEC Rifle & Pistol Shooting Academy',
          assocName: 'Virudhunagar District Rifle Association',
          coachName: 'Range Scrutiny Demo Coach',
          category: 'Junior Women',
          categorySlug: 'junior',
          categoryFull: 'Junior Women (18 to 22 Years) [Born 2004–2008]',
          dob: '20/08/2006',
          dobIso: '2006-08-20',
          phone: '9876543211',
          whatsapp: '9876543211',
          motherName: 'MEENA S',
          fatherName: 'SURESH BABU',
          maritalStatus: 'Unmarried',
          spouseName: '',
          placeOfBirth: 'MADURAI',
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
              code: 'NR 5',
              title: '10M Peep Sight Air Rifle Junior Women | NR',
              shortTitle: '10M Peep Sight Junior Women',
              subtitle: '18 to 22 Years (Born 2004–2008) • Bay Bravo-1',
              categoryLabel: 'Junior Women',
              dates: '23–24 Jan 2026',
              fee: 1,
              spotFee: 1,
              group: 'B'
            },
            {
              code: 'NR 6',
              title: '10M Peep Sight Air Rifle Senior Women | NR',
              shortTitle: '10M Peep Sight Senior Women',
              subtitle: '23 to 45 Years Open Eligibility • Bay Bravo-2',
              categoryLabel: 'Senior Women',
              dates: '23–24 Jan 2026',
              fee: 1,
              spotFee: 1,
              group: 'B'
            }
          ],
          disciplines: 'NR 5 • NR 6',
          disciplineDesc: '10M Peep Sight Junior Women, 10M Peep Sight Senior Women',
          amount: 2,
          utr: 'DEMOUTR20261002',
          paymentProofName: 'demo-payment-1002.png',
          paymentProofSize: '92 KB',
          receiptNo: 'RCPT-MSEC-2026-1002',
          orderRef: '#MSEC-2026-REG-1002',
          paymentMode: 'UPI QR Transfer',
          paymentTimestamp: '09 Dec 2026, 09:15 AM IST',
          registrationCompleted: true,
          status: 'pending',
          bay: 'Pending',
          relayWindow: '23 Jan 2026 • Tentative',
          isDemoLocalhost: true,
          demoSeedVersion: 2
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
      return !app || !usr || app.demoSeedVersion !== 2;
    });

    if (needsSync) {
      updateState((s) => {
        demos.forEach((d) => {
          const uIdx = s.users.findIndex((u) => u && u.uid === d.user.uid);
          if (uIdx < 0) {
            s.users.push(deepClone(d.user));
          } else if (forceReset || (s.applications.find((a) => a && a.uid === d.application.uid)?.demoSeedVersion !== 2)) {
            s.users[uIdx] = deepClone(d.user);
          }

          const aIdx = s.applications.findIndex((a) => a && a.uid === d.application.uid);
          if (aIdx < 0) {
            s.applications.push(deepClone(d.application));
          } else if (forceReset || s.applications[aIdx].demoSeedVersion !== 2) {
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
    return updateState((s) => {
      s.applications = s.applications.filter((a) => a.uid !== uid);
      s.users = s.users.filter((u) => u.uid !== uid);
      s.notifications = (s.notifications || []).filter((n) => n.uid !== uid);
      if (s.uid === uid) {
        s.payment.submitted = false;
        s.payment.status = 'pending';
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

  function formatDisplayDob(isoDate) {
    if (!isoDate || !isoDate.includes('-')) return isoDate || 'Not set';
    const parts = isoDate.split('-');
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function calculateTotals(state) {
    const events = state.selectedEvents || [];
    const baseTotal = events.reduce((sum, ev) => sum + Number(ev.fee || 0), 0);
    const ammo = events.length > 0 ? Number(state.fees?.ammoAndTarget ?? 0) : 0;
    const affiliation = events.length > 0 ? Number(state.fees?.affiliation ?? 0) : 0;
    return {
      baseTotal,
      ammo,
      affiliation,
      grandTotal: baseTotal + ammo + affiliation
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

    // Show "My Dashboard" when logged in; show "Registration Wizard" ONLY when logged in AND registration not completed
    document.querySelectorAll('nav a[data-path="user-dashboard"]').forEach((link) => {
      if (sess.user) link.classList.remove('hidden');
      else link.classList.add('hidden');
    });
    document.querySelectorAll('nav a[data-path="registration-wizard"]').forEach((link) => {
      if (sess.user && !completed) link.classList.remove('hidden');
      else link.classList.add('hidden');
    });

    // "Register Now" buttons: if not signed in -> login.html; if signed in & incomplete -> wizard; if signed in & complete -> user-dashboard.html
    document.querySelectorAll('a[data-path="registration-wizard"]:not(nav a), a[href^="registration-wizard.html"]:not(nav a), a[href^="login.html"]').forEach((link) => {
      const href = link.getAttribute('href') || '';
      if (href.includes('admin-login.html')) return;
      if (sess.user) {
        if (completed) {
          link.setAttribute('href', 'user-dashboard.html');
        } else if (href.startsWith('login.html')) {
          const url = new URL(href, window.location.origin);
          const grp = url.searchParams.get('group');
          const redir = url.searchParams.get('redirect') || (grp ? `registration-wizard.html?group=${encodeURIComponent(grp)}` : 'registration-wizard.html');
          link.setAttribute('href', redir);
        }
      } else if (href.startsWith('registration-wizard.html')) {
        link.setAttribute('href', `login.html?redirect=${encodeURIComponent(href)}`);
      }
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
          <li>All .177 (4.5mm) air rifles and air pistols must remain cased with brightly colored safety chamber flags inserted until on the firing line.</li>
          <li>Trigger weight (min 500g for Air Pistol) and dimensional box scrutiny are mandatory prior to relay entry.</li>
          <li>Athletes must report to the Armory Desk 45 minutes before their allotted relay window.</li>
          <li>Range Safety Officer (RSO) commands ("LOAD", "START", "STOP", "UNLOAD") are absolute.</li>
        </ul>
      `,
      'System Architecture': `
        <p><strong>Portal Flow:</strong></p>
        <ol class="list-decimal pl-5 space-y-1">
          <li><strong>Shooter Login:</strong> Google / Email OTP + Password → opens Registration Portal for new entrants, or Profile View for completed entrants.</li>
          <li><strong>Profile Portal:</strong> View submitted details, update password, track Admin approval, and download Competitor Card.</li>
          <li><strong>Admin Portal (Restricted):</strong> Inspect registered members, approve/flag entries, and trigger Email &amp; SMS notifications.</li>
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

  window.MSECPortal = {
    ROUTES,
    BANK_CONFIG,
    AGE_BRACKETS,
    DEFAULT_STATE,
    EMPTY_ATHLETE,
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
    logoutAdmin,
    requireParticipantAuth,
    requireAdminAuth,
    getApplications,
    updateApplication,
    deleteApplication,
    normalizeMobile,
    lookupVerifiedApplication,
    evaluateDocumentVerification,
    getParticipantCategories,
    getParticipantAge,
    isLocalhost5500Origin,
    ensureLocalhostDemoParticipant,
    ensureLocalhostDemoTestCases,
    dispatchStatusNotification,
    getUserNotifications,
    formatINR,
    formatDisplayDob,
    calculateTotals,
    showToast,
    openInfoModal
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireGlobalNavigation);
  } else {
    wireGlobalNavigation();
  }
})();
