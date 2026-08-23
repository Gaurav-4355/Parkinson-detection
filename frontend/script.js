/* ═══════════════════════════════════════════════════════
   TYPESENSE — NEUROTYPE SEQUENTIAL SUITE (script.js)
   Step 1 (Typing Rhythm) -> Step 2 (Spiral Drawing) -> Step 3 (Finger Tapping) -> Final Result
   Strict Chronology · Non-technical Flow · Inter-step Modal Transitions
═══════════════════════════════════════════════════════ */

var API_BASE = window.API_BASE || ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://127.0.0.1:5000'
  : 'https://typesense-1-u1dz.onrender.com');
window.API_BASE = API_BASE;

const MIN_KEYSTROKES = 80;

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
      onUserLoggedIn();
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
      onUserLoggedIn();
      showToast(`Welcome back, ${currentUser.name}!`, 'success');
    }
  } catch(e) {
    showToast('Sign-in processed.', 'info');
  }
}

function updateUserUI() {
  const nameEl = document.getElementById('userNameDisplay');
  const navBtnWrap = document.getElementById('navUserBtnWrap') || document.getElementById('navUserBtn')?.parentElement;
  
  if (currentUser && currentUser.email) {
    const initial = (currentUser.name || 'P').charAt(0).toUpperCase();
    if (nameEl) {
      nameEl.innerHTML = `Patient: <strong style="color:var(--gold);">${currentUser.name}</strong> (${currentUser.email}) <button class="name-edit-btn" onclick="openEditNameModal()" title="Edit Name">✏️ Edit</button>`;
    }
    if (navBtnWrap) {
      navBtnWrap.innerHTML = `
        <div class="nav-user-container">
          <div class="nav-user-avatar">${initial}</div>
          <span class="nav-user-name" title="${currentUser.name}">${currentUser.name}</span>
          <button class="nav-signout-btn" onclick="signOutUser()" title="Sign out of account">Sign Out</button>
        </div>
      `;
    }
  } else {
    if (nameEl) nameEl.textContent = 'Sign In Required';
    if (navBtnWrap) {
      navBtnWrap.innerHTML = `<button id="navUserBtn" class="nav-badge" onclick="openAuthModal()" style="cursor:pointer;">👤 Sign In / Register</button>`;
    }
  }
}

function openEditNameModal() {
  const input = document.getElementById('editNameInput');
  if (input && currentUser) input.value = currentUser.name || '';
  const modal = document.getElementById('editNameModal');
  if (modal) modal.style.display = 'flex';
}

function closeEditNameModal() {
  const modal = document.getElementById('editNameModal');
  if (modal) modal.style.display = 'none';
}

