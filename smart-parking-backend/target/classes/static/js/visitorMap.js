let map;
const markers = {};
let cluster;
let selectedCenter = null;
let selectionMarker = null;
let selectionCircle = null;

// Geocode a free-text address using Nominatim (OpenStreetMap).
// Returns {lat, lng} or null if not found.
async function geocodeAddress(query) {
  if (!query) return null;
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
    if (!res.ok) {
      console.error('Geocode request failed', res.status);
      return null;
    }
    const arr = await res.json();
    if (!arr || arr.length === 0) return null;
    const r = arr[0];
    return { lat: parseFloat(r.lat), lng: parseFloat(r.lon) };
  } catch (e) {
    console.error('Geocode error', e);
    return null;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  map = L.map('map').setView([25.4358, 81.8463], 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors'
  }).addTo(map);

  // marker clustering
  if (L.markerClusterGroup) {
    cluster = L.markerClusterGroup();
    map.addLayer(cluster);
  }

  // Try geolocation — if available, load nearby by default; otherwise load all
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const { latitude, longitude } = pos.coords;
      map.setView([latitude, longitude], 15);
      L.marker([latitude, longitude]).addTo(map).bindPopup('You are here');
      // fetch nearby by default
      const radius = parseFloat(document.getElementById('radiusInput')?.value || 2);
      try {
        const res = await fetch(`/api/parking/nearby?lat=${latitude}&lng=${longitude}&radiusKm=${radius}`);
        if (res.ok) {
          const data = await res.json();
          clearAllMarkers();
          data.forEach(s => addOrUpdateMarker(s));
          renderList(data);
          return;
        }
      } catch (e) { console.error('Nearby initial load failed', e); }
      // fallback to all
      try {
        const res2 = await fetch('/api/parking/all');
        if (res2.ok) { const data2 = await res2.json(); clearAllMarkers(); data2.forEach(addOrUpdateMarker); renderList(data2); }
      } catch (ex) { console.error('Fallback load all failed', ex); }
    }, async (err) => {
      // geolocation denied or failed — load all
      try {
        const res = await fetch('/api/parking/all');
        if (res.ok) { const data = await res.json(); clearAllMarkers(); data.forEach(addOrUpdateMarker); renderList(data); }
      } catch (e) { console.error('Failed to load parkings', e); }
    });
  } else {
    // no geolocation — load all
    try {
      const res = await fetch('/api/parking/all');
      if (res.ok) { const data = await res.json(); clearAllMarkers(); data.forEach(addOrUpdateMarker); renderList(data); }
    } catch (e) { console.error('Failed to load parkings', e); }
  }

  // Subscribe to SSE for realtime updates
  if (!!window.EventSource) {
    const es = new EventSource('/api/parking/stream');
    es.addEventListener('parking-added', (ev) => {
      try { const spot = JSON.parse(ev.data); addOrUpdateMarker(spot, true); } catch (e) { console.error(e); }
    });
    es.addEventListener('parking-updated', (ev) => {
      try { const spot = JSON.parse(ev.data); addOrUpdateMarker(spot, false); } catch (e) { console.error(e); }
    });
  }

  // Setup UI controls
  const nearbyBtn = document.getElementById('nearbyBtn');
  const showAllBtn = document.getElementById('showAllBtn');
  const radiusInput = document.getElementById('radiusInput');
  const listEl = document.getElementById('list');

  // Allow clicking on the map to set a search center and show radius circle
  map.on('click', (e) => {
    selectedCenter = e.latlng;
    // add/update marker
    if (selectionMarker) map.removeLayer(selectionMarker);
    if (selectionCircle) map.removeLayer(selectionCircle);
    selectionMarker = L.marker([selectedCenter.lat, selectedCenter.lng], { title: 'Search center' }).addTo(map);
    const r = parseFloat(radiusInput?.value) || 2;
    selectionCircle = L.circle([selectedCenter.lat, selectedCenter.lng], { radius: r * 1000, color: '#007bff', fillOpacity: 0.05 }).addTo(map);
  });

  // update circle when radius changes
  if (radiusInput) radiusInput.addEventListener('change', () => {
    if (!selectedCenter) return;
    if (selectionCircle) map.removeLayer(selectionCircle);
    const r = parseFloat(radiusInput.value) || 2;
    selectionCircle = L.circle([selectedCenter.lat, selectedCenter.lng], { radius: r * 1000, color: '#007bff', fillOpacity: 0.05 }).addTo(map);
  });

  if (nearbyBtn) nearbyBtn.addEventListener('click', async () => {
    // Priority: location input text -> selected map center -> geolocation
    let lat, lng;
    const radius = parseFloat(radiusInput.value) || 2;
    const locationText = document.getElementById('locationInput')?.value?.trim();
    if (locationText) {
      // geocode the address
      const g = await geocodeAddress(locationText);
      if (!g) { alert('Address not found. Please refine the search text.'); return; }
      lat = g.lat; lng = g.lng;
      // update selection visuals
      selectedCenter = L.latLng(lat, lng);
      if (selectionMarker) map.removeLayer(selectionMarker);
      if (selectionCircle) map.removeLayer(selectionCircle);
      selectionMarker = L.marker([lat, lng], { title: 'Search center' }).addTo(map);
      selectionCircle = L.circle([lat, lng], { radius: radius * 1000, color: '#007bff', fillOpacity: 0.05 }).addTo(map);
    } else if (selectedCenter) {
      lat = selectedCenter.lat; lng = selectedCenter.lng;
    } else if (navigator.geolocation) {
      try {
        const pos = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject));
        lat = pos.coords.latitude; lng = pos.coords.longitude;
        // set selectedCenter to the user's location so distances are shown
        selectedCenter = L.latLng(lat, lng);
        if (selectionMarker) map.removeLayer(selectionMarker);
        if (selectionCircle) map.removeLayer(selectionCircle);
        selectionMarker = L.marker([lat, lng], { title: 'Search center' }).addTo(map);
        selectionCircle = L.circle([lat, lng], { radius: radius * 1000, color: '#007bff', fillOpacity: 0.05 }).addTo(map);
      } catch (err) { alert('Unable to get your location'); return; }
    } else { alert('Geolocation not available and no search center set'); return; }

    const url = `/api/parking/nearby?lat=${lat}&lng=${lng}&radiusKm=${radius}`;
    console.debug('Nearby search URL:', url);
    try {
      const res = await fetch(url);
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        console.error('Nearby search failed', res.status, body);
        alert('Nearby search failed: ' + res.status + ' ' + (body || res.statusText) + '\nURL: ' + url);
        return;
      }
      const txt = await res.text().catch(() => '');
      let data;
      try { data = txt ? JSON.parse(txt) : []; }
      catch (pe) { console.error('Nearby JSON parse failed', pe, 'raw=', txt); alert('Nearby search returned invalid data (see console)'); return; }
      // clear existing markers then add new ones
      clearAllMarkers();
      data.forEach(s => addOrUpdateMarker(s));
      renderList(data);
      // center map on search center
      map.setView([lat, lng], 15);
    } catch (e) { console.error(e); alert('Failed to search nearby'); }
  });

  if (showAllBtn) showAllBtn.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/parking/all');
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        console.error('Show all failed', res.status, body);
        alert('Failed to load parkings: ' + res.status + ' ' + (body || res.statusText));
        return;
      }
      const data = await res.json();
      // clear markers and redraw
      clearAllMarkers();
      data.forEach(s => addOrUpdateMarker(s));
      renderList(data);
    } catch (e) { console.error(e); }
  });

  // initial list
  try {
    const res = await fetch('/api/parking/all');
    if (res.ok) { const data = await res.json(); clearAllMarkers(); data.forEach(addOrUpdateMarker); renderList(data); }
    else { const body = await res.text().catch(()=>''); console.error('Initial load failed', res.status, body); }
  } catch (e) { console.error(e); }
});

