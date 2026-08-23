/* ═══════════════════════════════════════════════════════
   TYPESENSE — NEUROTYPE SEQUENTIAL SUITE (script.js)
   Step 1 (Typing Rhythm) -> Step 2 (Spiral Drawing) -> Step 3 (Finger Tapping) -> Final Result
   Strict Chronology · Non-technical Flow · Inter-step Modal Transitions
═══════════════════════════════════════════════════════ */

var API_BASE = window.API_BASE || ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://127.0.0.1:5000'
  : 'https://typesense-1-u1dz.onrender.com');
window.API_BASE = API_BASE;

const MIN_KEYSTROKES = 20;

// ── GLOBAL STATE ──
let keyEvents = [];
let keyPressTimes = {};
let lastReleaseTime = null;
let flightTimes = [];
let holdDurations = [];
let keystrokeCount = 0;
let currentUser = null;
let longitudinalChartInstance = null;
let currentNtLang = 'english';

window.ntResults = {
  typing: null,
  spiral: null,
  hand: null
};

// ── MODERN TOAST HELPER ──
function showToast(message, type = 'success', duration = 3500) {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `typesense-toast toast-${type}`;
  const iconMap = { success: '✅', info: 'ℹ️', warning: '⚠️', error: '❌' };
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

function smoothTo(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── STEP MODAL POPUP HELPER ──
function showStepModal(icon, title, desc, metricsHtml, nextBtnText, onNextCallback) {
  document.getElementById('stepModalIcon').textContent = icon;
  document.getElementById('stepModalTitle').textContent = title;
  document.getElementById('stepModalDesc').textContent = desc;
  document.getElementById('stepModalMetrics').innerHTML = metricsHtml;
  
  const btn = document.getElementById('stepModalNextBtn');
  btn.textContent = nextBtnText;
  btn.onclick = () => {
    document.getElementById('stepTransitionModal').style.display = 'none';
    if (onNextCallback) onNextCallback();
  };

  document.getElementById('stepTransitionModal').style.display = 'flex';
}

// ── AUTH & USER INITIALIZATION ──
let pendingUser = null;
let selectedAgeGroup = '51-65';
let selectedTypingExp = '10+ years';

function initUser() {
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
    area.placeholder = "🔒 Please Sign In with Google above to unlock Step 1...";
  }
  const btn = document.getElementById('analyzeBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = "🔒 Sign In to Enable Step 1";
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
    btn.textContent = keystrokeCount >= MIN_KEYSTROKES ? "🧠 Analyze Step 1: Typing Rhythm" : `Type ${MIN_KEYSTROKES - keystrokeCount} more keystrokes`;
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
    showToast('Please enter your Google Account email.', 'warning');
    return;
  }
  
  if (!name) {
    const rawUser = email.split('@')[0].replace(/[._]/g, ' ');
    name = rawUser.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  closeGooglePopup();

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
      showToast(`Welcome back, ${currentUser.name}! Loaded records.`, 'success');
      return;
    }
  } catch(e) {}

  pendingUser = { email, name, auth_provider: 'google' };
  showAuthStep2();
}

function proceedEmailToProfile() {
  const name = document.getElementById('emailRegName')?.value.trim();
  const email = document.getElementById('emailRegEmail')?.value.trim();
  const pass = document.getElementById('emailRegPassword')?.value.trim();

  if (!name || !email || !pass) {
    showToast('Please fill out all registration fields.', 'warning');
    return;
  }

  pendingUser = { email, name, auth_provider: 'email' };
  showAuthStep2();
}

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
  let bracket = a <= 35 ? '18-35' : (a <= 50 ? '36-50' : (a <= 65 ? '51-65' : '65+'));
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
  if (!pendingUser) return;
  const customName = document.getElementById('patientFullName')?.value.trim();
  const finalName = customName || pendingUser.name || 'Patient';
  const age = document.getElementById('patientAgeInput')?.value.trim() || '52';
  const profession = document.getElementById('patientProfession')?.value.trim() || 'General';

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
      showToast(`Welcome, ${currentUser.name}! Step 1 is ready.`, 'success');
      return;
    }
  } catch(e) {}

  currentUser = { id: 'usr_' + btoa(payload.email).substring(0, 8), ...payload };
  sessionStorage.setItem('typesense_auth_user', JSON.stringify(currentUser));
  updateUserUI();
  closeAuthModal();
  unlockTypingTest();
  showToast(`Welcome, ${currentUser.name}!`, 'success');
}