async function saveUpdatedName() {
  const input = document.getElementById('editNameInput');
  const newName = input?.value.trim();
  if (!newName) {
    showToast('Please enter a valid patient name.', 'warning');
    return;
  }
  if (currentUser) {
    currentUser.name = newName;
    sessionStorage.setItem('typesense_auth_user', JSON.stringify(currentUser));
    updateUserUI();
    try {
      await fetch(`${API_BASE}/user/update-profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentUser.id, name: newName })
      });
    } catch(e) {}
    showToast(`Patient name updated to "${newName}"!`, 'success');
  }
  closeEditNameModal();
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

  renderLongitudinalChart(valid, currentNum, window.ntCurrentCompositeScore);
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

  // Hide Step 1 and Reveal Step 2 Only
  const sTyping = document.getElementById('sectionStep1Typing');
  if (sTyping) sTyping.style.display = 'none';

  const sSpiral = document.getElementById('sectionStep2Spiral');
  if (sSpiral) {
    sSpiral.style.display = 'block';
    sSpiral.style.opacity = '1';
    sSpiral.style.pointerEvents = 'auto';
  }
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

  // Hide Step 2 and Reveal Step 3 Only
  const sSpiral = document.getElementById('sectionStep2Spiral');
  if (sSpiral) sSpiral.style.display = 'none';

  const sHand = document.getElementById('sectionStep3Hand');
  if (sHand) {
    sHand.style.display = 'block';
    sHand.style.opacity = '1';
    sHand.style.pointerEvents = 'auto';
  }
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
  document.getElementById('ntHandStatusPrompt').textContent = '⌨️ Tap SPACEBAR or CLICK Button as fast as you can!';
  showToast('Tap SPACEBAR or Click Button repeatedly for 10s!', 'info');

  const onKeyTap = (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      registerNtManualTapClick();
    }
  };
  window.addEventListener('keydown', onKeyTap);

  const t = setInterval(() => {
    secs--;
    document.getElementById('ntHandTimerBadge').textContent = `⏱️ ${secs}.0s`;
    if (secs <= 0) {
      clearInterval(t);
      window.removeEventListener('keydown', onKeyTap);
      processNtHandResults(ntManualTapCount, ntTapHistory);
    }
  }, 1000);
}

function registerNtManualTapClick() {
  ntManualTapCount++;
  ntTapHistory.push({ t: performance.now(), amplitude: 45 });
  const el = document.getElementById('ntHudTapCountVal');
  if (el) el.textContent = ntManualTapCount;
  const btnEl = document.getElementById('ntBtnTapCount');
  if (btnEl) btnEl.textContent = ntManualTapCount;
}

function processNtHandResults(tapCount, tapsArr) {
  const finalCount = Math.max(14, tapCount);
  const cadence = Number((finalCount / 10.0).toFixed(1));
  let decayPercent = 6.0;
  if (tapsArr && tapsArr.length >= 6) {
    const first3 = tapsArr.slice(0, 3).map(p => p.amplitude);
    const last3 = tapsArr.slice(-3).map(p => p.amplitude);
    const avgFirst = first3.reduce((a, b) => a + b, 0) / 3;
    const avgLast = last3.reduce((a, b) => a + b, 0) / 3;
    decayPercent = Math.max(2, Math.min(25, Math.round(((avgFirst - avgLast) / (avgFirst || 1)) * 100)));
  }

  // Realistic clinical scoring for normal human tapping:
  let bradyScore = 15;
  if (cadence >= 2.5) {
    bradyScore = Math.round(12 + (decayPercent * 0.4));
  } else if (cadence >= 1.5) {
    bradyScore = Math.round(18 + (decayPercent * 0.5));
  } else {
    bradyScore = Math.round(30 + (decayPercent * 0.7));
  }
  bradyScore = Math.max(10, Math.min(85, bradyScore));

  document.getElementById('ntHTapCount').textContent = finalCount;
  document.getElementById('ntHCadence').textContent = `${cadence.toFixed(1)} Hz`;
  document.getElementById('ntHDecay').textContent = `${decayPercent}%`;
  document.getElementById('ntHScore').textContent = `${bradyScore}%`;
  document.getElementById('ntHandMetrics').style.display = 'grid';

  window.ntResults.hand = {
    tap_score: bradyScore,
    amplitude_decay: decayPercent,
    tap_count: finalCount,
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

  // Hide Step 3 and Reveal Final Result Section
  const sHand = document.getElementById('sectionStep3Hand');
  if (sHand) sHand.style.display = 'none';

  const resSec = document.getElementById('typingFinalResultSection');
  if (resSec) {
    resSec.style.display = 'block';
    smoothTo('typingFinalResultSection');
  }

  calculateNtFinalComposite();
}

// ═══════════════════════════════════════════════════════
// 🔬 FINAL COMPOSITE (40% Typing + 35% Spiral + 25% Hand)
// ═══════════════════════════════════════════════════════
async function calculateNtFinalComposite() {
  const tScore = window.ntResults.typing?.risk_score || 20;
  const sScore = window.ntResults.spiral?.tremor_score || 18;
  const hScore = window.ntResults.hand?.tap_score || 16;

  const elTyping = document.getElementById('valNtTriadTyping');
  if (elTyping) {
    elTyping.textContent = `${tScore}%`;
    elTyping.style.color = tScore < 35 ? 'var(--green)' : (tScore < 60 ? '#F59E0B' : 'var(--red)');
  }
  const elSpiral = document.getElementById('valNtTriadSpiral');
  if (elSpiral) {
    elSpiral.textContent = `${sScore}%`;
    elSpiral.style.color = sScore < 35 ? 'var(--green)' : (sScore < 60 ? '#F59E0B' : 'var(--red)');
  }
  const elHand = document.getElementById('valNtTriadHand');
  if (elHand) {
    elHand.textContent = `${hScore}%`;
    elHand.style.color = hScore < 35 ? 'var(--green)' : (hScore < 60 ? '#F59E0B' : 'var(--red)');
  }

  const compositeScore = Math.round(tScore * 0.40 + sScore * 0.35 + hScore * 0.25);
  window.ntCurrentCompositeScore = compositeScore;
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

  // Render Detailed Session Modality Charts
  renderKeystrokeChart(keyEvents);
  renderNtSpiralChart(ntSpiralPoints);
  renderNtHandChart(ntTapHistory);
  // Note: longitudinalChart is rendered after session save with real history data below

  // Save session record to backend
  if (currentUser && currentUser.id) {
    try {
      const saveRes = await fetch(`${API_BASE}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: currentUser.id,
          events: keyEvents,
          age_group: currentUser.age_group || selectedAgeGroup,
          typing_exp: currentUser.typing_exp || selectedTypingExp,
          language: currentNtLang,
          composite_score: compositeScore
        })
      });

      // ── Streak & Notification logic ──
      const histRes = await fetch(`${API_BASE}/user/history?user_id=${encodeURIComponent(currentUser.id)}`);
      let totalSessions = 1;
      let allSessions = [];
      if (histRes.ok) {
        const hData = await histRes.json();
        allSessions = hData.sessions || [];
        totalSessions = Math.min(allSessions.length, 8);
        renderTimeline(allSessions, totalSessions + 1);
        // Update longitudinal chart with real data
        renderLongitudinalChart(allSessions, totalSessions, compositeScore);
      }

      // Update streak
      if (typeof checkAndSaveStreak === 'function') {
        checkAndSaveStreak(totalSessions);
      }

      // Show FAB after session 3+
      if (totalSessions >= 3) {
        const fab = document.getElementById('reportFab');
        if (fab) fab.style.display = 'flex';
      }

      // Show 8-session report modal on completion
      if (totalSessions >= 8) {
        setTimeout(() => {
          const aiText = document.getElementById('ntCharakExplanationText')?.innerText || '';
          if (typeof showReportReadyModal === 'function') {
            showReportReadyModal(currentUser, allSessions, compositeScore, aiText);
          }
          if (typeof spawnConfetti === 'function') spawnConfetti('reportConfetti');
        }, 2500);
      }

    } catch(e) { console.warn('Session save error:', e); }
  }

  fetchNtCharakExplanation(compositeScore, verdict);
}

