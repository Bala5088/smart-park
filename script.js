// script.js — Module 1: Auth & Role Selection + navigation demo
const API_BASE = 'http://localhost:5000/api';

let selectedRole = 'driver';   // for auth forms
let currentUser = null;
let map, routingControl, userMarker;

const authScreen = document.getElementById('auth-screen');
const successScreen = document.getElementById('success-screen');
const dashboardScreen = document.getElementById('dashboard-screen');

// ---------- Tab switching (Login / Register) ----------
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`${btn.dataset.tab}-form`).classList.add('active');
  });
});

// ---------- Role toggle (Driver / Owner) ----------
document.querySelectorAll('.role-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    selectedRole = btn.dataset.role;

    const ownerFields = document.getElementById('owner-fields');
    if (selectedRole === 'owner') {
      ownerFields.classList.remove('hidden');
      document.querySelector('[name="address"]').required = true;
      document.querySelector('[name="slotCount"]').required = true;
    } else {
      ownerFields.classList.add('hidden');
      document.querySelector('[name="address"]').required = false;
      document.querySelector('[name="slotCount"]').required = false;
    }
  });
});

// ---------- Register ----------
document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('register-error');
  errorEl.textContent = '';

  const form = e.target;
  const payload = {
    name: form.name.value,
    email: form.email.value,
    password: form.password.value,
    role: selectedRole,
    address: form.address ? form.address.value : undefined,
    slotCount: form.slotCount ? form.slotCount.value : undefined
  };

  try {
    const res = await fetch(`${API_BASE}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (!res.ok) {
      errorEl.textContent = data.error || 'Registration failed.';
      return;
    }

    currentUser = data.user;
    showSuccess(
      'Account created!',
      `Welcome, ${data.user.name}. You're registered as a ${data.user.role}.`
    );
  } catch (err) {
    errorEl.textContent = 'Could not reach server. Is it running on port 5000?';
  }
});

// ---------- Login ----------
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('login-error');
  errorEl.textContent = '';

  const form = e.target;
  const payload = {
    email: form.email.value,
    password: form.password.value,
    role: selectedRole
  };

  try {
    const res = await fetch(`${API_BASE}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (!res.ok) {
      errorEl.textContent = data.error || 'Login failed.';
      return;
    }

    currentUser = data.user;
    showSuccess('Welcome back!', `Logged in as ${data.user.name} (${data.user.role}).`);
  } catch (err) {
    errorEl.textContent = 'Could not reach server. Is it running on port 5000?';
  }
});

// ---------- Success screen → continue ----------
function showSuccess(title, message) {
  authScreen.classList.add('hidden');
  successScreen.classList.remove('hidden');
  document.getElementById('success-title').textContent = title;
  document.getElementById('success-message').textContent = message;
}

document.getElementById('continue-btn').addEventListener('click', () => {
  successScreen.classList.add('hidden');
  if (!currentUser) {
    authScreen.classList.remove('hidden');
    return;
  }

  dashboardScreen.classList.remove('hidden');
  document.getElementById('dash-username').textContent = currentUser.name;
  initMap();
  loadAvailableSlots();

  const heading = document.querySelector('.slot-list h3');
  const hint = document.querySelector('.map-hint');

  if (currentUser.role === 'owner') {
    heading.textContent = 'Your parking spaces';
    hint.textContent = 'Your spaces are shown on the map. Drivers can book them once they are available.';
  } else {
    heading.textContent = 'Available Slots';
    hint.textContent = 'Select a slot on the left, then click "Navigate" to draw a route from your current location.';
  }
});

document.getElementById('logout-btn').addEventListener('click', () => {
  currentUser = null;
  dashboardScreen.classList.add('hidden');
  authScreen.classList.remove('hidden');
});

// ---------- Map & navigation (driver dashboard) ----------
function initMap() {
  map = L.map('map').setView([13.0827, 80.2707], 14); // default: Chennai
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors'
  }).addTo(map);

  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(pos => {
      const { latitude, longitude } = pos.coords;
      map.setView([latitude, longitude], 14);
      userMarker = L.marker([latitude, longitude], {
        title: 'You are here'
      }).addTo(map).bindPopup('You are here').openPopup();
    });
  }
}

async function loadAvailableSlots() {
  const container = document.getElementById('slot-list-container');
  container.innerHTML = '<p>Loading slots…</p>';

  try {
    const res = await fetch(`${API_BASE}/slots/available`);
    const slots = await res.json();

    if (!slots.length) {
      container.innerHTML = '<p>No available slots yet.</p>';
      return;
    }

    container.innerHTML = '';
    slots.forEach(slot => {
      const card = document.createElement('div');
      card.className = 'slot-card';
      card.innerHTML = `
        <h4>Slot ${slot.slotNumber}</h4>
        <p>${slot.address}</p>
        <button data-lat="${slot.lat}" data-lng="${slot.lng}" data-name="${slot.slotNumber}">
          🧭 Navigate
        </button>
      `;
      container.appendChild(card);

      L.marker([slot.lat, slot.lng]).addTo(map).bindPopup(`Slot ${slot.slotNumber}`);

      card.querySelector('button').addEventListener('click', (ev) => {
        navigateToSlot(parseFloat(ev.target.dataset.lat), parseFloat(ev.target.dataset.lng));
      });
    });
  } catch (err) {
    container.innerHTML = '<p>Could not load slots. Check server connection.</p>';
  }
}

function navigateToSlot(destLat, destLng) {
  if (!navigator.geolocation) {
    alert('Geolocation not supported by your browser.');
    return;
  }

  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude, longitude } = pos.coords;

    if (routingControl) {
      map.removeControl(routingControl);
    }

    routingControl = L.Routing.control({
      waypoints: [
        L.latLng(latitude, longitude),
        L.latLng(destLat, destLng)
      ],
      routeWhileDragging: false,
      show: true,
      addWaypoints: false
    }).addTo(map);
  }, () => {
    alert('Could not get your location. Please allow location access.');
  });
}