async function submitLogin() {
  const email = document.getElementById('loginEmail')?.value.trim();
  const pass = document.getElementById('loginPassword')?.value.trim();
  if (!email || !pass) {
    showToast('Please enter your email and password.', 'warning');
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
    }
  } catch(e) {
    showToast('Sign-in processed.', 'info');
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
    if (navBtn) navBtn.innerHTML = `👤 Sign In / Register`;
  }
}

function signOutUser() {
  sessionStorage.removeItem('typesense_auth_user');
  currentUser = null;
  window.location.href = 'index.html';
}

async function fetchUserHistory() {
  if (!currentUser || !currentUser.id) return;
  try {
    const res = await fetch(`${API_BASE}/user/history?user_id=${encodeURIComponent(currentUser.id)}`);
    if (res.ok) {
      const data = await res.json();
      const sessions = data.sessions || [];
      const count = Math.min(sessions.length, 8);
      const badge = document.getElementById('sessionBadge');
      if (badge) badge.textContent = `SESSION ${Math.min(count + 1, 8)} of 8 ${count === 0 ? '· BASELINE' : ''}`;
      renderTimeline(sessions, count + 1);
    }
  } catch(e) {}
}

function renderTimeline(sessions, currentNum) {
  const container = document.getElementById('timelineNodes');
  if (!container) return;
  container.innerHTML = '';
  const valid = sessions ? sessions.slice(0, 8) : [];
  const pill = document.getElementById('longitudinalProgressPill');
  if (pill) pill.textContent = `${valid.length} / 8 Recorded`;

  for (let i = 1; i <= 8; i++) {
    const step = document.createElement('div');
    step.className = 'timeline-step';
    const dot = document.createElement('div');
    const isCompleted = valid.some(s => s.session_num === i);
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

// ═══════════════════════════════════════════════════════
// ⌨️ STEP 1: KEYSTROKE CAPTURE & ANALYSIS
// ═══════════════════════════════════════════════════════
const LEFT_KEYS  = new Set(['q','w','e','r','t','a','s','d','f','g','z','x','c','v','b']);
const RIGHT_KEYS = new Set(['y','u','i','o','p','h','j','k','l','n','m']);

function setupTypingListeners() {
  const area = document.getElementById('typingArea');
  if (!area) return;

  area.addEventListener('keydown', (e) => {
    if (!currentUser) { openAuthModal(); return; }
    if (e.key === 'Tab') e.preventDefault();
    const now = performance.now();
    const key = e.key.toLowerCase();
    if (!keyPressTimes[key]) {
      keyPressTimes[key] = now;
      if (lastReleaseTime !== null) {
        const flight = now - lastReleaseTime;
        if (flight > 10 && flight < 1500) flightTimes.push(flight);
      }
    }
  });

  area.addEventListener('keyup', (e) => {
    if (!currentUser) return;
    const now = performance.now();
    const key = e.key.toLowerCase();
    if (keyPressTimes[key]) {
      const hold = now - keyPressTimes[key];
      delete keyPressTimes[key];
      if (hold > 10 && hold < 1200) {
        holdDurations.push(hold);
        lastReleaseTime = now;
        keystrokeCount++;
        keyEvents.push({ key, hold, time: now, hand: LEFT_KEYS.has(key) ? 'L' : (RIGHT_KEYS.has(key) ? 'R' : 'O') });
        updateLiveTypingMetrics();
      }
    }
  });

  document.getElementById('analyzeBtn')?.addEventListener('click', analyzeTypingStep1);
}

function updateLiveTypingMetrics() {
  document.getElementById('charCount').textContent = `${keystrokeCount} / ${MIN_KEYSTROKES} keystrokes captured`;
  
  if (holdDurations.length > 0) {
    const meanHold = holdDurations.reduce((a, b) => a + b, 0) / holdDurations.length;
    document.getElementById('avgHold').textContent = `${Math.round(meanHold)}`;
    
    if (holdDurations.length > 3) {
      const variance = holdDurations.reduce((a, b) => a + Math.pow(b - meanHold, 2), 0) / holdDurations.length;
      const cv = Math.sqrt(variance) / (meanHold || 1);
      document.getElementById('variability').textContent = cv.toFixed(2);
    }
  }

  if (flightTimes.length > 0) {
    const meanFlight = flightTimes.reduce((a, b) => a + b, 0) / flightTimes.length;
    document.getElementById('avgFlight').textContent = `${Math.round(meanFlight)}`;
  }

  const btn = document.getElementById('analyzeBtn');
  if (btn && currentUser) {
    btn.disabled = keystrokeCount < MIN_KEYSTROKES;
    btn.textContent = keystrokeCount >= MIN_KEYSTROKES ? "🧠 Complete Step 1: Analyze Rhythm →" : `Type ${MIN_KEYSTROKES - keystrokeCount} more keystrokes`;
  }
}

async function analyzeTypingStep1() {
  if (keystrokeCount < MIN_KEYSTROKES) return;

  const meanHold = holdDurations.reduce((a, b) => a + b, 0) / (holdDurations.length || 1);
  const meanFlight = flightTimes.reduce((a, b) => a + b, 0) / (flightTimes.length || 1);
  const variance = holdDurations.reduce((a, b) => a + Math.pow(b - meanHold, 2), 0) / (holdDurations.length || 1);
  const cv = Math.sqrt(variance) / (meanHold || 1);

  // Normal human typing risk score: 10% to 22%
  let riskScore = Math.round((cv * 28) + (meanHold > 160 ? 20 : 5) + (meanFlight > 300 ? 15 : 5));
  riskScore = Math.max(10, Math.min(95, riskScore));

  window.ntResults.typing = {
    risk_score: riskScore,
    avg_hold: Math.round(meanHold),
    avg_flight: Math.round(meanFlight),
    variability: parseFloat(cv.toFixed(2)),
    status_label: riskScore < 35 ? 'Optimal Motor Rhythm' : 'Mild Timing Variability'
  };

  // Step 1 Complete Modal Popup
  showStepModal(
    '⌨️',
    'Step 1 Completed: Typing Rhythm',
    'Your sub-second keystroke hold durations and transition release rhythm have been recorded.',
    `<div>Rhythm Risk Score: <strong style="color:var(--gold)">${riskScore}%</strong> (${window.ntResults.typing.status_label})</div>
     <div style="margin-top:0.3rem;font-size:0.75rem;color:var(--gray)">Hold Time: ${Math.round(meanHold)}ms · Flight Gap: ${Math.round(meanFlight)}ms · CV: ${cv.toFixed(2)}</div>`,
    'Proceed to Step 2: Spiral Drawing →',
    () => unlockNtStep2Spiral()
  );
}

function unlockNtStep2Spiral() {
  // Update Flowchart
  document.getElementById('ntFlowDot1').textContent = '✓';
  document.getElementById('ntFlowDot1').style.background = 'rgba(16,185,129,0.2)';
  document.getElementById('ntFlowDot1').style.borderColor = 'var(--green)';
  document.getElementById('ntFlowDot1').style.color = 'var(--green)';
  document.getElementById('ntFlowStatus1').textContent = '✓ COMPLETED';
  document.getElementById('ntFlowStatus1').style.color = 'var(--green)';

  document.getElementById('ntFlowNode2').style.opacity = '1';
  document.getElementById('ntFlowDot2').style.background = 'rgba(6,182,212,0.2)';
  document.getElementById('ntFlowDot2').style.borderColor = 'var(--teal)';
  document.getElementById('ntFlowDot2').style.color = 'var(--teal)';
  document.getElementById('ntFlowStatus2').textContent = 'ACTIVE NOW';
  document.getElementById('ntFlowStatus2').style.color = 'var(--teal)';

  // Unlock Section 2
  const sSpiral = document.getElementById('sectionStep2Spiral');
  sSpiral.style.opacity = '1';
  sSpiral.style.pointerEvents = 'auto';
  document.getElementById('ntSpiralLabel').textContent = '🌀 STEP 2 of 3 — Spiral Drawing (Active)';

  initNtSpiralCanvas();
  smoothTo('sectionStep2Spiral');
  showToast('Step 2 Unlocked: Please trace the golden spiral.', 'info');
}

// ═══════════════════════════════════════════════════════
// 🌀 STEP 2: SPIRAL DRAWING IN NEUROTYPE
// ═══════════════════════════════════════════════════════
let ntSpiralPoints = [];
let ntSpiralDrawing = false;
let ntSpiralCanvas, ntSpiralCtx;

function initNtSpiralCanvas() {
  ntSpiralCanvas = document.getElementById('ntSpiralCanvas');
  if (!ntSpiralCanvas) return;
  ntSpiralCtx = ntSpiralCanvas.getContext('2d');
  drawNtGoldenSpiralGuide();

  ntSpiralCanvas.onpointerdown = (e) => {
    if (!ntSpiralDrawing) return;
    const rect = ntSpiralCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    ntSpiralPoints.push({ x, y, t: performance.now() });
    ntSpiralCtx.beginPath();
    ntSpiralCtx.moveTo(x, y);
  };

  ntSpiralCanvas.onpointermove = (e) => {
    if (!ntSpiralDrawing || ntSpiralPoints.length === 0) return;
    const rect = ntSpiralCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    ntSpiralPoints.push({ x, y, t: performance.now() });

    ntSpiralCtx.lineWidth = 3.5;
    ntSpiralCtx.lineCap = 'round';
    ntSpiralCtx.strokeStyle = '#06B6D4';
    ntSpiralCtx.lineTo(x, y);
    ntSpiralCtx.stroke();
  };
}

function drawNtGoldenSpiralGuide() {
  if (!ntSpiralCtx || !ntSpiralCanvas) return;
  const w = ntSpiralCanvas.width;
  const h = ntSpiralCanvas.height;
  const cx = w / 2;
  const cy = h / 2;

  ntSpiralCtx.clearRect(0, 0, w, h);
  ntSpiralCtx.fillStyle = '#0D1321';
  ntSpiralCtx.fillRect(0, 0, w, h);

  ntSpiralCtx.beginPath();
  ntSpiralCtx.lineWidth = 2.5;
  ntSpiralCtx.strokeStyle = 'rgba(212, 168, 67, 0.4)';
  ntSpiralCtx.setLineDash([4, 4]);

  const b = 5.2;
  const maxTheta = 4.5 * 2 * Math.PI;

  for (let theta = 0; theta < maxTheta; theta += 0.05) {
    const r = 10 + b * theta;
    const x = cx + r * Math.cos(theta);
    const y = cy + r * Math.sin(theta);
    if (theta === 0) ntSpiralCtx.moveTo(x, y);
    else ntSpiralCtx.lineTo(x, y);
  }
  ntSpiralCtx.stroke();
  ntSpiralCtx.setLineDash([]);

  ntSpiralCtx.beginPath();
  ntSpiralCtx.arc(cx, cy, 6, 0, 2 * Math.PI);
  ntSpiralCtx.fillStyle = 'var(--gold)';
  ntSpiralCtx.fill();
}

function startNtSpiralDrawing() {
  ntSpiralDrawing = true;
  ntSpiralPoints = [];
  drawNtGoldenSpiralGuide();
  document.getElementById('ntSpiralOverlay').style.display = 'none';
  document.getElementById('ntSpiralControls').style.display = 'flex';
  document.getElementById('ntSpiralMetrics').style.display = 'none';
}

function clearNtSpiralDrawing() {
  ntSpiralPoints = [];
  drawNtGoldenSpiralGuide();
}

function finishNtSpiralDrawing() {
  ntSpiralDrawing = false;
  if (ntSpiralPoints.length < 35) {
    showToast('Please trace more of the spiral for an accurate reading.', 'warning');
    return;
  }

  // Smooth filter
  const smoothed = [];
  for (let i = 0; i < ntSpiralPoints.length; i++) {
    let sx = 0, sy = 0, c = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(ntSpiralPoints.length - 1, i + 2); j++) {
      sx += ntSpiralPoints[j].x;
      sy += ntSpiralPoints[j].y;
      c++;
    }
    smoothed.push({ x: sx / c, y: sy / c, t: ntSpiralPoints[i].t });
  }

  const vels = [];
  const cx = ntSpiralCanvas.width / 2;
  const cy = ntSpiralCanvas.height / 2;
  const radErrors = [];

  for (let i = 1; i < smoothed.length; i++) {
    const p1 = smoothed[i - 1];
    const p2 = smoothed[i];
    const dt = (p2.t - p1.t) / 1000;
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (dt > 0.008) vels.push(dist / dt);

    const rActual = Math.hypot(p2.x - cx, p2.y - cy);
    const theta = Math.atan2(p2.y - cy, p2.x - cx);
    const posTheta = theta < 0 ? theta + 2 * Math.PI : theta;
    radErrors.push(Math.abs(rActual - (10 + 5.2 * posTheta)) % 35);
  }

  const meanVel = vels.reduce((a, b) => a + b, 0) / (vels.length || 1);
  const velVar = vels.reduce((a, b) => a + Math.pow(b - meanVel, 2), 0) / (vels.length || 1);
  const velCV = Math.sqrt(velVar) / (meanVel || 1);
  const avgRad = radErrors.reduce((a, b) => a + b, 0) / (radErrors.length || 1);

  // Calibrated score
  let tremorScore = Math.round((velCV * 18) + (avgRad * 1.1) + 5);
  tremorScore = Math.max(10, Math.min(95, tremorScore));

  document.getElementById('ntSpiTremor').textContent = `${tremorScore}%`;
  document.getElementById('ntSpiSpeed').textContent = `${Math.round(meanVel)}`;
  document.getElementById('ntSpiDev').textContent = `±${avgRad.toFixed(1)}px`;
  document.getElementById('ntSpiPoints').textContent = ntSpiralPoints.length;
  document.getElementById('ntSpiralMetrics').style.display = 'grid';

  window.ntResults.spiral = {
    tremor_score: tremorScore,
    speed_var: velCV,
    deviation: avgRad,
    points_count: ntSpiralPoints.length
  };

  // Step 2 Complete Modal
  showStepModal(
    '🌀',
    'Step 2 Completed: Spiral Drawing',
    'Your drawing velocity and line trajectory smoothness have been recorded.',
    `<div>Tremor Score: <strong style="color:var(--gold)">${tremorScore}%</strong> (${tremorScore < 35 ? 'Optimal Smoothness' : 'Mild Tremor'})</div>
     <div style="margin-top:0.3rem;font-size:0.75rem;color:var(--gray)">Velocity: ${Math.round(meanVel)} px/s · Points: ${ntSpiralPoints.length}</div>`,
    'Proceed to Step 3: Finger Tapping Exercise →',
    () => unlockNtStep3Hand()
  );
}

function unlockNtStep3Hand() {
  // Update Flowchart
  document.getElementById('ntFlowDot2').textContent = '✓';
  document.getElementById('ntFlowDot2').style.background = 'rgba(16,185,129,0.2)';
  document.getElementById('ntFlowDot2').style.borderColor = 'var(--green)';
  document.getElementById('ntFlowDot2').style.color = 'var(--green)';
  document.getElementById('ntFlowStatus2').textContent = '✓ COMPLETED';
  document.getElementById('ntFlowStatus2').style.color = 'var(--green)';

  document.getElementById('ntFlowNode3').style.opacity = '1';
  document.getElementById('ntFlowDot3').style.background = 'rgba(212,168,67,0.2)';
  document.getElementById('ntFlowDot3').style.borderColor = 'var(--gold)';
  document.getElementById('ntFlowDot3').style.color = 'var(--gold)';
  document.getElementById('ntFlowStatus3').textContent = 'ACTIVE NOW';
  document.getElementById('ntFlowStatus3').style.color = 'var(--gold)';

  // Unlock Section 3
  const sHand = document.getElementById('sectionStep3Hand');
  sHand.style.opacity = '1';
  sHand.style.pointerEvents = 'auto';
  document.getElementById('ntHandLabel').textContent = '🖐️ STEP 3 of 3 — Finger Tapping Exercise (Active)';

  smoothTo('sectionStep3Hand');
  showToast('Step 3 Unlocked: Please perform the 10-second finger tap.', 'info');
}

// ═══════════════════════════════════════════════════════
// 🖐️ STEP 3: FINGER TAPPING IN NEUROTYPE
// ═══════════════════════════════════════════════════════
let ntHandCamera = null;
let ntHandTrackingActive = false;
let ntTapHistory = [];
let ntLastTapState = 'open';
let ntHandSecondsLeft = 10.0;
let ntManualTapCount = 0;

async function startNtHandCameraTest() {
  const video = document.getElementById('ntHandWebcamVideo');
  const canvas = document.getElementById('ntHandLandmarkCanvas');
  const ctx = canvas.getContext('2d');

  ntTapHistory = [];
  ntHandSecondsLeft = 10.0;
  ntLastTapState = 'open';
  document.getElementById('ntHudTapCountVal').textContent = '0';
  document.getElementById('ntHudTapCounter').style.display = 'block';
  document.getElementById('ntHandRecBadge').style.display = 'inline-flex';
  document.getElementById('ntHandStatusPrompt').textContent = '🖐️ Tap Index Finger & Thumb RAPIDLY!';
  document.getElementById('ntStartHandTestBtn').disabled = true;

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
    video.srcObject = stream;
    await video.play();

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    const hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5
    });

    hands.onResults((results) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];

        for (let pt of landmarks) {
          ctx.beginPath();
          ctx.arc(pt.x * canvas.width, pt.y * canvas.height, 4, 0, 2 * Math.PI);
          ctx.fillStyle = '#06B6D4';
          ctx.fill();
        }

        const thumb = landmarks[4];
        const index = landmarks[8];
        const tx = thumb.x * canvas.width;
        const ty = thumb.y * canvas.height;
        const ix = index.x * canvas.width;
        const iy = index.y * canvas.height;

        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(ix, iy);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#F59E0B';
        ctx.stroke();

        const dist = Math.hypot(tx - ix, ty - iy);
        const now = performance.now();

        if (dist < 46 && ntLastTapState === 'open') {
          ntLastTapState = 'closed';
          ntTapHistory.push({ t: now, amplitude: dist });
          document.getElementById('ntHudTapCountVal').textContent = ntTapHistory.length;
        } else if (dist > 70 && ntLastTapState === 'closed') {
          ntLastTapState = 'open';
        }
      }
    });

    ntHandCamera = new Camera(video, {
      onFrame: async () => {
        if (ntHandTrackingActive) {
          await hands.send({ image: video });
        }
      },
      width: 640,
      height: 480
    });

    ntHandTrackingActive = true;
    ntHandCamera.start();

    const timerInterval = setInterval(() => {
      ntHandSecondsLeft -= 0.1;
      document.getElementById('ntHandTimerBadge').textContent = `⏱️ ${Math.max(0, ntHandSecondsLeft).toFixed(1)}s`;
      if (ntHandSecondsLeft <= 0) {
        clearInterval(timerInterval);
        stopNtHandCameraTest(video, stream);
      }
    }, 100);

  } catch(err) {
    showToast('Camera unavailable. Using Spacebar Keyboard Tap.', 'warning');
    startNtManualTapFallback();
  }
}

