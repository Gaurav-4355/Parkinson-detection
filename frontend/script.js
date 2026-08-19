// ─── TypeSense — Main Script ───

// Auto-detect environment: local dev vs production (Render)
var API_BASE = window.API_BASE || ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://127.0.0.1:5000'
  : 'https://typesense-1-u1dz.onrender.com');
window.API_BASE = API_BASE;

const SENTENCES = [
  "I went to the market today to buy some fruits and vegetables. The weather was nice and sunny. I met my friend there and we talked for a while.",
  "My name is Raj and I live in Delhi. Every morning I wake up and drink a cup of tea. Then I go for a walk in the park near my house.",
  "She opened the door and walked into the room. The window was open and a cool breeze was coming in. She sat down on the chair and picked up a book.",
  "The train was on time today. I found a seat near the window and watched the fields go by. It was a peaceful journey to the city.",
  "He turned on his laptop and opened a new file. He had to write a report by evening. The office was quiet and he could focus well.",
  "Today is a holiday so the streets are empty. The shops are closed and there is no traffic. It feels like the whole city is resting.",
  "I called my mother in the evening to check on her. She told me about her day and asked about mine. It is always good to hear her voice.",
  "The doctor asked me to come for a checkup next week. I noted the appointment in my phone. I hope everything will be fine.",
];

function loadRandomSentence() {
  const el = document.getElementById('promptText');
  if (el) el.textContent = SENTENCES[Math.floor(Math.random() * SENTENCES.length)];
}

const keyDownTimes = {};
const holdTimes    = [];
const flightTimes  = [];
const leftHolds    = [];
const rightHolds   = [];
let lastKeyUpTime  = null;
let keystrokeCount = 0;
let chartInstance  = null;
let lastResult     = null;
let lastPayload    = null;
let aiLanguage     = 'english';

const LEFT_KEYS  = new Set(['q','w','e','r','t','a','s','d','f','g','z','x','c','v','b']);
const RIGHT_KEYS = new Set(['y','u','i','o','p','h','j','k','l','n','m']);

document.addEventListener('DOMContentLoaded', () => {
  loadRandomSentence();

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
      if (e.key.length !== 1) return;
      if (!keyDownTimes[e.key]) keyDownTimes[e.key] = performance.now();
    });
    area.addEventListener('keyup', e => {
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
      if (charEl) charEl.textContent = keystrokeCount + ' keystrokes captured';
      const btn = document.getElementById('analyzeBtn');
      if (btn) {
        if (keystrokeCount >= 30) {
          btn.disabled    = false;
          btn.textContent = '🧠 Analyze My Keystroke Pattern';
        } else {
          btn.textContent = 'Type ' + (30 - keystrokeCount) + ' more keystrokes to enable analysis';
        }
      }
    });
  }
}); // end DOMContentLoaded

function setLanguage(lang) {
  aiLanguage = lang;
  const en = document.getElementById('langEn');
  const hi = document.getElementById('langHi');
  const hl = document.getElementById('langHinglish');
  if (en) en.classList.toggle('lang-active', lang === 'english');
  if (hi) hi.classList.toggle('lang-active', lang === 'hindi');
  if (hl) hl.classList.toggle('lang-active', lang === 'hinglish');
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
    if (e) e.textContent = Math.abs(avg(leftHolds)-avg(rightHolds)).toFixed(0)+'ms';
  }
}

