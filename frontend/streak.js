/* ═══════════════════════════════════════════════════════
   TYPESENSE — STREAK SYSTEM & BROWSER NOTIFICATION ENGINE
   Weekly Session Tracking · Milestone Badges · Push Reminders
═══════════════════════════════════════════════════════ */

const STREAK_KEY  = 'typesense_streak';
const REMIND_KEY  = 'typesense_next_reminder';
const PERM_KEY    = 'typesense_notif_perm';

/* ── STREAK DATA STRUCTURE stored in localStorage ──
  {
    currentStreak: 3,          // consecutive weeks
    longestStreak: 5,
    lastSessionWeek: "2026-W34",
    totalSessions: 7,
    milestonesSeen: [2, 4]     // already celebrated
  }
*/

function getWeekKey(date) {
  const d = date || new Date();
  const jan1 = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

function loadStreak() {
  try {
    return JSON.parse(localStorage.getItem(STREAK_KEY)) || {
      currentStreak: 0,
      longestStreak: 0,
      lastSessionWeek: null,
      totalSessions: 0,
      milestonesSeen: []
    };
  } catch(e) {
    return { currentStreak: 0, longestStreak: 0, lastSessionWeek: null, totalSessions: 0, milestonesSeen: [] };
  }
}

function saveStreak(data) {
  localStorage.setItem(STREAK_KEY, JSON.stringify(data));
}

// ── CALLED AFTER EVERY SESSION SAVE ──
function checkAndSaveStreak(totalSessionCount) {
  const streak = loadStreak();
  const thisWeek = getWeekKey();

  if (streak.lastSessionWeek === thisWeek) {
    // Already recorded this week — just update totals
    streak.totalSessions = Math.max(streak.totalSessions, totalSessionCount);
    saveStreak(streak);
    renderStreakBadge(streak);
    return streak;
  }

  // Check if last session was exactly last week → maintain streak
  const lastWeekDate = new Date();
  lastWeekDate.setDate(lastWeekDate.getDate() - 7);
  const lastWeek = getWeekKey(lastWeekDate);

  if (streak.lastSessionWeek === lastWeek) {
    streak.currentStreak += 1;
  } else if (streak.lastSessionWeek === null) {
    // First ever session
    streak.currentStreak = 1;
  } else {
    // Gap of more than a week — reset streak
    streak.currentStreak = 1;
  }

  streak.longestStreak = Math.max(streak.longestStreak, streak.currentStreak);
  streak.lastSessionWeek = thisWeek;
  streak.totalSessions = totalSessionCount;

  saveStreak(streak);
  renderStreakBadge(streak);
  scheduleWeeklyReminder();

  // Check milestones
  const milestones = [2, 4, 6, 8];
  for (const m of milestones) {
    if (streak.currentStreak >= m && !streak.milestonesSeen.includes(m)) {
      streak.milestonesSeen.push(m);
      saveStreak(streak);
      setTimeout(() => showStreakCelebration(streak.currentStreak, m), 1200);
      break;
    }
  }

  return streak;
}

// ── RENDER STREAK BADGE IN NAVBAR ──
function renderStreakBadge(streak) {
  // Never show weekly screening streak badge on home page
  const pathname = window.location.pathname.toLowerCase();
  if (pathname.endsWith('index.html') || pathname === '/' || pathname.endsWith('/frontend/') || pathname.endsWith('/frontend')) {
    const existing = document.getElementById('streakNavBadge');
    if (existing) existing.remove();
    return;
  }

  // Never show streak badge when user is not logged in
  const authUser = sessionStorage.getItem('typesense_auth_user');
  if (!authUser) {
    const existing = document.getElementById('streakNavBadge');
    if (existing) existing.remove();
    return;
  }

  let badge = document.getElementById('streakNavBadge');
  if (!badge) {
    const navRight = document.querySelector('.nav-right') || document.querySelector('.nav-user-wrap');
    if (!navRight) return;
    badge = document.createElement('div');
    badge.id = 'streakNavBadge';
    badge.className = 'streak-nav-badge';
    navRight.insertBefore(badge, navRight.firstChild);
  }

  if (!streak || streak.currentStreak < 1) {
    badge.style.display = 'none';
    return;
  }

  const emoji = streak.currentStreak >= 8 ? '🎖️' : streak.currentStreak >= 4 ? '🏆' : '🔥';
  badge.style.display = 'inline-flex';
  badge.innerHTML = `
    <span class="streak-fire">${emoji}</span>
    <span class="streak-count">${streak.currentStreak}</span>
    <span class="streak-label">Week Streak</span>
  `;
  badge.title = `${streak.currentStreak}-week consistent screening streak! Longest: ${streak.longestStreak} weeks`;
}

// ── MILESTONE CELEBRATION MODAL ──
function showStreakCelebration(currentStreak, milestone) {
  const messages = {
    2: { emoji: '🔥', title: '2-Week Streak!', body: 'Amazing! You\'ve completed 2 consecutive weekly sessions. Consistency is the key to accurate neurological baselines.' },
    4: { emoji: '🏆', title: '4-Week Streak!', body: 'Outstanding! A full month of consistent screening. Your longitudinal data is now clinically meaningful.' },
    6: { emoji: '🌟', title: '6-Week Streak!', body: 'Incredible dedication! 6 weeks of data gives Charak AI deep insight into your motor baseline trends.' },
    8: { emoji: '🎖️', title: '8-Week Program Complete!', body: 'You\'ve completed the full 8-session neurological screening program! Your clinical report is ready.' }
  };
  const m = messages[milestone] || { emoji: '🔥', title: `${currentStreak}-Week Streak!`, body: 'Keep it up!' };

  // Create modal
  let modal = document.getElementById('streakCelebrationModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'streakCelebrationModal';
    modal.className = 'modal-overlay';
    modal.style.cssText = 'display:flex; z-index:9999;';
    modal.innerHTML = `
      <div class="auth-modal" style="max-width:420px; text-align:center; position:relative; overflow:hidden;">
        <div id="streakConfetti" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;"></div>
        <div id="streakCelebEmoji" style="font-size:4rem; margin-bottom:0.5rem; animation: bounceIn 0.6s ease;">${m.emoji}</div>
        <div id="streakCelebTitle" style="font-family:'Syne',sans-serif; font-size:1.6rem; font-weight:900; color:var(--gold); margin-bottom:0.5rem;">${m.title}</div>
        <div id="streakCelebBody" style="color:var(--gray); font-size:0.92rem; line-height:1.6; margin-bottom:1.4rem;">${m.body}</div>
        <div style="background:rgba(212,168,67,0.08); border:1px solid rgba(212,168,67,0.2); border-radius:12px; padding:0.8rem 1rem; margin-bottom:1.2rem;">
          <div style="font-family:'Space Mono',monospace; font-size:1.4rem; color:var(--gold); font-weight:700;" id="streakCelebCount">${currentStreak}</div>
          <div style="font-size:0.75rem; color:var(--gray); margin-top:0.2rem;">CONSECUTIVE WEEKS</div>
        </div>
        <button onclick="closeStreakCelebration()" style="width:100%; padding:0.85rem; border-radius:12px; background:linear-gradient(135deg,#D4A843,#B8922D); border:none; color:#060810; font-family:'Syne',sans-serif; font-weight:800; font-size:1rem; cursor:pointer;">
          Continue Screening 🧠
        </button>
      </div>`;
    document.body.appendChild(modal);
  } else {
    document.getElementById('streakCelebEmoji').textContent = m.emoji;
    document.getElementById('streakCelebTitle').textContent = m.title;
    document.getElementById('streakCelebBody').textContent = m.body;
    document.getElementById('streakCelebCount').textContent = currentStreak;
    modal.style.display = 'flex';
  }

  // Simple confetti burst
  spawnConfetti();

  // Auto-dismiss after 6s
  setTimeout(() => closeStreakCelebration(), 6000);
}

function closeStreakCelebration() {
  const modal = document.getElementById('streakCelebrationModal');
  if (modal) modal.style.display = 'none';
}

// ── LIGHTWEIGHT CONFETTI (accepts container ID or defaults to streakConfetti) ──
function spawnConfetti(containerId) {
  const container = document.getElementById(containerId || 'streakConfetti');
  if (!container) return;
  container.innerHTML = '';
  const colors = ['#D4A843', '#10B981', '#06B6D4', '#F59E0B', '#EF4444', '#8B5CF6'];
  for (let i = 0; i < 48; i++) {
    const dot = document.createElement('div');
    const color = colors[Math.floor(Math.random() * colors.length)];
    const x = Math.random() * 100;
    const delay = Math.random() * 0.8;
    const size = 6 + Math.random() * 8;
    dot.style.cssText = `
      position:absolute; top:-10px; left:${x}%;
      width:${size}px; height:${size}px; border-radius:${Math.random() > 0.5 ? '50%' : '2px'};
      background:${color}; opacity:1;
      animation: confettiFall ${1.2 + Math.random() * 1.5}s ease-in ${delay}s forwards;
      transform: rotate(${Math.random() * 360}deg);
    `;
    container.appendChild(dot);
  }
}

// ── BROWSER NOTIFICATION PERMISSION ──
async function requestNotificationPermission() {
  if (!('Notification' in window)) return;
  const already = localStorage.getItem(PERM_KEY);
  if (already === 'denied') return;
  if (Notification.permission === 'granted') return;

  // Small delay to not bombard user right at login
  setTimeout(async () => {
    const permission = await Notification.requestPermission();
    localStorage.setItem(PERM_KEY, permission);
    if (permission === 'granted') {
      scheduleWeeklyReminder();
      showToast('🔔 Session reminders enabled! We\'ll remind you each week.', 'success');
    }
  }, 4000);
}

// ── SCHEDULE NEXT WEEKLY REMINDER ──
function scheduleWeeklyReminder() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const nextSession = new Date();
  nextSession.setDate(nextSession.getDate() + 7); // Exactly 1 week from now
  localStorage.setItem(REMIND_KEY, nextSession.toISOString());

  // We'll check this on every page load
  checkPendingReminder();
}