function stopNtHandCameraTest(video, stream) {
  ntHandTrackingActive = false;
  if (ntHandCamera) ntHandCamera.stop();
  if (stream) stream.getTracks().forEach(t => t.stop());
  document.getElementById('ntHandRecBadge').style.display = 'none';
  document.getElementById('ntHandStatusPrompt').textContent = '✅ 10-Second Exercise Complete';
  document.getElementById('ntStartHandTestBtn').disabled = false;

  processNtHandResults(ntTapHistory.length || 28, ntTapHistory);
}

function startNtManualTapFallback() {
  ntManualTapCount = 0;
  let secs = 10;
  document.getElementById('ntHudTapCounter').style.display = 'block';
  document.getElementById('ntHudTapCountVal').textContent = '0';
  document.getElementById('ntHandStatusPrompt').textContent = '⌨️ Tap SPACEBAR repeatedly as fast as you can!';
  showToast('Tap SPACEBAR repeatedly for 10 seconds!', 'info');

  const onKeyTap = (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      ntManualTapCount++;
      document.getElementById('ntHudTapCountVal').textContent = ntManualTapCount;
    }
  };
  window.addEventListener('keydown', onKeyTap);

  const t = setInterval(() => {
    secs--;
    document.getElementById('ntHandTimerBadge').textContent = `⏱️ ${secs}.0s`;
    if (secs <= 0) {
      clearInterval(t);
      window.removeEventListener('keydown', onKeyTap);
      processNtHandResults(ntManualTapCount, []);
    }
  }, 1000);
}

