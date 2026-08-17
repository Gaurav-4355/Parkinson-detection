// ─── TypeSense — Global Config ───
// Single source of truth for the backend API URL.
// This file is loaded FIRST in every HTML page (before any other scripts).

var API_BASE = window.API_BASE || ((window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://127.0.0.1:5000'
  : 'https://typesense-backend.onrender.com');
window.API_BASE = API_BASE;