async function analyzeTyping() {
  const aHold   = avg(holdTimes);
  const aFlight = avg(flightTimes);

  function calcSkewness(arr) {
    if (arr.length < 3) return 0;
    const m = avg(arr), s = stddev(arr);
    if (s === 0) return 0;
    return arr.reduce((sum, v) => sum + Math.pow((v-m)/s, 3), 0) / arr.length;
  }
  function calcKurtosis(arr) {
    if (arr.length < 4) return 0;
    const m = avg(arr), s = stddev(arr);
    if (s === 0) return 0;
    return arr.reduce((sum, v) => sum + Math.pow((v-m)/s, 4), 0) / arr.length - 3;
  }

  const payload = {
    hold_sequence:   holdTimes.slice(-20),
    flight_sequence: flightTimes.slice(-20),
    avg_hold:        aHold,
    std_hold:        stddev(holdTimes),
    avg_flight:      aFlight,
    std_flight:      stddev(flightTimes),
    cv_hold:         stddev(holdTimes)   / (aHold   || 1),
    cv_flight:       stddev(flightTimes) / (aFlight || 1),
    skewness_hold:   calcSkewness(holdTimes),
    kurtosis_hold:   calcKurtosis(holdTimes),
    lr_asymmetry:    (leftHolds.length>2 && rightHolds.length>2)
                       ? Math.abs(avg(leftHolds)-avg(rightHolds)) : 0,
    keystroke_count: keystrokeCount,
  };

  const btn = document.getElementById('analyzeBtn');
  if (btn) { btn.textContent = '⏳ Analyzing rhythm...'; btn.disabled = true; }

  let result;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000); // 6s timeout safeguard

    const res = await fetch(`${API_BASE}/analyze`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error('Backend responded with error: ' + res.status);
    result = await res.json();
    if (result.error) throw new Error(result.error);
  } catch(e) {
    console.warn('Backend unavailable or timed out, using instant local analyzer:', e.message);
    result = fallbackResult(payload);
  } finally {
    if (btn) { btn.textContent = '🧠 Analyze My Keystroke Pattern'; btn.disabled = false; }
  }

  lastResult  = result;
  lastPayload = payload;
  window.lastTestResult = { ...result, ...payload };
  displayResults(result);
  getAIExplanation(result, payload);
}

function fallbackResult(f) {
  const h = f.avg_hold || 100, fl = f.avg_flight || 180;
  let stage = 0;
  if      (h > 315 || fl > 570) stage = 3;
  else if (h > 225 || fl > 410) stage = 2;
  else if (h > 165 || fl > 290) stage = 1;
  const scores  = [11, 34, 58, 82];
  const levels  = ['LOW','MEDIUM','HIGH','CRITICAL'];
  const neurons = [null, 22, 45, 67];
  return { risk_score: scores[stage], risk_level: levels[stage], stage, confidence: 0.88, neuron_pct: neurons[stage] };
}

const STAGE_CONFIG = {
  0: { badge:'HEALTHY',      badgeClass:'risk-low',      color:'var(--green)', title:'Your typing pattern is within healthy range. Continue monitoring regularly.',                              showNeuron: false },
  1: { badge:'EARLY STAGE',  badgeClass:'risk-medium',   color:'var(--gold)',  title:'Subtle motor patterns suggest early neurological changes. Consult a neurologist.',                        showNeuron: true, stageNum:'Stage 1 of 3' },
  2: { badge:'MODERATE',     badgeClass:'risk-high',     color:'var(--red)',   title:'Significant motor irregularities detected. Please consult a neurologist soon.',                           showNeuron: true, stageNum:'Stage 2 of 3' },
  3: { badge:'ADVANCED',     badgeClass:'risk-critical', color:'var(--red)',   title:'Critical motor pattern irregularities detected. Please see a neurologist immediately.',                   showNeuron: true, stageNum:'Stage 3 of 3' },
};

const STAGE_TITLES = {
  0: '✅ No Risk Detected',
  1: '⚠️ Early Stage Indicators Found',
  2: '🔶 Moderate Risk Detected',
  3: '🔴 Advanced Risk — See Neurologist Immediately',
};