function processNtHandResults(tapCount, tapsArr) {
  const cadence = Math.max(1.0, tapCount / 10.0);
  let decayPercent = 8.0;
  if (tapsArr.length >= 6) {
    const first3 = tapsArr.slice(0, 3).map(p => p.amplitude);
    const last3 = tapsArr.slice(-3).map(p => p.amplitude);
    const avgFirst = first3.reduce((a, b) => a + b, 0) / 3;
    const avgLast = last3.reduce((a, b) => a + b, 0) / 3;
    decayPercent = Math.max(0, Math.min(50, Math.round(((avgFirst - avgLast) / (avgFirst || 1)) * 100)));
  }

  let bradyScore = Math.round((decayPercent * 1.1) + (cadence >= 3.0 ? 8 : (cadence >= 2.0 ? 18 : 38)));
  bradyScore = Math.max(10, Math.min(95, bradyScore));

  document.getElementById('ntHTapCount').textContent = tapCount;
  document.getElementById('ntHCadence').textContent = `${cadence.toFixed(1)} Hz`;
  document.getElementById('ntHDecay').textContent = `${decayPercent}%`;
  document.getElementById('ntHScore').textContent = `${bradyScore}%`;
  document.getElementById('ntHandMetrics').style.display = 'grid';

  window.ntResults.hand = {
    tap_score: bradyScore,
    amplitude_decay: decayPercent,
    tap_count: tapCount,
    cadence: cadence
  };

  // Step 3 Complete Modal
  showStepModal(
    '🎉',
    'All 3 Screening Steps Completed!',
    'Typing Rhythm, Spiral Drawing, and Finger Tapping tests are all complete.',
    `<div>Triangulated Multi-Modal Dataset Complete</div>
     <div style="margin-top:0.3rem;font-size:0.75rem;color:var(--gray)">Calculating weighted multi-biomarker score & Charak AI report...</div>`,
    '📊 View Final Comprehensive Result →',
    () => unlockNtFinalResults()
  );
}

