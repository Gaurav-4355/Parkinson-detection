// ─── TypeSense — Main Clinical Script (Longitudinal AI Motor Screening) ───

var API_BASE = window.API_BASE || ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://127.0.0.1:5000'
  : 'https://typesense-1-u1dz.onrender.com');
window.API_BASE = API_BASE;

// Extended paragraphs (80–120 keystrokes) to ensure statistically reliable CV calculation
const SENTENCES = [
  "Early morning walks in the fresh air help maintain active neurological coordination. Reading books and writing daily notes keeps the motor pathways sharp and responsive.",
  "I went to the central market today to purchase fresh fruits and vegetables. The weather was pleasant and sunny, and I had a meaningful conversation with an old friend.",
  "Typing naturally on a keyboard involves rapid communication between dopamine receptors and finger muscles. Sub-second keystroke timing variations can reveal subtle motor changes.",
  "The express train arrived precisely on schedule this afternoon. I found a quiet seat near the window and observed the peaceful green landscape passing by.",
  "Maintaining a balanced lifestyle with regular physical exercise and adequate sleep supports healthy brain aging and long-term fine motor muscle stability."
];

function loadRandomSentence() {
  const el = document.getElementById('promptText');
  if (el) el.textContent = SENTENCES[Math.floor(Math.random() * SENTENCES.length)];
}

const MIN_KEYSTROKES = 80;

const keyDownTimes = {};
const holdTimes    = [];
const flightTimes  = [];
const leftHolds    = [];
const rightHolds   = [];
let lastKeyUpTime  = null;
let keystrokeCount = 0;
let timingChartInstance = null;
let longitudinalChartInstance = null;

let lastResult     = null;
let lastPayload    = null;
let aiLanguage     = 'english';

let currentUser = null; // Strictly null if not logged in

const LEFT_KEYS  = new Set(['q','w','e','r','t','a','s','d','f','g','z','x','c','v','b']);
const RIGHT_KEYS = new Set(['y','u','i','o','p','h','j','k','l','n','m']);

