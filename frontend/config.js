// ─── TypeSense — Global Config & Fast Backend Pre-Warming ───
var API_BASE = window.API_BASE || ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://127.0.0.1:5000'
  : 'https://typesense-1-u1dz.onrender.com');
window.API_BASE = API_BASE;

// ── Instant Background Backend Warm-up (Prevents 30s Cold Starts) ──
(function preWarmBackend() {
  try {
    if (navigator.onLine !== false) {
      fetch(API_BASE + '/health', { method: 'GET', mode: 'cors', keepalive: true })
        .then(function(res) { return res.json(); })
        .then(function(data) { console.log('[TypeSense] Backend warmed up & ready:', data.status || 'OK'); })
        .catch(function() { /* silent background catch */ });
    }
  } catch (e) { }
})();