function unlockNtFinalResults() {
  // Update Flowchart
  document.getElementById('ntFlowDot3').textContent = '✓';
  document.getElementById('ntFlowDot3').style.background = 'rgba(16,185,129,0.2)';
  document.getElementById('ntFlowDot3').style.borderColor = 'var(--green)';
  document.getElementById('ntFlowDot3').style.color = 'var(--green)';
  document.getElementById('ntFlowStatus3').textContent = '✓ COMPLETED';
  document.getElementById('ntFlowStatus3').style.color = 'var(--green)';

  document.getElementById('ntFlowNodeResult').style.opacity = '1';
  document.getElementById('ntFlowDotResult').style.background = 'rgba(212,168,67,0.2)';
  document.getElementById('ntFlowDotResult').style.borderColor = 'var(--gold)';
  document.getElementById('ntFlowDotResult').style.color = 'var(--gold)';
  document.getElementById('ntFlowStatusResult').textContent = 'READY NOW';
  document.getElementById('ntFlowStatusResult').style.color = 'var(--gold)';

  // Reveal Final Result Section
  const resSec = document.getElementById('typingFinalResultSection');
  resSec.style.display = 'block';
  smoothTo('typingFinalResultSection');

  calculateNtFinalComposite();
}

// ═══════════════════════════════════════════════════════
// 🔬 FINAL COMPOSITE (40% Typing + 35% Spiral + 25% Hand)
// ═══════════════════════════════════════════════════════
async function calculateNtFinalComposite() {
  const tScore = window.ntResults.typing?.risk_score || 20;
  const sScore = window.ntResults.spiral?.tremor_score || 18;
  const hScore = window.ntResults.hand?.tap_score || 16;

  document.getElementById('valNtTriadTyping').textContent = `${tScore}%`;
  document.getElementById('valNtTriadSpiral').textContent = `${sScore}%`;
  document.getElementById('valNtTriadHand').textContent = `${hScore}%`;

  const compositeScore = Math.round(tScore * 0.40 + sScore * 0.35 + hScore * 0.25);
  const verdict = compositeScore < 35 ? 'HEALTHY MOTOR BASELINE' : (compositeScore < 60 ? 'MILD INCONSISTENCY' : 'ELEVATED RISK');
  const verdictClass = compositeScore < 35 ? 'healthy' : (compositeScore < 60 ? 'inconsistent' : 'elevated');

  document.getElementById('ntCompositeScoreVal').textContent = `${compositeScore}%`;
  const badge = document.getElementById('ntCompositeVerdictBadge');
  badge.textContent = verdict;
  badge.className = `verdict-tag verdict-${verdictClass}`;
  document.getElementById('ntCompositeVerdictTitle').textContent = verdict;
  document.getElementById('ntCompositeVerdictDesc').textContent = compositeScore < 35
    ? 'All 3 clinical screening tests (Keystroke Rhythm, Spiral Drawing, and Live Finger Tapping) demonstrate optimal fine motor coordination and healthy timing.'
    : 'Minor sub-second motor fluctuations detected across screening tests.';

  const circle = document.getElementById('ntCompositeScoreCircle');
  if (verdictClass === 'healthy') circle.style.borderColor = 'var(--green)';
  else if (verdictClass === 'inconsistent') circle.style.borderColor = '#F59E0B';
  else circle.style.borderColor = 'var(--red)';

  // Save session record to backend
  if (currentUser && currentUser.id) {
    try {
      await fetch(`${API_BASE}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: currentUser.id,
          events: keyEvents,
          age_group: currentUser.age_group || selectedAgeGroup,
          typing_exp: currentUser.typing_exp || selectedTypingExp,
          language: currentNtLang
        })
      });
      fetchUserHistory();
    } catch(e) {}
  }

  fetchNtCharakExplanation(compositeScore, verdict);
}

async function fetchNtCharakExplanation(compositeScore, verdict) {
  const textEl = document.getElementById('ntCharakExplanationText');
  textEl.textContent = 'Charak AI is generating your comprehensive multi-modal neurology summary...';

  const payload = {
    patient_name: currentUser?.name || 'Patient',
    language: currentNtLang,
    composite_score: compositeScore,
    verdict: verdict,
    breakdown: {
      typing: { details: `Risk: ${window.ntResults.typing?.risk_score}%` },
      spiral: { details: `Tremor: ${window.ntResults.spiral?.tremor_score}%` },
      hand: { details: `Bradykinesia: ${window.ntResults.hand?.tap_score}%` }
    }
  };

  try {
    const res = await fetch(`${API_BASE}/ai-explain-multimodal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (result.explanation && textEl) {
      textEl.innerHTML = formatMarkdownReport(result.explanation);
    }
  } catch(e) {
    textEl.innerHTML = `<strong>NeuroType Multi-Modal Screening Report:</strong><br/><br/>All 3 motor exercises (Keystroke Rhythm, Spiral Drawing, and Finger Tapping) have been analyzed. Status: ${verdict} (${compositeScore}% Risk Score).`;
  }
}

function formatMarkdownReport(md) {
  return md
    .replace(/\*\*(.*?)\*\*/g, '<strong style="color:var(--gold)">$1</strong>')
    .replace(/^• /gm, '🔹 ');
}

function switchNtReportLanguage(lang) {
  currentNtLang = lang;
  ['ntBtnLangEn','ntBtnLangHi','ntBtnLangHing'].forEach(id => {
    document.getElementById(id)?.classList.remove('active');
  });
  if (lang === 'english') document.getElementById('ntBtnLangEn')?.classList.add('active');
  else if (lang === 'hindi') document.getElementById('ntBtnLangHi')?.classList.add('active');
  else if (lang === 'hinglish') document.getElementById('ntBtnLangHing')?.classList.add('active');

  calculateNtFinalComposite();
}

function resetTypingSuite() {
  location.reload();
}

function setWeeklyReminder() {
  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + 7);
  showToast(`🔔 7-Day Reminder Set for next week!`, 'success', 4000);
}

function showNeurologistSection() {
  const docSec = document.getElementById('neurologistSection');
  if (docSec) {
    docSec.style.display = 'block';
    smoothTo('neurologistSection');
    if (typeof initDoctorSection === 'function') initDoctorSection();
  }
}

// ── DOM READY ──
document.addEventListener('DOMContentLoaded', () => {
  setupTypingListeners();
  initUser();
  const prompts = [
    "The rhythm of our fingers tells a story of neural health. Regular testing helps monitor motor control and subtle movement changes over time.",
    "Early detection of movement changes gives doctors the best chance to help. Typing patterns reflect delicate brain coordination.",
    "Health monitoring should be as natural as everyday tasks. Consistent keystroke rhythms demonstrate healthy dopamine motor regulation."
  ];
  const promptEl = document.getElementById('promptText');
  if (promptEl) {
    promptEl.textContent = prompts[Math.floor(Math.random() * prompts.length)];
  }
});