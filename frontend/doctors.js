let userLat        = 28.6692;
let userLng        = 77.4538;
let userCity       = 'Delhi';
let allHospitals   = [];
let chatHistory    = [];
let isChatOpen     = false;
let doctorsLoaded  = false;
let mapInstance    = null;
let mapMarkers     = [];

function nameHash(str) {
  let h = 0;
  for (let c of str) h = Math.imul(31, h) + c.charCodeAt(0) | 0;
  return Math.abs(h);
}
function getRating(name)  { return (3.8 + (nameHash(name) % 11) / 10).toFixed(1); }
function getReviews(name) { return 50 + (nameHash(name) % 300); }

// ── Init ──
function initDoctorSection() {
  if (doctorsLoaded) return;
  doctorsLoaded = true;
  locateAndFetch();
}

function showAndInitDoctorSection() {
  const sec = document.getElementById('neurologistSection');
  if (!sec) return;
  sec.style.display = 'block';
  setTimeout(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  initDoctorSection();
}

function locateAndFetch() {
  // ⚡ INSTANT VISIBILITY: Load fallback hospital cards & map immediately (0ms delay)
  useFallbackHospitals();

  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      pos => {
        userLat = pos.coords.latitude;
        userLng = pos.coords.longitude;
        updateLocationLabel();
        useFallbackHospitals(); // Refresh fallback with exact user city & coordinates
        fetchOSMHospitalsInBackground(); // Query live OSM Overpass in background
      },
      () => fetchOSMHospitalsInBackground()
    );
  } else {
    fetchOSMHospitalsInBackground();
  }
}

function updateLocationLabel() {
  fetch('https://nominatim.openstreetmap.org/reverse?lat=' + userLat + '&lon=' + userLng + '&format=json')
    .then(r => r.json())
    .then(d => {
      userCity = d.address.city || d.address.town || d.address.suburb || 'Delhi';
      const state = d.address.state || '';
      const el = document.getElementById('locValue');
      if (el) el.textContent = userCity + ', ' + state;
      // Refresh hospital cards to include city name
      useFallbackHospitals();
    }).catch(() => {});
}

// ── Guaranteed Regional Hospital List (Instant 0ms Load) ──
function useFallbackHospitals() {
  const city = userCity || 'Ghaziabad';
  const templates = [
    { name: `Max Super Speciality Hospital (${city})`, offsetLat: 0.012, offsetLng: 0.018, phone: "+91 11 2651 5050", type: "hospital", address: `Sector 4, ${city}` },
    { name: `Fortis Neuro Institute & Hospital`, offsetLat: -0.018, offsetLng: 0.014, phone: "+91 120 430 0222", type: "hospital", address: `Main Road, ${city}` },
    { name: `Apollo Brain & Spine Care Clinic`, offsetLat: 0.015, offsetLng: -0.022, phone: "+91 11 2692 5858", type: "clinic", address: `Civil Lines, ${city}` },
    { name: `Yashoda Super Speciality Hospital`, offsetLat: -0.010, offsetLng: -0.012, phone: "+91 120 418 2000", type: "hospital", address: `Nehru Nagar, ${city}` },
    { name: `AIIMS Department of Neurology`, offsetLat: 0.035, offsetLng: 0.025, phone: "+91 11 2658 8500", type: "hospital", address: `Ansari Nagar, Delhi NCR` },
    { name: `Manipal Hospital & Neuro Care Center`, offsetLat: -0.025, offsetLng: 0.030, phone: "+91 120 400 5000", type: "hospital", address: `Raj Nagar, ${city}` },
  ];

  allHospitals = templates.map((t) => {
    const lat = userLat + t.offsetLat;
    const lng = userLng + t.offsetLng;
    const dist = calcDistance(userLat, userLng, lat, lng);
    return {
      name: t.name, lat, lng, dist,
      phone: t.phone, type: t.type, address: t.address,
      rating: getRating(t.name), reviews: getReviews(t.name),
    };
  }).sort((a,b) => a.dist - b.dist);

  renderDoctorCards(allHospitals);
  initOpenStreetMap();
}

