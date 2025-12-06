let map, marker;
const defaultLocation = [25.4358, 81.8463]; // Prayagraj
const ownerMarkers = {};
let ownerSse = null;

// Geocode a free-text address using Nominatim (OpenStreetMap). Returns {lat,lng} or null.
async function geocodeAddressOwner(query) {
  if (!query) return null;
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
    if (!res.ok) { console.error('Geocode request failed', res.status); return null; }
    const arr = await res.json();
    if (!arr || arr.length === 0) return null;
    const r = arr[0];
    return { lat: parseFloat(r.lat), lng: parseFloat(r.lon) };
  } catch (e) { console.error('Geocode error', e); return null; }
}

function initOwnerMap() {
  map = L.map('ownerMap').setView(defaultLocation, 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors'
  }).addTo(map);

  marker = L.marker(defaultLocation, { draggable: true }).addTo(map);
  updateCoordinates(defaultLocation[0], defaultLocation[1]);

  marker.on('dragend', function(e) {
    const latlng = e.target.getLatLng();
    updateCoordinates(latlng.lat, latlng.lng);
  });

  map.on('click', function(e) {
    marker.setLatLng(e.latlng);
    updateCoordinates(e.latlng.lat, e.latlng.lng);
  });
}

function updateCoordinates(lat, lng) {
  document.getElementById('latitudeInput').value = lat.toFixed(6);
  document.getElementById('longitudeInput').value = lng.toFixed(6);
  document.getElementById('currentCoords').textContent = `Lat: ${lat.toFixed(6)}, Lng: ${lng.toFixed(6)}`;
}

// initialize and bind form after DOM ready
document.addEventListener('DOMContentLoaded', () => {
  initOwnerMap();

  // load owned parkings list
  loadOwnedList();

  // wire Find on Map (address search) button
  const findBtn = document.getElementById('findOnMapBtn');
  if (findBtn) {
    findBtn.addEventListener('click', async () => {
      const q = document.getElementById('locationInputOwner')?.value?.trim();
      if (!q) { alert('Please enter a location to search'); return; }
      findBtn.disabled = true;
      const g = await geocodeAddressOwner(q);
      findBtn.disabled = false;
      if (!g) { alert('Location not found. Try a more specific query.'); return; }
      // move marker and update inputs
      marker.setLatLng([g.lat, g.lng]);
      map.setView([g.lat, g.lng], 16);
      updateCoordinates(g.lat, g.lng);
    });
  }
  // wire Set on Map button to position the marker from manual inputs
  const setBtn = document.getElementById('setMarkerBtn');
  if (setBtn) {
    setBtn.addEventListener('click', () => {
      try {
        const lat = parseFloat(document.getElementById('latitudeInput').value);
        const lng = parseFloat(document.getElementById('longitudeInput').value);
        if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          alert('Please enter valid latitude and longitude values');
          return;
        }
        const latlng = L.latLng(lat, lng);
        marker.setLatLng(latlng);
        map.setView(latlng, 16);
        updateCoordinates(lat, lng);
      } catch (e) { console.error('Failed to set marker from inputs', e); alert('Failed to set marker'); }
    });
  }

  const form = document.getElementById('parkingRegistrationForm');
  if (!form) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    // read logged-in user info
    const userJson = localStorage.getItem('user');
    let user = null;
    try { user = userJson ? JSON.parse(userJson) : null; } catch (e) { user = null; }

    if (!user || user.role !== 'OWNER') {
      alert('Please login as a Parking Owner before registering a parking space.');
      return;
    }

    const formData = {
      ownerId: user.id,
      title: document.getElementById('title').value,
      latitude: parseFloat(document.getElementById('latitudeInput').value),
      longitude: parseFloat(document.getElementById('longitudeInput').value),
      capacity: parseInt(document.getElementById('capacity').value) || 0,
      rate: parseFloat(document.getElementById('rate').value) || 0,
      description: document.getElementById('description').value,
      vehicleTypes: (function(){
        const sel = document.getElementById('vehicleTypes');
        if (!sel) return '';
        return Array.from(sel.selectedOptions).map(o => o.value).join(', ');
      })(),
    };

    // include Authorization header with JWT from localStorage
    const token = user?.token || user?.tokenString || user?.accessToken || null;
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const res = await fetch('/api/parking/register', {
      method: 'POST',
      headers,
      body: JSON.stringify(formData)
    });

    if (res.ok) {
        const saved = await res.json();
        // add marker locally immediately with occupancy controls
      const m = L.marker([saved.latitude, saved.longitude]).addTo(map);
      m.bindPopup(popupForOwner(saved));
      ownerMarkers[saved.id] = m;
      // refresh owned list
      await loadOwnedList();
        alert('Parking Space Registered!');
        form.reset();
    } else {
      const err = await res.json().catch(() => ({}));
      alert('Error registering parking: ' + (err.error || res.statusText));
    }
  });
});

  function popupForOwner(saved) {
    const occupied = saved.occupied || 0;
    return `
      <div>
        <strong>${escapeHtml(saved.title)}</strong><br/>
        ${occupied} / ${saved.capacity} occupied<br/>
        <button onclick="changeOccupancy(${saved.id}, ${occupied - 1})">-</button>
        <button onclick="changeOccupancy(${saved.id}, ${occupied + 1})">+</button>
      </div>
    `;
  }

  async function changeOccupancy(id, newOccupied) {
    if (newOccupied < 0) newOccupied = 0;
    try {
      const userJson = localStorage.getItem('user');
      let user = null;
      try { user = userJson ? JSON.parse(userJson) : null; } catch(e) { user = null; }
      const token = user?.token || user?.tokenString || user?.accessToken || null;
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = 'Bearer ' + token;
      const res = await fetch(`/api/parking/${id}/occupancy`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ occupied: newOccupied })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert('Failed to update occupancy: ' + (err.error || res.statusText));
        return null;
      }
      const updated = await res.json();
        console.debug('changeOccupancy: server returned', updated);
      // update marker popup if exists
      if (ownerMarkers[id]) {
        ownerMarkers[id].getPopup().setContent(popupForOwner(updated));
      }
      // refresh owned list to reflect new counts
      await loadOwnedList();
        // also notify visitor map on same page (if loaded)
        try { if (window.addOrUpdateMarker) window.addOrUpdateMarker(updated); } catch(e) { /* ignore */ }
      return updated;
    } catch (e) {
      console.error(e);
      alert('Failed to update occupancy');
      return null;
    }
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"'`]/g, (c) => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;','`':'&#96;'}[c]));
  }