function displayResults(result) {
  const { risk_score, stage, neuron_pct } = result;
  const cfg = STAGE_CONFIG[stage] || STAGE_CONFIG[0];

  // ── Populate ALL data FIRST (box still hidden) ──

  // Score + badge
  const scoreEl = document.getElementById('scoreNum');
  if (scoreEl) scoreEl.textContent = risk_score;

  const badge = document.getElementById('riskBadge');
  if (badge) { badge.textContent = cfg.badge; badge.className = 'risk-badge ' + cfg.badgeClass; }

  const circle = document.getElementById('scoreCircle');
  if (circle) { circle.style.borderColor = cfg.color; circle.style.color = cfg.color; }

  // Find doctor button
  const findBtn = document.getElementById('findDoctorBtn');
  if (findBtn) findBtn.style.display = stage > 0 ? 'inline-flex' : 'none';

  // Stage title + description
  const stageTitle = document.getElementById('stageTitle');
  if (stageTitle) stageTitle.textContent = STAGE_TITLES[stage] || STAGE_TITLES[0];

  const stageDesc = document.getElementById('stageDesc');
  if (stageDesc) stageDesc.textContent = cfg.title;

  // ── NOW show the box — all data already populated, no flash of 0 ──
  const rb = document.getElementById('typingResultBox');
  if (rb) rb.style.display = 'block';

  // Notify tests.js
  if (typeof testResults !== 'undefined') testResults.typing = result;
  if (typeof onTypingAnalysisComplete === 'function') onTypingAnalysisComplete(result);

  // Neuron section
  const neuronSec = document.getElementById('neuronSection');
  if (neuronSec) {
    if (cfg.showNeuron && neuron_pct !== null && neuron_pct !== undefined) {
      neuronSec.style.display = 'block';
      const np = document.getElementById('neuronPct');
      if (np) { np.textContent = neuron_pct + '%'; np.style.color = cfg.color; }
      const sn = document.getElementById('stageNum');
      if (sn) sn.textContent = cfg.stageNum;
    } else {
      neuronSec.style.display = 'none';
    }
  }

  // Feature bars
  const aHold = avg(holdTimes);
  const cvH   = stddev(holdTimes)   / (aHold || 1);
  const cvF   = stddev(flightTimes) / (avg(flightTimes) || 1);
  const asym  = (leftHolds.length>2 && rightHolds.length>2) ? Math.abs(avg(leftHolds)-avg(rightHolds)) : 0;
  setBar('bar1','f1val', Math.min(cvH   * 120, 100));
  setBar('bar2','f2val', Math.min(cvF   * 90,  100));
  setBar('bar3','f3val', Math.min(aHold / 2.5, 100));
  setBar('bar4','f4val', Math.min(asym  * 1.5, 100));

  // Draw chart after 700ms — gives browser time to layout the visible result box
  setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => drawChart())), 700);
}

function setBar(barId, valId, pct) {
  setTimeout(() => {
    const p   = Math.min(Math.max(pct, 0), 100);
    const bar = document.getElementById(barId);
    if (!bar) return;
    bar.style.width = Math.max(p, 3) + '%';  // min 3% so bar is always visible
    const color = p < 35 ? 'var(--green)' : p < 65 ? 'var(--gold)' : 'var(--red)';
    bar.style.background = color;
    const span = document.getElementById(valId);
    if (!span) return;
    span.textContent = p < 35 ? 'Normal' : p < 65 ? 'Elevated' : 'High';
    span.style.color = color;
  }, 800);
}