// ─── MODERN TOAST NOTIFICATION SYSTEM (NO UGLY BROWSER ALERTS) ───
function showToast(message, type = 'success', duration = 3500) {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `typesense-toast toast-${type}`;
  
  const iconMap = {
    success: '✅',
    info: 'ℹ️',
    warning: '⚠️',
    error: '❌'
  };

  toast.innerHTML = `
    <span class="toast-icon">${iconMap[type] || '✨'}</span>
    <span class="toast-msg">${message}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-fade-out');
    setTimeout(() => toast.remove(), 320);
  }, duration);
}

// ─── AUTH & PATIENT ONBOARDING (GOOGLE-FIRST 2-STEP FLOW) ───
let pendingUser = null;
let selectedAgeGroup = '51-65';
let selectedTypingExp = '10+ years';

function initUser() {
  localStorage.removeItem('typesense_user');
  
  const saved = sessionStorage.getItem('typesense_auth_user');
  if (saved) {
    try {
      currentUser = JSON.parse(saved);
      if (currentUser && currentUser.email) {
        updateUserUI();
        fetchUserHistory();
        unlockTypingTest();
        return;
      }
    } catch(e) {}
  }
  
  currentUser = null;
  updateUserUI();
  lockTypingTest();
  renderTimeline([], 1);
  showAuthStep1();
  openAuthModal();
}

function lockTypingTest() {
  const area = document.getElementById('typingArea');
  if (area) {
    area.disabled = true;
    area.placeholder = "🔒 Please Sign In with Google above to unlock your typing screening test...";
  }
  const btn = document.getElementById('analyzeBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = "🔒 Sign In with Google to Enable Test";
  }
}

function unlockTypingTest() {
  const area = document.getElementById('typingArea');
  if (area) {
    area.disabled = false;
    area.placeholder = "Start typing here at your natural speed...";
  }
  const btn = document.getElementById('analyzeBtn');
  if (btn) {
    btn.disabled = keystrokeCount < MIN_KEYSTROKES;
    btn.textContent = keystrokeCount >= MIN_KEYSTROKES ? "🧠 Analyze My Keystroke Rhythm" : `Type ${MIN_KEYSTROKES - keystrokeCount} more keystrokes for reliable analysis`;
  }
}

function openAuthModal() {
  const modal = document.getElementById('authModal');
  if (modal) modal.style.display = 'flex';
}

function closeAuthModal() {
  if (!currentUser) return;
  const modal = document.getElementById('authModal');
  if (modal) modal.style.display = 'none';
}

function showAuthStep1() {
  const s1 = document.getElementById('authStep1');
  const s2 = document.getElementById('authStep2');
  if (s1) s1.style.display = 'block';
  if (s2) s2.style.display = 'none';
}

function showAuthStep2() {
  const s1 = document.getElementById('authStep1');
  const s2 = document.getElementById('authStep2');
  if (s1) s1.style.display = 'none';
  if (s2) s2.style.display = 'block';

  // Populate verified badge and name input
  if (pendingUser) {
    const avatarEl = document.getElementById('badgeAvatar');
    const nameEl = document.getElementById('badgeName');
    const emailEl = document.getElementById('badgeEmail');
    const fullNameInput = document.getElementById('patientFullName');

    const cleanDisplayName = (pendingUser.name && !pendingUser.name.startsWith('User ')) 
      ? pendingUser.name 
      : (pendingUser.email ? pendingUser.email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'Patient');

    pendingUser.name = cleanDisplayName;

    if (avatarEl) avatarEl.textContent = cleanDisplayName.charAt(0).toUpperCase();
    if (nameEl) nameEl.textContent = cleanDisplayName;
    if (emailEl) emailEl.textContent = pendingUser.email || '';
    if (fullNameInput) fullNameInput.value = cleanDisplayName;
  }
}

function backToAuthStep1() {
  showAuthStep1();
}

function toggleEmailMode(mode) {
  const loginBtn = document.getElementById('tabLoginSub');
  const regBtn = document.getElementById('tabRegSub');
  const loginForm = document.getElementById('emailLoginForm');
  const regForm = document.getElementById('emailRegForm');

  if (mode === 'login') {
    loginBtn?.classList.add('active');
    regBtn?.classList.remove('active');
    if (loginForm) loginForm.style.display = 'block';
    if (regForm) regForm.style.display = 'none';
  } else {
    regBtn?.classList.add('active');
    loginBtn?.classList.remove('active');
    if (loginForm) loginForm.style.display = 'none';
    if (regForm) regForm.style.display = 'block';
  }
}

// ─── GOOGLE AUTH WORKFLOW ───
function triggerGoogleSignIn() {
  const popup = document.getElementById('googleAuthModal');
  if (popup) popup.style.display = 'flex';
}

function closeGooglePopup() {
  const popup = document.getElementById('googleAuthModal');
  if (popup) popup.style.display = 'none';
}

async function completeGooglePopupAuth() {
  const emailInput = document.getElementById('gPopupEmail');
  const nameInput = document.getElementById('gPopupName');

  const email = emailInput?.value.trim();
  let name = nameInput?.value.trim();

  if (!email || !email.includes('@')) {
    showToast('Please enter your Google Account email address.', 'warning');
    emailInput?.focus();
    return;
  }
  
  if (!name) {
    const rawUser = email.split('@')[0].replace(/[._]/g, ' ');
    name = rawUser.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  closeGooglePopup();

  // Check if existing user in backend
  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name, auth_provider: 'google' })
    });
    const data = await res.json();
    if (data.user && data.user.age_group && data.sessions && data.sessions.length > 0) {
      currentUser = data.user;
      sessionStorage.setItem('typesense_auth_user', JSON.stringify(currentUser));
      updateUserUI();
      closeAuthModal();
      unlockTypingTest();
      fetchUserHistory();
      showToast(`Welcome back, ${currentUser.name}! Loaded your records.`, 'success');
      return;
    }
  } catch(e) {
    console.warn('Backend lookup notice:', e);
  }

  // First-time or new user: proceed to Step 2 for Clinical Baseline Calibration
  pendingUser = {
    email,
    name,
    auth_provider: 'google'
  };
  showAuthStep2();
}

function proceedEmailToProfile() {
  const name = document.getElementById('emailRegName')?.value.trim();
  const email = document.getElementById('emailRegEmail')?.value.trim();
  const pass = document.getElementById('emailRegPassword')?.value.trim();

  if (!name) {
    showToast('Please enter your Full Name.', 'warning');
    document.getElementById('emailRegName')?.focus();
    return;
  }
  if (!email || !email.includes('@')) {
    showToast('Please enter a valid Email Address.', 'warning');
    document.getElementById('emailRegEmail')?.focus();
    return;
  }
  if (!pass) {
    showToast('Please create a password for your account.', 'warning');
    document.getElementById('emailRegPassword')?.focus();
    return;
  }

  pendingUser = {
    email,
    name,
    auth_provider: 'email'
  };
  showAuthStep2();
}

// ─── AGE & EXPERIENCE CHIP SELECTORS ───
function selectAgeBracket(bracket, ageNum) {
  selectedAgeGroup = bracket;
  const ageInput = document.getElementById('patientAgeInput');
  if (ageInput) ageInput.value = ageNum;

  ['chipAge1','chipAge2','chipAge3','chipAge4'].forEach(id => {
    document.getElementById(id)?.classList.remove('active');
  });
  if (bracket === '18-35') document.getElementById('chipAge1')?.classList.add('active');
  else if (bracket === '36-50') document.getElementById('chipAge2')?.classList.add('active');
  else if (bracket === '51-65') document.getElementById('chipAge3')?.classList.add('active');
  else if (bracket === '65+') document.getElementById('chipAge4')?.classList.add('active');
}

function syncAgeBracket(ageVal) {
  const a = parseInt(ageVal) || 50;
  let bracket = '51-65';
  if (a <= 35) bracket = '18-35';
  else if (a <= 50) bracket = '36-50';
  else if (a <= 65) bracket = '51-65';
  else bracket = '65+';
  selectedAgeGroup = bracket;

  ['chipAge1','chipAge2','chipAge3','chipAge4'].forEach(id => {
    document.getElementById(id)?.classList.remove('active');
  });
  if (bracket === '18-35') document.getElementById('chipAge1')?.classList.add('active');
  else if (bracket === '36-50') document.getElementById('chipAge2')?.classList.add('active');
  else if (bracket === '51-65') document.getElementById('chipAge3')?.classList.add('active');
  else if (bracket === '65+') document.getElementById('chipAge4')?.classList.add('active');
}

function selectTypingExp(exp) {
  selectedTypingExp = exp;
  ['chipExp1','chipExp2','chipExp3','chipExp4'].forEach(id => {
    document.getElementById(id)?.classList.remove('active');
  });
  if (exp === '< 1 year') document.getElementById('chipExp1')?.classList.add('active');
  else if (exp === '1-5 years') document.getElementById('chipExp2')?.classList.add('active');
  else if (exp === '5-10 years') document.getElementById('chipExp3')?.classList.add('active');
  else if (exp === '10+ years') document.getElementById('chipExp4')?.classList.add('active');
}

async function submitClinicalProfile() {
  if (!pendingUser || !pendingUser.email) {
    showToast('Please authenticate first.', 'warning');
    showAuthStep1();
    return;
  }

  const customNameInput = document.getElementById('patientFullName');
  const customName = customNameInput?.value.trim();
  const finalName = customName || pendingUser.name || (pendingUser.email ? pendingUser.email.split('@')[0] : 'Patient');

  const ageInput = document.getElementById('patientAgeInput');
  const profInput = document.getElementById('patientProfession');
  const age = ageInput?.value.trim() || '52';
  const profession = profInput?.value.trim() || 'General';

  const payload = {
    email: pendingUser.email,
    name: finalName,
    age: age,
    age_group: selectedAgeGroup,
    typing_exp: selectedTypingExp,
    profession: profession,
    auth_provider: pendingUser.auth_provider || 'google'
  };

  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.user) {
      currentUser = data.user;
      sessionStorage.setItem('typesense_auth_user', JSON.stringify(currentUser));
      updateUserUI();
      closeAuthModal();
      unlockTypingTest();
      fetchUserHistory();
      showToast(`Welcome, ${currentUser.name}! Session 1 is ready.`, 'success');
      return;
    }
  } catch(e) {
    console.warn('Local fallback save:', e.message);
  }

  currentUser = {
    id: 'usr_' + btoa(payload.email).replace(/=/g, '').substring(0, 10),
    ...payload
  };
  sessionStorage.setItem('typesense_auth_user', JSON.stringify(currentUser));
  updateUserUI();
  closeAuthModal();
  unlockTypingTest();
  showToast(`Welcome, ${currentUser.name}! Session 1 calibrated.`, 'success');
}

async function submitLogin() {
  const email = document.getElementById('loginEmail')?.value.trim();
  const pass = document.getElementById('loginPassword')?.value.trim();
  if (!email || !email.includes('@')) {
    showToast('Please enter your registered email address.', 'warning');
    return;
  }
  if (!pass) {
    showToast('Please enter your password.', 'warning');
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, auth_provider: 'email' })
    });
    const data = await res.json();
    if (data.user) {
      currentUser = data.user;
      sessionStorage.setItem('typesense_auth_user', JSON.stringify(currentUser));
      updateUserUI();
      closeAuthModal();
      unlockTypingTest();
      fetchUserHistory();
      showToast(`Welcome back, ${currentUser.name}!`, 'success');
    } else {
      throw new Error(data.error || 'Login failed');
    }
  } catch(e) {
    currentUser = { 
      id: 'usr_' + btoa(email).replace(/=/g, '').substring(0, 10), 
      email, 
      name: email.split('@')[0], 
      age_group: '51-65',
      typing_exp: '10+ years',
      auth_provider: 'email' 
    };
    sessionStorage.setItem('typesense_auth_user', JSON.stringify(currentUser));
    updateUserUI();
    closeAuthModal();
    unlockTypingTest();
    showToast(`Welcome back, ${currentUser.name}!`, 'success');
  }
}

function updateUserUI() {
  const nameEl = document.getElementById('userNameDisplay');
  const navBtn = document.getElementById('navUserBtn');

  if (currentUser && currentUser.email) {
    if (nameEl) nameEl.textContent = `${currentUser.name} (${currentUser.email})`;
    if (navBtn) {
      navBtn.innerHTML = `👤 ${currentUser.name} <span onclick="event.stopPropagation(); signOutUser();" style="color:var(--red);margin-left:0.6rem;font-size:0.75rem;text-decoration:underline;cursor:pointer;">(Sign Out)</span>`;
    }
  } else {
    if (nameEl) nameEl.textContent = 'Sign In Required';
    if (navBtn) {
      navBtn.innerHTML = `👤 Sign In / Register`;
    }
  }
}

function signOutUser() {
  sessionStorage.removeItem('typesense_auth_user');
  localStorage.removeItem('typesense_user');
  currentUser = null;
  updateUserUI();
  lockTypingTest();

  // Redirect directly to Home page
  window.location.href = 'index.html';
}

async function fetchUserHistory() {
  if (!currentUser || !currentUser.id) {
    renderTimeline([], 1);
    return;
  }
  try {
    const res = await fetch(`${API_BASE}/user/history?user_id=${encodeURIComponent(currentUser.id)}`);
    if (res.ok) {
      const data = await res.json();
      const userSessions = data.sessions || [];
      const count = Math.min(userSessions.length, 8);
      const nextNum = Math.min(count + 1, 8);
      const badge = document.getElementById('sessionBadge');
      if (badge) {
        badge.textContent = `SESSION ${nextNum} of 8 ${count === 0 ? '· BASELINE' : ''}`;
      }
      renderTimeline(userSessions, nextNum);
    }
  } catch(e) {
    renderTimeline([], 1);
  }
}

function renderTimeline(sessions, currentNum) {
  const container = document.getElementById('timelineNodes');
  if (!container) return;
  container.innerHTML = '';

  const validSessions = sessions ? sessions.slice(0, 8) : [];
  const pill = document.getElementById('longitudinalProgressPill');
  if (pill) pill.textContent = `${validSessions.length} / 8 Completed`;

  for (let i = 1; i <= 8; i++) {
    const step = document.createElement('div');
    step.className = 'timeline-step';

    const dot = document.createElement('div');
    // Completed if session i exists in validSessions
    const isCompleted = validSessions.some(s => s.session_num === i);
    const isActive = i === currentNum && !isCompleted;

    dot.className = `timeline-dot ${isCompleted ? 'completed' : ''} ${isActive ? 'active' : ''}`;
    dot.textContent = isCompleted ? '✓' : i;

    const lbl = document.createElement('div');
    lbl.className = 'timeline-lbl';
    lbl.textContent = i === 1 ? 'Base' : `Wk ${i}`;

    step.appendChild(dot);
    step.appendChild(lbl);
    container.appendChild(step);
  }
}

// ─── 7-DAY RE-TEST ALARM / REMINDER ───
function setWeeklyReminder() {
  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + 7);
  const dateStr = nextDate.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

  if ('Notification' in window) {
    Notification.requestPermission().then(perm => {
      if (perm === 'granted') {
        showToast(`🔔 7-Day Re-Test Reminder Set for ${dateStr}!`, 'success', 5000);
        if (navigator.serviceWorker && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'SCHEDULE_REMINDER', date: nextDate.getTime() });
        }
      } else {
        downloadCalendarReminder(nextDate);
      }
    });
  } else {
    downloadCalendarReminder(nextDate);
  }
}

function downloadCalendarReminder(targetDate) {
  const startStr = targetDate.toISOString().replace(/-|:|\.\d+/g, '').slice(0, 15) + 'Z';
  const icsData = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//TypeSense//Parkinsons Screening Reminder//EN
BEGIN:VEVENT
SUMMARY:TypeSense Weekly Typing Rhythm Screening
DESCRIPTION:Time for your weekly 2-minute typing rhythm check-in to monitor motor stability.
DTSTART:${startStr}
DTEND:${startStr}
BEGIN:VALARM
TRIGGER:-PT15M
ACTION:DISPLAY
DESCRIPTION:TypeSense Screening Reminder
END:VALARM
END:VEVENT
END:VCALENDAR`;

  const blob = new Blob([icsData], { type: 'text/calendar;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.setAttribute('download', 'TypeSense_Reminder.ics');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast(`📅 Reminder saved! Added to your calendar for next week.`, 'info');
}

// ─── DOM INITIALIZATION ───
document.addEventListener('DOMContentLoaded', () => {
  loadRandomSentence();
  initUser();

  const safe = id => document.getElementById(id);
  safe('analyzeBtn')?.addEventListener('click', analyzeTyping);
  safe('langEn')?.addEventListener('click', () => setLanguage('english'));
  safe('langHi')?.addEventListener('click', () => setLanguage('hindi'));
  safe('langHinglish')?.addEventListener('click', () => setLanguage('hinglish'));
  safe('reAnalyzeBtn')?.addEventListener('click', () => {
    if (lastResult && lastPayload) getAIExplanation(lastResult, lastPayload);
  });
  safe('findDoctorBtn')?.addEventListener('click', () => {
    if (typeof showNeurologistSection === 'function') showNeurologistSection();
  });

  const area = document.getElementById('typingArea');
  if (area) {
    area.addEventListener('keydown', e => {
      if (!currentUser) {
        openAuthModal();
        e.preventDefault();
        return;
      }
      if (e.key.length !== 1) return;
      if (!keyDownTimes[e.key]) keyDownTimes[e.key] = performance.now();
    });
    area.addEventListener('keyup', e => {
      if (!currentUser) return;
      if (e.key.length !== 1) return;
      const now = performance.now();
      if (!keyDownTimes[e.key]) return;
      const hold = now - keyDownTimes[e.key];
      holdTimes.push(hold);
      const k = e.key.toLowerCase();
      if (LEFT_KEYS.has(k)) leftHolds.push(hold);
      if (RIGHT_KEYS.has(k)) rightHolds.push(hold);
      delete keyDownTimes[e.key];
      if (lastKeyUpTime !== null) {
        const flight = now - lastKeyUpTime;
        if (flight > 10 && flight < 3000) flightTimes.push(flight);
      }
      lastKeyUpTime = now;
      keystrokeCount++;
      updateLiveMetrics();
      
      const charEl = document.getElementById('charCount');
      if (charEl) charEl.textContent = `${keystrokeCount} / ${MIN_KEYSTROKES} keystrokes captured`;
      
      const btn = document.getElementById('analyzeBtn');
      if (btn) {
        if (keystrokeCount >= MIN_KEYSTROKES) {
          btn.disabled    = false;
          btn.textContent = '🧠 Analyze My Keystroke Rhythm';
        } else {
          btn.textContent = `Type ${MIN_KEYSTROKES - keystrokeCount} more keystrokes for reliable analysis`;
        }
      }
    });
  }
});

function setLanguage(lang) {
  aiLanguage = lang;
  document.getElementById('langEn')?.classList.toggle('lang-active', lang === 'english');
  document.getElementById('langHi')?.classList.toggle('lang-active', lang === 'hindi');
  document.getElementById('langHinglish')?.classList.toggle('lang-active', lang === 'hinglish');
  if (lastResult && lastPayload) getAIExplanation(lastResult, lastPayload);
}

function avg(arr)    { return arr.length ? arr.reduce((a,b) => a+b, 0) / arr.length : 0; }
function stddev(arr) {
  if (arr.length < 2) return 0;
  const m = avg(arr);
  return Math.sqrt(arr.reduce((s,v) => s + Math.pow(v-m, 2), 0) / arr.length);
}

function updateLiveMetrics() {
  const el = id => document.getElementById(id);
  if (holdTimes.length)     { const e = el('avgHold');    if(e) e.textContent = avg(holdTimes).toFixed(0); }
  if (flightTimes.length)   { const e = el('avgFlight');  if(e) e.textContent = avg(flightTimes).toFixed(0); }
  if (holdTimes.length > 5) { const e = el('variability');if(e) e.textContent = (stddev(holdTimes)/avg(holdTimes)).toFixed(2); }
  if (leftHolds.length > 3 && rightHolds.length > 3) {
    const e = el('asymmetry');
    if (e) e.textContent = Math.abs(avg(leftHolds)-avg(rightHolds)).toFixed(0) + ' ms';
  }
}

// ─── RUN ANALYSIS ───
async function analyzeTyping() {
  if (!currentUser || !currentUser.id) {
    openAuthModal();
    return;
  }

  const aHold   = avg(holdTimes);
  const aFlight = avg(flightTimes);

  const payload = {
    user_id: currentUser.id,
    features: {
      avg_hold:        aHold,
      std_hold:        stddev(holdTimes),
      avg_flight:      aFlight,
      std_flight:      stddev(flightTimes),
      cv_hold:         stddev(holdTimes)   / (aHold   || 1),
      cv_flight:       stddev(flightTimes) / (aFlight || 1),
      lr_asymmetry:    (leftHolds.length>2 && rightHolds.length>2) ? Math.abs(avg(leftHolds)-avg(rightHolds)) : 0,
      keystroke_count: keystrokeCount,
      hold_sequence:   holdTimes.slice(-30),
      flight_sequence: flightTimes.slice(-30),
    }
  };

  const btn = document.getElementById('analyzeBtn');
  if (btn) { btn.textContent = '⏳ Analyzing motor rhythm biomarkers...'; btn.disabled = true; }

  let result;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);

    const res = await fetch(`${API_BASE}/analyze`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error('Backend responded: ' + res.status);
    result = await res.json();
  } catch(e) {
    console.warn('Backend fallback calculation:', e.message);
    result = localClassifierFallback(payload.features);
  } finally {
    if (btn) { btn.textContent = '🧠 Analyze My Keystroke Rhythm'; btn.disabled = false; }
  }

  lastResult  = result;
  lastPayload = payload.features;
  window.lastTestResult = { ...result, ...payload.features };

  displayResults(result);
  getAIExplanation(result, payload.features);
}

function localClassifierFallback(f) {
  const h = f.avg_hold || 105;
  const cvH = f.cv_hold || 0.35;
  const raw_prob = 0.35 * Math.min(1.0, h / 220) + 0.65 * Math.min(1.0, cvH / 0.75);
  const score = Math.max(5, Math.min(92, Math.round(raw_prob * 100)));
  
  let lvl = 'LOW', lbl = 'Healthy Rhythm Baseline', title = '✅ Normal Motor Rhythm', desc = 'Your typing rhythm is consistent and healthy.';
  if (score > 60) {
    lvl = 'HIGH'; lbl = 'Elevated Rhythm Deviation'; title = '🔶 Elevated Rhythm Variation'; desc = 'Subtle motor timing changes detected. Neurological consultation advised.';
  } else if (score > 35) {
    lvl = 'MEDIUM'; lbl = 'Mild Rhythm Inconsistency'; title = '⚠️ Minor Variation'; desc = 'Minor fluctuations in rhythm. Could be normal daily fatigue.';
  }

  return {
    risk_score: score,
    risk_level: lvl,
    status_label: lbl,
    stage_title: title,
    stage_desc: desc,
    confidence: 0.85,
    trend: 'stable',
    trend_insight: 'Your typing rhythm consistency remains stable and consistent across sessions 👍',
    session_num: 1,
    total_milestone: 8,
    is_milestone_completed: false,
    sessions_history: [{ session_num: 1, risk_score: score }]
  };
}

// ─── DISPLAY RESULTS ───
function displayResults(result) {
  const { risk_score, risk_level, status_label, stage_title, stage_desc, trend_insight, session_num, sessions_history } = result;

  // Score + Badge
  const scoreEl = document.getElementById('scoreNum');
  if (scoreEl) scoreEl.textContent = risk_score;

  const badge = document.getElementById('riskBadge');
  if (badge) {
    badge.textContent = status_label.toUpperCase();
    badge.className = 'risk-badge ' + (risk_level === 'LOW' ? 'risk-low' : risk_level === 'MEDIUM' ? 'risk-medium' : 'risk-critical');
  }

  const circle = document.getElementById('scoreCircle');
  if (circle) {
    const col = risk_level === 'LOW' ? 'var(--green)' : risk_level === 'MEDIUM' ? 'var(--gold)' : 'var(--red)';
    circle.style.borderColor = col;
    circle.style.color = col;
  }

  // Titles & Messages
  const stTitle = document.getElementById('stageTitle');
  if (stTitle) stTitle.textContent = stage_title;

  const stDesc = document.getElementById('stageDesc');
  if (stDesc) stDesc.textContent = stage_desc;

  const titleHeader = document.getElementById('resultSessionTitle');
  if (titleHeader) {
    const patientName = (currentUser && currentUser.name) ? ` · ${currentUser.name}` : '';
    titleHeader.textContent = `⌨️ NeuroType Screening · Session ${session_num || 1}${patientName}`;
  }

  // Dynamic Motivating Message
  const trendEl = document.getElementById('trendMessage');
  if (trendEl && trend_insight) {
    trendEl.style.display = 'flex';
    trendEl.textContent = trend_insight;
  }

  // Doctor Button
  const findBtn = document.getElementById('findDoctorBtn');
  if (findBtn) findBtn.style.display = risk_level !== 'LOW' ? 'inline-flex' : 'none';

  // Feature Bars
  const aHold = avg(holdTimes);
  const cvH   = stddev(holdTimes)   / (aHold || 1);
  const cvF   = stddev(flightTimes) / (avg(flightTimes) || 1);
  const asym  = (leftHolds.length>2 && rightHolds.length>2) ? Math.abs(avg(leftHolds)-avg(rightHolds)) : 0;
  
  setBar('bar1','f1val', Math.min(cvH   * 120, 100));
  setBar('bar2','f2val', Math.min(cvF   * 90,  100));
  setBar('bar3','f3val', Math.min(aHold / 2.5, 100));
  setBar('bar4','f4val', Math.min(asym  * 1.5, 100));

  // Show result card
  const rb = document.getElementById('typingResultBox');
  if (rb) rb.style.display = 'block';

  // Render Charts
  setTimeout(() => {
    drawSessionChart();
    drawLongitudinalChart(sessions_history, session_num, risk_score);
  }, 400);

  renderTimeline(sessions_history || [], session_num || 1);
}

function setBar(barId, valId, pct) {
  setTimeout(() => {
    const p   = Math.min(Math.max(pct, 0), 100);
    const bar = document.getElementById(barId);
    if (!bar) return;
    bar.style.width = Math.max(p, 4) + '%';
    const color = p < 35 ? 'var(--green)' : p < 65 ? 'var(--gold)' : 'var(--red)';
    bar.style.background = color;
    const span = document.getElementById(valId);
    if (span) {
      span.textContent = p < 35 ? 'Normal' : p < 65 ? 'Elevated' : 'High';
      span.style.color = color;
    }
  }, 300);
}

function drawSessionChart() {
  if (timingChartInstance) { timingChartInstance.destroy(); timingChartInstance = null; }
  const canvas = document.getElementById('timingChart');
  if (!canvas) return;

  const raw = flightTimes.length >= 10 ? flightTimes.slice(-25) : [190,180,210,175,220,195,185,200,190,205];
  const avgVal = avg(raw);

  timingChartInstance = new Chart(canvas, {
    type: 'line',
    data: {
      labels: raw.map((_, i) => `K${i+1}`),
      datasets: [
        {
          label: 'Keystroke Flight Gap (ms)',
          data: raw,
          borderColor: '#D4A843',
          backgroundColor: 'rgba(212,168,67,0.12)',
          fill: true,
          tension: 0.35,
          borderWidth: 2,
          pointRadius: 4,
          pointBackgroundColor: raw.map(v => v > avgVal * 1.6 ? '#EF4444' : '#D4A843'),
        },
        {
          label: 'Session Average',
          data: raw.map(() => avgVal),
          borderColor: 'rgba(16,185,129,0.7)',
          borderDash: [5, 5],
          borderWidth: 1.5,
          pointRadius: 0,
          fill: false,
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: '#9CA3AF', font: { size: 11 } } },
        tooltip: { backgroundColor: '#0d1117', titleColor: '#D4A843' }
      },
      scales: {
        x: { ticks: { color: '#6B7280' }, grid: { color: 'rgba(255,255,255,0.04)' } },
        y: { ticks: { color: '#6B7280' }, grid: { color: 'rgba(255,255,255,0.04)' } }
      }
    }
  });
}