async function loadOwnedList() {
  const userJson = localStorage.getItem('user');
  let user = null;
  try { user = userJson ? JSON.parse(userJson) : null; } catch (e) { user = null; }
  const listEl = document.getElementById('existingListings') || document.getElementById('ownedList');
  if (!listEl) return;
  listEl.innerHTML = '';
  if (!user || user.role !== 'OWNER') {
    listEl.innerHTML = '<p>Please login as an Owner to see your parkings.</p>';
    return;
  }
  try {
  const token = user?.token || user?.tokenString || user?.accessToken || null;
  const headers = {};
  if (token) headers['Authorization'] = 'Bearer ' + token;
  const res = await fetch(`/api/parking/owner/${user.id}`, { headers });
    if (!res.ok) { listEl.innerHTML = '<p>Failed to load owned parkings</p>'; return; }
    const data = await res.json();
    // clear previous owner markers to avoid duplicates
    clearOwnerMarkers();

    data.forEach(p => {
      // create a Bootstrap card for each owned parking (matches visitor style)
      const card = document.createElement('div');
      card.className = 'card mb-2';
      card.dataset.parkingId = p.id;
      const body = document.createElement('div'); body.className = 'card-body p-2';
      const title = document.createElement('h6'); title.className = 'mb-1'; title.innerText = p.title || '';
      const available = p.capacity - (p.occupied || 0);
      // show types and rate
      const typesText = p.vehicleTypes ? p.vehicleTypes : (p.description ? p.description : '');
      const meta = document.createElement('div'); meta.className = 'small text-muted';
      meta.innerText = `${available} / ${p.capacity} occupied` + (typesText ? ` · ${typesText} | ₹${p.rate}/hour` : ` · ₹${p.rate}/hour`);
      body.appendChild(title); body.appendChild(meta);

      const btnRow = document.createElement('div'); btnRow.className = 'mt-2'; btnRow.style.textAlign = 'right';
      const focusBtn = document.createElement('button');
      focusBtn.textContent = 'Focus'; focusBtn.className = 'btn btn-sm btn-outline-secondary me-2';
      focusBtn.addEventListener('click', () => { map.setView([p.latitude, p.longitude], 17); if (ownerMarkers[p.id]) ownerMarkers[p.id].openPopup(); });
      const dec = document.createElement('button'); dec.textContent = '-'; dec.className = 'btn btn-sm btn-outline-secondary me-2';
      dec.addEventListener('click', async () => { const updated = await changeOccupancy(p.id, Math.max(0,(p.occupied||0) - 1)); if (updated) updateOwnedListItem(updated); });
      const inc = document.createElement('button'); inc.textContent = '+'; inc.className = 'btn btn-sm btn-primary';
      inc.addEventListener('click', async () => { const updated = await changeOccupancy(p.id, (p.occupied||0) + 1); if (updated) updateOwnedListItem(updated); });
      const del = document.createElement('button'); del.textContent = 'Delete'; del.className = 'btn btn-sm btn-danger ms-2';
      del.addEventListener('click', async () => {
        if (!confirm('Delete this parking space? This action cannot be undone.')) return;
        const ok = await deleteParking(p.id);
        if (ok) {
          // remove card and marker
          if (ownerMarkers[p.id]) { try { if (map.hasLayer && map.hasLayer(ownerMarkers[p.id])) map.removeLayer(ownerMarkers[p.id]); } catch(e){} delete ownerMarkers[p.id]; }
          const card = listEl.querySelector(`.card[data-parking-id="${p.id}"]`);
          if (card) card.remove();
        }
      });
      btnRow.appendChild(focusBtn); btnRow.appendChild(dec); btnRow.appendChild(inc);
      btnRow.appendChild(del);
      body.appendChild(btnRow);
      card.appendChild(body);
      listEl.appendChild(card);

      // ensure marker exists (we cleared markers above so this will re-add)
      const m = L.marker([p.latitude, p.longitude]).addTo(map);
      m.bindPopup(popupForOwner(p));
      ownerMarkers[p.id] = m;
    });
    // subscribe once to SSE for owner updates
    if (!!window.EventSource && !ownerSse) {
      ownerSse = new EventSource('/api/parking/stream');
      ownerSse.addEventListener('parking-added', (ev) => {
        try {
          const spot = JSON.parse(ev.data);
          if (spot.ownerId === user.id) {
            // reload list (debounced briefly to coalesce rapid events)
            setTimeout(loadOwnedList, 200);
          }
        } catch (e) { console.error(e); }
      });
      ownerSse.addEventListener('parking-updated', (ev) => {
        try {
          const spot = JSON.parse(ev.data);
          if (spot.ownerId === user.id) setTimeout(loadOwnedList, 200);
        } catch (e) { console.error(e); }
      });
      ownerSse.addEventListener('error', (e) => { console.warn('ownerSse error', e); });
    }
  } catch (e) {
    console.error(e);
    listEl.innerHTML = '<p>Error loading owned parkings</p>';
  }
}