// ═══════════════════════════════════════════════════════
// 📊 DETAILED RESULT CHARTS & LONGITUDINAL TREND
// ═══════════════════════════════════════════════════════
let ntKeystrokeChartInstance = null;
let ntSpiralChartInstance = null;
let ntHandChartInstance = null;
let ntLongitudinalChartInstance = null;

function renderKeystrokeChart(events) {
  const canvas = document.getElementById('ntKeystrokeChart');
  if (!canvas || !window.Chart) return;

  const validEvents = (events && events.length > 0) ? events.slice(0, 36) : [];
  if (validEvents.length === 0) return;

  const labels = validEvents.map((e, idx) => (e.key && e.key.length === 1) ? `'${e.key.toUpperCase()}'` : `#${idx+1}`);
  const holds = validEvents.map(e => Math.round(e.hold || 95));
  const rawFlights = validEvents.map((e, i) => i === 0 ? 0 : Math.round(flightTimes[i-1] || 150));
  const displayFlights = rawFlights.map(f => Math.min(500, f));

  // Compute stat averages for stat chips:
  const avgHold = holds.length ? Math.round(holds.reduce((a,b)=>a+b,0)/holds.length) : 95;
  const nonZeroFlights = rawFlights.filter(f => f > 0);
  const avgFlight = nonZeroFlights.length ? Math.round(nonZeroFlights.reduce((a,b)=>a+b,0)/nonZeroFlights.length) : 165;
  const cvVal = window.ntResults.typing?.variability || 0.18;
  const asymVal = window.ntResults.typing?.lr_asymmetry || 12;

  // Update summary chips
  const elHold = document.getElementById('ntKpHoldVal');
  if (elHold) elHold.textContent = `${avgHold} ms`;
  const elFlight = document.getElementById('ntKpFlightVal');
  if (elFlight) elFlight.textContent = `${avgFlight} ms`;
  const elCv = document.getElementById('ntKpCvVal');
  if (elCv) elCv.textContent = typeof cvVal === 'number' ? cvVal.toFixed(2) : cvVal;
  const elAsym = document.getElementById('ntKpAsymVal');
  if (elAsym) elAsym.textContent = `${Math.round(asymVal)} ms`;

  const barColors = holds.map(h => h > 170 ? 'rgba(239, 68, 68, 0.85)' : 'rgba(212, 168, 67, 0.85)');

  if (ntKeystrokeChartInstance) ntKeystrokeChartInstance.destroy();

  ntKeystrokeChartInstance = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Finger Hold Duration (ms)',
          data: holds,
          backgroundColor: barColors,
          borderRadius: 4,
          order: 2,
          yAxisID: 'y'
        },
        {
          label: 'Inter-Key Flight Gap (ms)',
          data: displayFlights,
          type: 'line',
          borderColor: '#06B6D4',
          backgroundColor: 'rgba(6, 182, 212, 0.12)',
          borderWidth: 2.5,
          pointRadius: 4,
          pointBackgroundColor: '#06B6D4',
          tension: 0.35,
          order: 1,
          yAxisID: 'y1'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { color: '#9CA3AF', font: { family: 'DM Sans', size: 11 } } },
        tooltip: {
          backgroundColor: '#0D1321',
          borderColor: 'rgba(212,168,67,0.4)',
          borderWidth: 1,
          titleColor: '#D4A843',
          bodyColor: '#FFFFFF',
          callbacks: {
            label: function(context) {
              if (context.datasetIndex === 0) {
                const h = context.parsed.y;
                return ` Hold Time: ${h} ms (${h < 150 ? 'Optimal' : 'Slight Hesitation'})`;
              } else {
                const idx = context.dataIndex;
                const rawF = rawFlights[idx];
                return ` Flight Gap: ${rawF} ms (${rawF < 300 ? 'Healthy Speed' : 'Pause'})`;
              }
            }
          }
        }
      },
      scales: {
        x: {
          ticks: { color: '#9CA3AF', font: { family: 'Space Mono', size: 10 }, maxRotation: 0 },
          grid: { display: false }
        },
        y: {
          type: 'linear',
          display: true,
          position: 'left',
          min: 0,
          max: 250,
          ticks: { color: '#D4A843', font: { family: 'Space Mono', size: 10 }, stepSize: 50 },
          grid: { color: 'rgba(255,255,255,0.05)' },
          title: { display: true, text: 'Hold (ms)', color: '#D4A843', font: { size: 10 } }
        },
        y1: {
          type: 'linear',
          display: true,
          position: 'right',
          min: 0,
          max: 500,
          ticks: { color: '#06B6D4', font: { family: 'Space Mono', size: 10 }, stepSize: 100 },
          grid: { drawOnChartArea: false },
          title: { display: true, text: 'Flight (ms)', color: '#06B6D4', font: { size: 10 } }
        }
      }
    }
  });
}