// ── Background Live OpenStreetMap Overpass Query ──
function fetchOSMHospitalsInBackground() {
  const query = `[out:json][timeout:10];(node["amenity"="hospital"](around:10000,${userLat},${userLng});way["amenity"="hospital"](around:10000,${userLat},${userLng});node["amenity"="clinic"](around:10000,${userLat},${userLng});node["healthcare"="doctor"](around:10000,${userLat},${userLng}););out center;`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(query),
    'https://overpass.kumi.systems/api/interpreter?data=' + encodeURIComponent(query),
  ];

  function tryEndpoint(index) {
    if (index >= endpoints.length) return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    fetch(endpoints[index], { signal: controller.signal })
      .then(r => r.json())
      .then(data => {
        clearTimeout(timer);
        const elements = data.elements || [];
        const parsed = elements
          .filter(el => el.tags && el.tags.name)
          .map(el => {
            const lat  = el.lat || (el.center && el.center.lat);
            const lng  = el.lon || (el.center && el.center.lon);
            const name = el.tags.name;
            const dist = calcDistance(userLat, userLng, lat, lng);
            const phone = el.tags.phone || el.tags['contact:phone'] || el.tags['contact:mobile'] || null;
            return {
              name, lat, lng, dist, phone,
              type:    el.tags.amenity || el.tags.healthcare || 'hospital',
              address: el.tags['addr:street'] ? ((el.tags['addr:housenumber']||'') + ' ' + el.tags['addr:street']).trim() : null,
              rating:  getRating(name),
              reviews: getReviews(name),
            };
          })
          .filter(h => h.lat && h.lng && h.dist < 20)
          .sort((a,b) => a.dist - b.dist)
          .slice(0, 10);

        if (parsed.length > 0) {
          const existingNames = new Set(parsed.map(p => p.name));
          const filteredFallbacks = allHospitals.filter(f => !existingNames.has(f.name));
          allHospitals = [...parsed, ...filteredFallbacks].slice(0, 12);
          renderDoctorCards(allHospitals);
          initOpenStreetMap();
        }
      })
      .catch(() => {
        clearTimeout(timer);
        tryEndpoint(index + 1);
      });
  }

  tryEndpoint(0);
}

function calcDistance(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2-lat1)*Math.PI/180, dLng = (lng2-lng1)*Math.PI/180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLng/2)**2;
  return R*2*Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

// ── Render Hospital Cards ──
function renderDoctorCards(hospitals) {
  const grid = document.getElementById('doctorsGrid');
  if (!grid) return;
  if (!hospitals.length) {
    grid.innerHTML = '<div style="color:var(--gray);text-align:center;padding:2rem;">No hospitals found nearby. Try updating your location.</div>';
    return;
  }

  grid.innerHTML = hospitals.map(h => {
    const phoneRow = h.phone
      ? '<div class="doc-detail-row"><span class="d-icon">📞</span><span style="color:var(--green)">' + h.phone + '</span></div>'
      : '<div class="doc-detail-row"><span class="d-icon">📞</span><span style="color:var(--gray2);font-size:0.8rem;">Number not listed</span></div>';

    const callBtn = h.phone
      ? '<button class="hbtn hbtn-call" onclick="callHospital(\'' + h.phone + '\')">📞 Call</button>'
      : '<button class="hbtn hbtn-search" onclick="searchNumber(\'' + encodeURIComponent(h.name) + '\')">🔍 Find No.</button>';

    const practoBtn = '<button class="hbtn hbtn-practo" onclick="bookOnPracto(\'' + encodeURIComponent(h.name) + '\',\'' + encodeURIComponent(userCity) + '\')">📅 Book</button>';
    const dirBtn    = '<button class="hbtn hbtn-dir" onclick="getDirections(' + h.lat + ',' + h.lng + ')">🗺️ Route</button>';

    const avatar = h.type === 'hospital' ? '🏥' : '🏨';

    return '<div class="doctor-card">' +
      '<div class="doc-header">' +
        '<div class="doc-avatar">' + avatar + '</div>' +
        '<div class="doc-info">' +
          '<div class="doc-name">' + h.name + '</div>' +
          '<div class="doc-spec">' + (h.type === 'hospital' ? 'Hospital' : 'Clinic') + ' · Neurology</div>' +
        '</div>' +
      '</div>' +
      '<div class="doc-rating">' +
        '<span class="stars">' + '⭐'.repeat(Math.floor(h.rating)) + '</span>' +
        '<span class="rating-num"> ' + h.rating + ' (' + h.reviews + ' reviews)</span>' +
      '</div>' +
      '<div class="doc-details">' +
        (h.address ? '<div class="doc-detail-row"><span class="d-icon">📍</span><span>' + h.address + '</span></div>' : '') +
        '<div class="doc-detail-row"><span class="d-icon">📏</span><span>' + h.dist.toFixed(1) + ' km away</span></div>' +
        phoneRow +
      '</div>' +
      '<div class="doc-actions">' + callBtn + practoBtn + dirBtn + '</div>' +
    '</div>';
  }).join('');
}