async function deleteParking(id) {
  try {
    const userJson = localStorage.getItem('user');
    let user = null; try { user = userJson ? JSON.parse(userJson) : null; } catch(e) { user = null; }
    const token = user?.token || user?.tokenString || user?.accessToken || null;
    const headers = {};
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const res = await fetch(`/api/parking/${id}`, { method: 'DELETE', headers });
    if (!res.ok) {
      const err = await res.json().catch(()=>({}));
      alert('Failed to delete: ' + (err.error || res.statusText));
      return false;
    }
    // success
    return true;
  } catch (e) { console.error(e); alert('Failed to delete parking'); return false; }
}

function updateOwnedListItem(p) {
  try {
    const listEl = document.getElementById('existingListings') || document.getElementById('ownedList');
    if (!listEl) return;
    const el = listEl.querySelector(`.card[data-parking-id="${p.id}"]`);
    const available = p.capacity - (p.occupied || 0);
    if (el) {
      // update card contents
      const title = el.querySelector('h6'); if (title) title.innerText = p.title || '';
      const meta = el.querySelector('.small'); if (meta) {
        const available = p.capacity - (p.occupied || 0);
        const typesText = p.vehicleTypes ? p.vehicleTypes : (p.description ? p.description : '');
        meta.innerText = `${available} / ${p.capacity} occupied` + (typesText ? ` · ${typesText} | ₹${p.rate}/hour` : ` · ₹${p.rate}/hour`);
      }
    } else {
      // not found: reload full list
      loadOwnedList();
    }
  } catch (e) { console.error('updateOwnedListItem error', e); }
}

function clearOwnerMarkers() {
  Object.keys(ownerMarkers).forEach(k => {
    try {
      const m = ownerMarkers[k];
      if (m && map.hasLayer && map.hasLayer(m)) map.removeLayer(m);
    } catch (e) { /* ignore */ }
    delete ownerMarkers[k];
  });
}