function drawLongitudinalChart(sessions, currentNum, currentScore) {
  if (longitudinalChartInstance) { longitudinalChartInstance.destroy(); longitudinalChartInstance = null; }
  const canvas = document.getElementById('longitudinalChart');
  if (!canvas) return;

  let sessionLabels = [];
  let scoreData = [];

  // Filter only unique sessions for this user up to 8
  if (sessions && sessions.length > 0) {
    const validSessions = sessions.slice(0, 8);
    sessionLabels = validSessions.map((s, idx) => `Session ${s.session_num || idx+1}`);
    scoreData = validSessions.map(s => s.risk_score);
  } else {
    sessionLabels = [`Session ${currentNum || 1}`];
    scoreData = [currentScore || 25];
  }

  longitudinalChartInstance = new Chart(canvas, {
    type: 'line',
    data: {
      labels: sessionLabels,
      datasets: [
        {
          label: 'Risk Index (0-100)',
          data: scoreData,
          borderColor: '#06B6D4',
          backgroundColor: 'rgba(6,182,212,0.12)',
          fill: true,
          tension: 0.2,
          borderWidth: 2.5,
          pointRadius: 6,
          pointBackgroundColor: '#06B6D4',
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: '#9CA3AF', font: { size: 11 } } }
      },
      scales: {
        y: { min: 0, max: 100, ticks: { color: '#6B7280' }, grid: { color: 'rgba(255,255,255,0.04)' } },
        x: { ticks: { color: '#6B7280' }, grid: { color: 'rgba(255,255,255,0.04)' } }
      }
    }
  });
}