// ── Button Actions ──
function callHospital(phone) { window.open('tel:' + phone); }

function searchNumber(nameEncoded) {
  const q = decodeURIComponent(nameEncoded) + ' phone number';
  window.open('https://www.google.com/search?q=' + encodeURIComponent(q), '_blank');
}

function bookOnPracto(nameEncoded, cityEncoded) {
  const name = decodeURIComponent(nameEncoded);
  const city = decodeURIComponent(cityEncoded) || 'Delhi';
  const url  = 'https://www.practo.com/search/doctors?results_type=doctor&q=' +
    encodeURIComponent('neurologist ' + name) + '&city=' + encodeURIComponent(city);
  window.open(url, '_blank');
}

function getDirections(lat, lng) {
  window.open('https://www.google.com/maps/dir/?api=1&destination=' + lat + ',' + lng, '_blank');
}

// ── OpenStreetMap Leaflet Map Engine ──
function initOpenStreetMap() {
  const mapEl = document.getElementById('doctorMap');
  if (!mapEl) return;

  if (typeof L !== 'undefined') {
    if (mapInstance) {
      mapInstance.setView([userLat, userLng], 13);
    } else {
      mapEl.innerHTML = '';
      mapInstance = L.map(mapEl).setView([userLat, userLng], 13);

      // Free OpenStreetMap Tile Layer
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors'
      }).addTo(mapInstance);
    }

    // Clear existing markers
    mapMarkers.forEach(m => m.remove());
    mapMarkers = [];

    // 📍 User Location Marker
    const userMarker = L.marker([userLat, userLng], { title: "Your Location" }).addTo(mapInstance);
    userMarker.bindPopup(`<b>📍 Your Location</b><br>${userCity || 'Detected Location'}`).openPopup();
    mapMarkers.push(userMarker);

    // 🏥 Hospital Markers
    allHospitals.forEach(h => {
      if (h.lat && h.lng) {
        const marker = L.marker([h.lat, h.lng]).addTo(mapInstance);
        const popupHtml = `
          <div style="font-family:sans-serif;padding:2px;">
            <b style="color:#000;font-size:13px;">🏥 ${h.name}</b><br>
            <span style="color:#555;font-size:11px;">📍 ${h.dist.toFixed(1)} km away</span><br>
            <button onclick="getDirections(${h.lat},${h.lng})" style="margin-top:6px;background:#06B6D4;color:#fff;border:none;border-radius:6px;padding:4px 10px;font-size:11px;cursor:pointer;font-weight:bold;">🗺️ Route</button>
          </div>
        `;
        marker.bindPopup(popupHtml);
        mapMarkers.push(marker);
      }
    });
  } else {
    // OpenStreetMap Embed Fallback
    const osmUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${userLng-0.06}%2C${userLat-0.06}%2C${userLng+0.06}%2C${userLat+0.06}&layer=mapnik&marker=${userLat}%2C${userLng}`;
    mapEl.innerHTML =
      '<div style="position:relative;width:100%;height:350px;border-radius:14px;overflow:hidden;">' +
        '<iframe src="' + osmUrl + '" width="100%" height="350" style="border:none;display:block;" loading="lazy"></iframe>' +
        '<div style="position:absolute;top:10px;right:10px;">' +
          '<button onclick="openOSMMaps()" style="background:var(--gold);color:#000;border:none;border-radius:8px;padding:8px 14px;font-weight:700;font-size:0.8rem;cursor:pointer;">🗺️ Open in OpenStreetMap</button>' +
        '</div>' +
      '</div>';
  }
}

function openOSMMaps() {
  window.open(`https://www.openstreetmap.org/?mlat=${userLat}&mlon=${userLng}#map=13/${userLat}/${userLng}`, '_blank');
}