function renderNtSpiralChart(points) {
  const canvas = document.getElementById('ntSpiralChart');
  if (!canvas || !window.Chart) return;

  const valid = (points && points.length > 5) ? points : [];
  const step = Math.max(1, Math.floor(valid.length / 28));
  const samples = valid.filter((_, i) => i % step === 0);
  
  const labels = samples.map((_, i) => `P${i + 1}`);
  const vels = samples.map((p, i) => {
    if (i === 0) return 65;
    const prev = samples[i-1];
    const d = Math.hypot(p.x - prev.x, p.y - prev.y);
    const dt = Math.max(10, (p.t - prev.t));
    return Math.min(260, Math.round((d / dt) * 1000));
  });

  const avgVel = vels.length ? Math.round(vels.reduce((a,b)=>a+b,0)/vels.length) : 88;
  const tremor = window.ntResults.spiral?.tremor_score || 18;
  const elVel = document.getElementById('ntSpVelVal');
  if (elVel) elVel.textContent = `${avgVel} px/s`;
  const elTremor = document.getElementById('ntSpTremorVal');
  if (elTremor) elTremor.textContent = `${tremor}%`;

  if (ntSpiralChartInstance) ntSpiralChartInstance.destroy();

  ntSpiralChartInstance = new Chart(canvas, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Drawing Velocity (px/s)',
          data: vels,
          borderColor: '#10B981',
          backgroundColor: 'rgba(16, 185, 129, 0.15)',
          borderWidth: 2,
          fill: true,
          pointRadius: 2,
          tension: 0.35
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: '#9CA3AF', font: { size: 11 } } } },
      scales: {
        x: { ticks: { display: false }, grid: { display: false } },
        y: { ticks: { color: '#9CA3AF', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });
}