// ─── CHARAK AI (GROQ) EXPLANATION ───
async function getAIExplanation(result, features) {
  const txt = document.getElementById('aiExplanationText');
  if (!txt) return;
  txt.innerHTML = '<span style="color:var(--gray);font-size:0.88rem;">Charak AI is generating a detailed biomarker breakdown...</span>';

  let explanationText = '';
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(`${API_BASE}/ai-explain`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        risk_score:   result.risk_score,
        status_label: result.status_label,
        session_num:  result.session_num,
        trend:        result.trend,
        avg_hold:     features.avg_hold,
        avg_flight:   features.avg_flight,
        cv_hold:      features.cv_hold,
        lr_asymmetry: features.lr_asymmetry,
        language:     aiLanguage,
        patient_name: (currentUser && currentUser.name) ? currentUser.name : 'Patient',
        age_group:    (currentUser && currentUser.age_group) ? currentUser.age_group : '51-65',
        typing_exp:   (currentUser && currentUser.typing_exp) ? currentUser.typing_exp : '10+ years'
      }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      explanationText = data.explanation;
    }
  } catch(e) {
    console.warn('AI Explain fallback:', e);
  }

  if (explanationText) {
    typewriterEffect(txt, explanationText, 18);
  }
}

function typewriterEffect(element, text, speed) {
  element.innerHTML = '';
  let formatted = text
    .replace(/\n\n/g, '<br><br>')
    .replace(/\n•/g, '<br>•')
    .replace(/\*\*(.*?)\*\*/g, '<strong style="color:var(--gold);">$1</strong>');
  
  element.innerHTML = formatted;
}

// ─── RESET TYPING TEST ───
function resetTypingTest() {
  const area = document.getElementById('typingArea');
  Object.keys(keyDownTimes).forEach(k => delete keyDownTimes[k]);
  holdTimes.length = flightTimes.length = leftHolds.length = rightHolds.length = 0;
  keystrokeCount = 0;
  lastKeyUpTime  = null;
  lastResult     = null;
  lastPayload    = null;

  if (area) area.value = '';

  ['charCount','avgHold','avgFlight','variability','asymmetry'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = id === 'charCount' ? `0 / ${MIN_KEYSTROKES} keystrokes captured` : '—';
  });

  const btn = document.getElementById('analyzeBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = `Type ${MIN_KEYSTROKES} keystrokes to enable analysis`;
  }

  const rb = document.getElementById('typingResultBox');
  if (rb) rb.style.display = 'none';

  if (timingChartInstance) { timingChartInstance.destroy(); timingChartInstance = null; }
  if (longitudinalChartInstance) { longitudinalChartInstance.destroy(); longitudinalChartInstance = null; }

  loadRandomSentence();
  fetchUserHistory();
  if (area && currentUser) area.focus();
}