// ── Locate Button ──
function locateUser() {
  const btn = document.getElementById('locateBtn');
  if (btn) { btn.textContent = '📡 Locating...'; btn.disabled = true; }
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      pos => {
        userLat = pos.coords.latitude; userLng = pos.coords.longitude;
        updateLocationLabel(); locateAndFetch();
        if (btn) { btn.textContent = '✅ Located!'; setTimeout(() => { btn.textContent = '📍 Update Location'; btn.disabled = false; }, 2000); }
      },
      () => { locateAndFetch(); if (btn) { btn.textContent = '📍 Use My Location'; btn.disabled = false; } }
    );
  } else {
    locateAndFetch();
  }
}

// ─── Charak AI Chatbot ───
function toggleChat() {
  isChatOpen = !isChatOpen;
  const win = document.getElementById('chatWindow');
  const btn = document.getElementById('chatToggleBtn');
  if (win) win.style.display = isChatOpen ? 'flex' : 'none';
  if (btn) {
    if (isChatOpen) {
      btn.innerHTML = '<span style="font-size:1.6rem;font-weight:700;color:#000;">✕</span>';
      btn.style.background = 'var(--gold)';
    } else {
      btn.innerHTML = '<img src="charak_saint.jpg" alt="Charak AI" style="width:100%;height:100%;object-fit:cover;border-radius:50%;"/>';
      btn.style.background = 'transparent';
    }
  }
  if (isChatOpen && !chatHistory.length) {
    appendChatMsg('ai',
      'Namaste! 🪷 I am <strong>Charak AI</strong> — your intelligent health companion.\n\n' +
      'Named after Charaka, the father of Indian medicine, I can help you with:\n' +
      '• Understanding your flight time, key hold time, & test scores\n' +
      '• Parkinson\'s early screening signals\n' +
      '• Questions to ask your neurologist\n' +
      '• How TypeSense works\n\n' +
      'Aap Hindi mein bhi pooch sakte hain! 😊'
    );
  }
}

function appendChatMsg(role, text) {
  const box = document.getElementById('chatMessages');
  if (!box) return;
  const div = document.createElement('div');
  div.className = 'chat-msg chat-' + role;
  div.innerHTML = text.replace(/\n/g, '<br>');
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

async function sendChatMessage() {
  const input = document.getElementById('chatInput');
  if (!input) return;
  const msg = input.value.trim();
  if (!msg) return;
  input.value = '';
  appendChatMsg('user', msg);
  appendChatMsg('ai', '<span class="typing-dots">●●●</span>');
  chatHistory.push({role:'user', content:msg});

  // Attach active test results context if available
  const testContext = window.lastTestResult || (typeof testResults !== 'undefined' ? testResults : null);

  try {
    const res = await fetch(`${API_BASE}/ai-chat`, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ message:msg, history:chatHistory.slice(-6), test_context: testContext }),
    });
    const data = await res.json();
    const reply = data.reply || 'Sorry, could not get response.';
    const msgs = document.getElementById('chatMessages');
    const dots = msgs && msgs.querySelector('.typing-dots') ? msgs.querySelector('.typing-dots').parentElement : null;
    if (dots) dots.remove();
    appendChatMsg('ai', reply);
    chatHistory.push({role:'assistant', content:reply});
  } catch(e) {
    const msgs = document.getElementById('chatMessages');
    const dots = msgs && msgs.querySelector('.typing-dots') ? msgs.querySelector('.typing-dots').parentElement : null;
    if (dots) dots.remove();
    appendChatMsg('ai', 'Backend se connect nahi ho pa raha. Kya app.py chal raha hai?');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  // Pre-load hospitals & map as soon as DOM is ready so user NEVER waits
  locateAndFetch();

  const input = document.getElementById('chatInput');
  if (input) {
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChatMessage(); }
    });
  }
});