// ── CHECK IF A REMINDER IS DUE (called on page load) ──
function checkPendingReminder() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const nextReminder = localStorage.getItem(REMIND_KEY);
  if (!nextReminder) return;

  const reminderDate = new Date(nextReminder);
  const now = new Date();

  if (now >= reminderDate) {
    // Reminder is due — fire a browser notification
    const streak = loadStreak();
    const title = `⏰ TypeSense — Week ${(streak.totalSessions || 0) + 1} Session Due`;
    const body = `Keep your ${streak.currentStreak > 1 ? streak.currentStreak + '-week streak going! 🔥' : 'screening consistent for accurate baselines.'} Complete your weekly motor screening now.`;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(reg => {
        reg.showNotification(title, {
          body,
          icon: 'charak_saint.jpg',
          badge: 'charak_saint.jpg',
          tag: 'typesense-weekly',
          requireInteraction: true,
          actions: [
            { action: 'open', title: '🧠 Start Now' },
            { action: 'dismiss', title: 'Later' }
          ]
        });
      });
    } else {
      new Notification(title, { body, icon: 'charak_saint.jpg' });
    }

    // Clear the reminder — will be set again after next session
    localStorage.removeItem(REMIND_KEY);
  }
}

// ── INIT (called on page load) ──
function initStreak() {
  const pathname = window.location.pathname.toLowerCase();
  if (pathname.endsWith('index.html') || pathname === '/' || pathname.endsWith('/frontend/') || pathname.endsWith('/frontend')) {
    const existing = document.getElementById('streakNavBadge');
    if (existing) existing.remove();
    return;
  }
  const authUser = sessionStorage.getItem('typesense_auth_user');
  if (!authUser) {
    const existing = document.getElementById('streakNavBadge');
    if (existing) existing.remove();
    return;
  }
  checkPendingReminder();
  const streak = loadStreak();
  if (streak.currentStreak > 0) renderStreakBadge(streak);
}

// Service Worker registration is handled centrally by index.html / typing.html / motion.html
// streak.js does NOT self-register SW to avoid duplicate registrations