function clearAllMarkers() {
  // clear cluster if used
  if (cluster && cluster.clearLayers) {
    cluster.clearLayers();
  }
  // remove any markers from map and clear registry
  Object.keys(markers).forEach(k => {
    try {
      const m = markers[k];
      if (m) {
        if (cluster && cluster.hasLayer && cluster.hasLayer(m)) {
          cluster.removeLayer(m);
        }
        if (map.hasLayer && map.hasLayer(m)) {
          map.removeLayer(m);
        }
      }
    } catch (e) { /* ignore */ }
    delete markers[k];
  });
}

function addOrUpdateMarker(spot, highlight = false) {
  if (!spot || !spot.id) return;
  const key = spot.id;
  const popupHtml = popupContent(spot);
  if (markers[key]) {
    markers[key].setLatLng([spot.latitude, spot.longitude]);
    if (markers[key].getPopup()) markers[key].getPopup().setContent(popupHtml);
  } else {
    // create marker; if highlight requested, use pulsing divIcon then revert
    let marker;
    if (highlight) {
      const icon = L.divIcon({ className: 'pulse-marker', iconSize: [18, 18] });
      marker = L.marker([spot.latitude, spot.longitude], { icon });
      // add to cluster if available
      if (cluster) cluster.addLayer(marker); else marker.addTo(map);
      markers[key] = marker;
      marker.bindPopup(popupHtml);
      // after a short delay, set back to default icon
      setTimeout(() => {
        if (!markers[key]) return;
        markers[key].setIcon(new L.Icon.Default());
      }, 3200);
    } else {
      marker = L.marker([spot.latitude, spot.longitude]);
      if (cluster) cluster.addLayer(marker); else marker.addTo(map);
      marker.bindPopup(popupHtml);
      markers[key] = marker;
    }
  }
}