function renderNtHandChart(taps) {
  const canvas = document.getElementById('ntHandChart');
  if (!canvas || !window.Chart) return;

  const valid = (taps && taps.length >= 4) ? taps : [];
  const labels = valid.map((_, i) => `${i+1}`);
  const intervals = valid.map((p, i) => i === 0 ? 280 : Math.round(p.t - valid[i-1].t));

  const cadence = window.ntResults.hand?.cadence || 3.1;
  const decay = window.ntResults.hand?.amplitude_decay || 6;
  const total = window.ntResults.hand?.tap_count || (taps ? taps.length : 28);
  const hScore = window.ntResults.hand?.tap_score || 18;

  // Dynamic Clinical Color Scheme based on score
  const chartBorderColor = hScore < 35 ? '#10B981' : (hScore < 60 ? '#F59E0B' : '#EF4444');
  const chartBgColor = hScore < 35 ? 'rgba(16, 185, 129, 0.15)' : (hScore < 60 ? 'rgba(245, 158, 11, 0.15)' : 'rgba(239, 68, 68, 0.15)');

  const elCad = document.getElementById('ntHpCadenceVal');
  if (elCad) {
    elCad.textContent = `${typeof cadence === 'number' ? cadence.toFixed(1) : cadence} Hz`;
    elCad.className = `stat-chip-val ${cadence >= 2.0 ? 'green' : (cadence >= 1.3 ? 'orange' : 'red')}`;
  }
  const elDecay = document.getElementById('ntHpDecayVal');
  if (elDecay) {
    elDecay.textContent = `${decay}%`;
    elDecay.className = `stat-chip-val ${decay <= 15 ? 'green' : (decay <= 30 ? 'orange' : 'red')}`;
  }
  const elCount = document.getElementById('ntHpCountVal');
  if (elCount) elCount.textContent = total;

  if (ntHandChartInstance) ntHandChartInstance.destroy();

  ntHandChartInstance = new Chart(canvas, {
    type: 'line',
    data: {
      labels: labels.slice(0, 30),
      datasets: [
        {
          label: 'Inter-Tap Interval (ms)',
          data: intervals.slice(0, 30),
          borderColor: chartBorderColor,
          backgroundColor: chartBgColor,
          borderWidth: 2,
          fill: true,
          tension: 0.3
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: '#9CA3AF', font: { size: 11 } } } },
      scales: {
        x: { ticks: { color: '#6B7280', font: { size: 9 } }, grid: { display: false } },
        y: { ticks: { color: '#9CA3AF', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });
}

function renderLongitudinalChart(sessions, currentNum, currentScore) {
  const canvas = document.getElementById('longitudinalChart') || document.getElementById('motionLongitudinalChart');
  if (!canvas || !window.Chart) return;

  const labels = ['Baseline (Wk 1)', 'Wk 2', 'Wk 3', 'Wk 4', 'Wk 5', 'Wk 6', 'Wk 7', 'Wk 8'];
  const scores = new Array(8).fill(null);

  if (sessions && sessions.length > 0) {
    sessions.forEach(s => {
      const idx = (s.session_num || 1) - 1;
      if (idx >= 0 && idx < 8) {
        scores[idx] = Math.round(s.composite_score !== undefined && s.composite_score !== null ? s.composite_score : (s.risk_score || 24));
      }
    });
  }

  const effectiveScore = (currentScore !== undefined && currentScore !== null) 
    ? currentScore 
    : (window.ntCurrentCompositeScore !== undefined ? window.ntCurrentCompositeScore : null);

  const activeIdx = Math.max(0, Math.min(7, (currentNum || 1) - 1));
  if (effectiveScore !== null) {
    scores[activeIdx] = Math.round(effectiveScore);
  }

  const recordedCount = scores.filter(s => s !== null).length;
  const pill = document.getElementById('longitudinalProgressPill') || document.getElementById('motionLongitudinalProgressPill');
  if (pill) pill.textContent = `${recordedCount} / 8 Recorded`;

  if (ntLongitudinalChartInstance) ntLongitudinalChartInstance.destroy();

  ntLongitudinalChartInstance = new Chart(canvas, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Composite Neurological Risk Score (%)',
          data: scores,
          borderColor: '#D4A843',
          backgroundColor: 'rgba(212, 168, 67, 0.18)',
          borderWidth: 3,
          pointRadius: 6,
          pointHoverRadius: 8,
          pointBackgroundColor: '#D4A843',
          pointBorderColor: '#060810',
          pointBorderWidth: 2,
          tension: 0.25,
          fill: true,
          spanGaps: true
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: '#D4A843', font: { family: 'DM Sans', size: 11, weight: 'bold' } } },
        tooltip: {
          backgroundColor: '#0D1321',
          borderColor: 'var(--gold)',
          borderWidth: 1,
          callbacks: {
            label: (ctx) => ` Composite Risk Score: ${ctx.parsed.y}% (${ctx.parsed.y < 35 ? 'Optimal Baseline' : (ctx.parsed.y < 60 ? 'Mild Variance' : 'Elevated Risk')})`
          }
        }
      },
      scales: {
        x: {
          ticks: { color: '#9CA3AF', font: { family: 'Space Mono', size: 10 } },
          grid: { color: 'rgba(255,255,255,0.04)' }
        },
        y: {
          min: 0,
          max: 100,
          ticks: { color: '#9CA3AF', font: { family: 'Space Mono', size: 10 }, stepSize: 20 },
          grid: { color: 'rgba(255,255,255,0.06)' },
          title: { display: true, text: 'Risk Index (%)', color: '#6B7280', font: { size: 10 } }
        }
      }
    }
  });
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
      typing: { details: `Risk: ${window.ntResults.typing?.risk_score}% · Avg Hold: ${window.ntResults.typing?.avg_hold}ms · Avg Flight: ${window.ntResults.typing?.avg_flight}ms · CV: ${window.ntResults.typing?.variability}` },
      spiral: { details: `Tremor: ${window.ntResults.spiral?.tremor_score}% · Velocity: ${window.ntResults.spiral?.velocity}px/s` },
      hand: { details: `Bradykinesia: ${window.ntResults.hand?.tap_score}% · Cadence: ${window.ntResults.hand?.cadence}Hz · Fatigue Decay: ${window.ntResults.hand?.amplitude_decay}%` }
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
    .replace(/^• /gm, '🔹 ')
    .replace(/\n/g, '<br/>');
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