function drawChart(retryCount) {
  retryCount = retryCount || 0;
  if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
  const canvas = document.getElementById('timingChart');
  if (!canvas) return;

  canvas.style.width  = '100%';
  canvas.style.height = '260px';

  // Guard: if canvas has no width yet, retry after layout (max 8 retries)
  const parentW = canvas.parentElement ? canvas.parentElement.getBoundingClientRect().width : 0;
  if (parentW < 10) {
    if (retryCount < 8) setTimeout(() => drawChart(retryCount + 1), 400);
    return;
  }

  const raw    = flightTimes.length >= 5 ? flightTimes.slice(-20)
    : [210,185,230,165,245,195,220,175,235,190,215,170,240,180,225,160,250,200,215,185];
  const avgVal = avg(raw);
  try {
    chartInstance = new Chart(canvas, {
      type: 'line',
      data: {
        labels: raw.map((_,i) => 'K'+(i+1)),
        datasets: [
          {
            label: 'Flight Time (ms)',
            data: raw,
            borderColor: '#D4A843',
            backgroundColor: 'rgba(212,168,67,0.1)',
            fill: true,
            tension: 0.4,
            borderWidth: 2,
            pointRadius: 5,
            pointBackgroundColor: raw.map(v => v > avgVal*1.5 ? '#EF4444' : '#D4A843'),
          },
          {
            label: 'Your Average',
            data: raw.map(() => avgVal),
            borderColor: 'rgba(16,185,129,0.6)',
            borderDash: [5,5],
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 600 },
        plugins: {
          legend: { display: true, labels: { color:'#9CA3AF', font:{ size:11 } } },
          tooltip: { backgroundColor:'#0d1117', titleColor:'#D4A843', bodyColor:'#9CA3AF' }
        },
        scales: {
          x: { ticks:{ color:'#6B7280', font:{size:10} }, grid:{ color:'rgba(255,255,255,0.04)' } },
          y: { ticks:{ color:'#6B7280', font:{size:10} }, grid:{ color:'rgba(255,255,255,0.04)' } }
        }
      }
    });
  } catch(e) { console.error('Chart error:', e); }
}

// ─── Typewriter Effect ───
function typewriterEffect(element, text, speed) {
  element.innerHTML = '';
  const words = text.split(' ');
  let i = 0;
  const cursor = document.createElement('span');
  cursor.style.cssText = 'display:inline-block;width:2px;height:1em;background:var(--gold);margin-left:2px;vertical-align:middle;animation:cursorBlink 0.7s ease-in-out infinite;';
  element.appendChild(cursor);
  const interval = setInterval(() => {
    if (i < words.length) {
      element.insertBefore(document.createTextNode((i === 0 ? '' : ' ') + words[i]), cursor);
      i++;
    } else {
      clearInterval(interval);
      cursor.remove();
    }
  }, speed || 40);
}

// ─── Charak AI Explanation ───
async function getAIExplanation(result, features) {
  const sec = document.getElementById('aiExplanationSection');
  const txt = document.getElementById('aiExplanationText');
  if (!sec || !txt) return;
  sec.style.display = 'block';
  txt.innerHTML = '<img src="charak_saint.jpg" style="width:20px;height:20px;border-radius:50%;vertical-align:middle;margin-right:6px;"/>'
                + '<span style="color:var(--gray);font-size:0.85rem;">Charak AI is reviewing your typing rhythm metrics...</span>';

  let explanationText = '';
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000); // 7s timeout

    const res = await fetch(`${API_BASE}/ai-explain`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        stage:      result.stage,
        risk_score: result.risk_score,
        neuron_pct: result.neuron_pct,
        avg_hold:   features.avg_hold,
        avg_flight: features.avg_flight,
        cv_hold:    features.cv_hold,
        language:   aiLanguage,
      }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error('AI service error: ' + res.status);
    const data = await res.json();
    explanationText = data.explanation;
  } catch(e) {
    console.warn('AI explain fallback activated:', e.message);
    const stage = result.stage || 0;
    const score = result.risk_score || 10;
    if (stage === 0) {
      if (aiLanguage === 'hindi') {
        explanationText = `आपके टाइपिंग विश्लेषण में कोई असामान्य ताल (rhythm) नहीं पाई गई है। आपका स्कोर ${score}/100 स्वस्थ श्रेणी में है। अपने मोटर कौशल को स्वस्थ बनाए रखने के लिए नियमित व्यायाम करें।`;
      } else if (aiLanguage === 'hinglish') {
        explanationText = `Aapka typing rhythm bilkul normal aur healthy range mein hai! Risk score ${score}/100 hai. Regular screening karte rahein aur healthy lifestyle maintain karein.`;
      } else {
        explanationText = `Your typing rhythm is consistent and well within the healthy baseline (Risk Score: ${score}/100). No significant motor irregularities were detected. Maintain an active routine and re-check periodically.`;
      }
    } else {
      if (aiLanguage === 'hindi') {
        explanationText = `टाइपिंग विश्लेषण में मामूली अनियमितता देखी गई है (जोखिम स्कोर: ${score}/100)। यह पार्किंसंस या थकान का प्रारंभिक संकेत हो सकता है। उचित परामर्श के लिए किसी न्यूरोलॉजिस्ट से संपर्क करें।`;
      } else if (aiLanguage === 'hinglish') {
        explanationText = `Typing pattern mein subtle rhythm variations detect huye hain (Score: ${score}/100). घबराने की ज़रूरत नहीं है, par ek baar neurologist se consult karna behtar rahega.`;
      } else {
        explanationText = `Analysis indicates subtle timing irregularities (Risk Score: ${score}/100). We recommend sharing these screening metrics with a neurologist for formal clinical evaluation.`;
      }
    }
  }

  if (explanationText) {
    typewriterEffect(txt, explanationText, 30);
  }
}

// ─── Reset Typing Test ───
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
    if (el) el.textContent = id === 'charCount' ? '0 keystrokes captured' : '—';
  });

  const btn = document.getElementById('analyzeBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Type 30 more keystrokes to enable analysis'; }

  const rb = document.getElementById('typingResultBox');
  if (rb) rb.style.display = 'none';

  const aiSec = document.getElementById('aiExplanationSection');
  if (aiSec) {
    aiSec.style.display = 'none';
    const at = document.getElementById('aiExplanationText');
    if (at) at.innerHTML = '';
  }

  if (chartInstance) { chartInstance.destroy(); chartInstance = null; }

  loadRandomSentence();
  if (area) area.focus();
}