function popupContent(spot) {
  const available = spot.available !== undefined ? spot.available : (spot.capacity - (spot.occupied||0));
  return `
    <div>
      <strong>${escapeHtml(spot.title)}</strong><br/>
      ${available} / ${spot.capacity} available<br/>
      ₹${spot.rate}/hr<br/>
      ${escapeHtml(spot.description || '')}<br/>
      <button onclick="startNavigation(${spot.latitude}, ${spot.longitude})">Navigate</button>
    </div>
  `;
}

function startNavigation(destLat, destLng) {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition((pos) => {
      const origin = `${pos.coords.latitude},${pos.coords.longitude}`;
      const destination = `${destLat},${destLng}`;
      const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=driving`;
      window.open(url, '_blank');
    }, () => {
      const destination = `${destLat},${destLng}`;
      const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`;
      window.open(url, '_blank');
    });
  } else {
    const destination = `${destLat},${destLng}`;
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`;
    window.open(url, '_blank');
  }
}

function renderList(items) {
  const listEl = document.getElementById('list');
  if (!listEl) return;
  listEl.innerHTML = '';
  // helper: haversine distance in km
  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const toRad = v => v * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  }

  items.forEach(spot => {
    const available = spot.available !== undefined ? spot.available : (spot.capacity - (spot.occupied||0));
    const card = document.createElement('div');
    card.className = 'card mb-2';
    const body = document.createElement('div');
    body.className = 'card-body p-2';

    // Title
    const title = document.createElement('h6');
    title.className = 'mb-1';
    title.innerText = spot.title || '';
    body.appendChild(title);

    // Line 2: availability • distance
    const line2 = document.createElement('div');
    line2.className = 'small text-muted mb-1';
    let distanceText = '';
    if (selectedCenter && selectedCenter.lat && selectedCenter.lng) {
      const dkm = haversineKm(selectedCenter.lat, selectedCenter.lng, spot.latitude, spot.longitude);
      distanceText = dkm < 1 ? `${Math.round(dkm*1000)} m` : `${dkm.toFixed(1)} km`;
    }
    line2.innerText = `${available} Slots Available` + (distanceText ? `      • ${distanceText} away` : '');
    // use middle dot with some spacing; adjust as needed
    // better format: '5 Slots Available • 1.2 km away'
    line2.innerText = `${available} Slots Available` + (distanceText ? ` • ${distanceText} away` : '');
    body.appendChild(line2);

    // Line 3: types/description | rate
    const line3 = document.createElement('div');
    line3.className = 'small text-muted';
    const types = spot.description || ''; // reuse description field for types if provided
    line3.innerText = `${types}${types ? ' | ' : ''}₹${spot.rate}/hour`;
    body.appendChild(line3);

    // Navigate button row
    const footer = document.createElement('div');
    footer.className = 'mt-2 text-end';
    const navBtn = document.createElement('button');
    navBtn.className = 'btn btn-sm btn-primary';
    navBtn.textContent = 'Navigate';
    navBtn.addEventListener('click', (evt) => { evt.stopPropagation(); startNavigation(spot.latitude, spot.longitude); });
    footer.appendChild(navBtn);
    body.appendChild(footer);

    card.appendChild(body);
    card.addEventListener('click', () => {
      if (markers[spot.id]) {
        map.setView([spot.latitude, spot.longitude], 17);
        markers[spot.id].openPopup();
      } else {
        addOrUpdateMarker(spot);
        setTimeout(() => { if (markers[spot.id]) { map.setView([spot.latitude, spot.longitude], 17); markers[spot.id].openPopup(); } }, 200);
      }
    });
    listEl.appendChild(card);
  });
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"'`]/g, (c) => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;','`':'&#96;'}[c]));
}