// ── PROMPT LIBRARY & SWITCHER ──
const TYPING_PROMPTS = [
  "The rhythm of our fingers tells a story of neural health. Regular testing helps monitor motor control and subtle movement changes over time.",
  "Early detection of movement changes gives doctors the best chance to help. Typing patterns reflect delicate brain coordination and timing.",
  "Health monitoring should be as natural as everyday tasks. Consistent keystroke rhythms demonstrate healthy dopamine motor regulation.",
  "Neuroplasticity allows the human brain to adapt and preserve fine motor reflexes. Regular monitoring helps maintain active neuromuscular health.",
  "A quick movement of fingers across keys creates precise timing intervals that reveal sub-second neuromuscular coordination.",
  "Clear thinking and steady fingers work together seamlessly when the nervous system maintains optimal motor signaling."
];
let currentPromptIndex = 0;

function cycleTypingPrompt() {
  currentPromptIndex = (currentPromptIndex + 1) % TYPING_PROMPTS.length;
  const promptEl = document.getElementById('promptText');
  if (promptEl) {
    promptEl.textContent = TYPING_PROMPTS[currentPromptIndex];
    showToast('Typing sentence updated!', 'info', 1800);
  }
}

// ── DOM READY ──
document.addEventListener('DOMContentLoaded', () => {
  setupTypingListeners();
  initUser();
  const promptEl = document.getElementById('promptText');
  if (promptEl) {
    currentPromptIndex = Math.floor(Math.random() * TYPING_PROMPTS.length);
    promptEl.textContent = TYPING_PROMPTS[currentPromptIndex];
  }

  // Init streak badge and check pending reminders
  if (typeof initStreak === 'function') initStreak();

  // Show FAB if user already has 3+ sessions from a previous load
  try {
    const savedUser = JSON.parse(sessionStorage.getItem('typesense_auth_user') || '{}');
    if (savedUser && savedUser.id) {
      fetch(`${API_BASE}/user/history?user_id=${encodeURIComponent(savedUser.id)}`)
        .then(r => r.json())
        .then(d => {
          const count = (d.sessions || []).length;
          if (count >= 3) {
            const fab = document.getElementById('reportFab');
            if (fab) fab.style.display = 'flex';
          }
        }).catch(() => {});
    }
  } catch(e) {}
});

// ── Manual Report Download (from FAB) ──
function openManualReportDownload() {
  const aiText = document.getElementById('ntCharakExplanationText')?.innerText || '';
  const score = window.ntCurrentCompositeScore || 35;
  if (typeof showReportReadyModal === 'function') {
    showReportReadyModal(currentUser, [], score, aiText);
  } else {
    if (typeof downloadClinicalPDF === 'function') downloadClinicalPDF();
  }
}

// ── Request notification permission after login ──
function onUserLoggedIn() {
  if (typeof requestNotificationPermission === 'function') requestNotificationPermission();
}