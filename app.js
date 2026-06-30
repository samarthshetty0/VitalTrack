// VitalTrack — Health Management System

const STORAGE_KEYS = {
  profile: 'vitaltrack_profile',
  bmiHistory: 'vitaltrack_bmi_history',
  waterLogs: 'vitaltrack_water_logs',
  smartwatch: 'vitaltrack_smartwatch',
  bloodPressure: 'vitaltrack_blood_pressure',
  medications: 'vitaltrack_medications',
  medTaken: 'vitaltrack_med_taken',
  journal: 'vitaltrack_journal',
};

const DEFAULT_WATER_GOAL = 2000;
const STEPS_GOAL = 8000;

let watchInterval = null;
let bmiUnit = 'metric';

// ---------- Storage helpers ----------

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function formatDateTime(iso) {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function formatShortDate(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function getWaterGoal() {
  const profile = loadJSON(STORAGE_KEYS.profile, {});
  return profile.waterGoal || DEFAULT_WATER_GOAL;
}

function randomInRange(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// ---------- Navigation ----------

function initNavigation() {
  const navItems = document.querySelectorAll('.nav-item[data-page]');
  const panels = document.querySelectorAll('.page-panel');
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const toggle = document.getElementById('sidebar-toggle');

  function showPage(pageId) {
    panels.forEach((p) => p.classList.toggle('active', p.dataset.page === pageId));
    navItems.forEach((n) => n.classList.toggle('active', n.dataset.page === pageId));
    sidebar?.classList.remove('open');
    backdrop?.classList.remove('show');
  }

  navItems.forEach((item) => {
    item.addEventListener('click', () => showPage(item.dataset.page));
  });

  toggle?.addEventListener('click', () => {
    sidebar?.classList.toggle('open');
    backdrop?.classList.toggle('show');
  });

  backdrop?.addEventListener('click', () => {
    sidebar?.classList.remove('open');
    backdrop.classList.remove('show');
  });
}

// ---------- Dashboard header ----------

function initDashboard() {
  const updateClock = () => {
    const now = new Date();
    const dateEl = document.getElementById('today-date');
    const timeEl = document.getElementById('today-time');
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString(undefined, {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      });
    }
    if (timeEl) {
      timeEl.textContent = now.toLocaleTimeString(undefined, {
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
    }
  };

  updateClock();
  setInterval(updateClock, 1000);
  refreshWelcome();
}

function refreshWelcome() {
  const profile = loadJSON(STORAGE_KEYS.profile, {});
  const title = document.getElementById('welcome-title');
  if (title) {
    title.textContent = profile.name ? `Welcome, ${profile.name}` : 'Welcome';
  }
}

// ---------- Profile & settings ----------

function initProfile() {
  const profile = loadJSON(STORAGE_KEYS.profile, {});
  const nameEl = document.getElementById('profile-name');
  const ageEl = document.getElementById('profile-age');
  const goalEl = document.getElementById('profile-water-goal');

  if (nameEl) nameEl.value = profile.name || '';
  if (ageEl) ageEl.value = profile.age || '';
  if (goalEl) goalEl.value = profile.waterGoal || DEFAULT_WATER_GOAL;

  document.getElementById('profile-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      name: nameEl.value.trim(),
      age: ageEl.value ? Number(ageEl.value) : null,
      waterGoal: Number(goalEl.value) || DEFAULT_WATER_GOAL,
    };
    saveJSON(STORAGE_KEYS.profile, data);
    refreshWelcome();
    renderWaterTracker();
    renderWeekChart();
    renderDashboard();
    showToast('Profile saved.');
  });

  document.getElementById('export-data')?.addEventListener('click', exportAllData);
  document.getElementById('import-data')?.addEventListener('change', importAllData);
  document.getElementById('reset-all-data')?.addEventListener('click', resetAllData);
}

function exportAllData() {
  const data = {};
  Object.entries(STORAGE_KEYS).forEach(([, key]) => {
    data[key] = loadJSON(key, null);
  });
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vitaltrack-backup-${todayKey()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Data exported.');
}

function importAllData(e) {
  const file = e.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const data = JSON.parse(ev.target.result);
      Object.values(STORAGE_KEYS).forEach((key) => {
        if (data[key] != null) saveJSON(key, data[key]);
      });
      location.reload();
    } catch {
      showToast('Invalid file format.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

function resetAllData() {
  if (!confirm('Delete all stored health data? This cannot be undone.')) return;
  Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
  location.reload();
}

// ---------- BMI ----------

function getBMICategory(bmi) {
  if (bmi < 18.5) return { label: 'Underweight', status: 'status-info' };
  if (bmi < 25) return { label: 'Normal', status: 'status-normal' };
  if (bmi < 30) return { label: 'Overweight', status: 'status-warning' };
  return { label: 'Obese', status: 'status-danger' };
}

function bmiToMarkerPercent(bmi) {
  return Math.min(100, Math.max(0, ((bmi - 15) / 25) * 100));
}

function initBMI() {
  const metricRadio = document.getElementById('bmi-metric');
  const imperialRadio = document.getElementById('bmi-imperial');

  function updateLabels() {
    const isMetric = bmiUnit === 'metric';
    document.getElementById('bmi-height-label').textContent = isMetric ? 'Height (cm)' : 'Height (in)';
    document.getElementById('bmi-weight-label').textContent = isMetric ? 'Weight (kg)' : 'Weight (lbs)';
    document.getElementById('bmi-height').placeholder = isMetric ? '170' : '67';
    document.getElementById('bmi-weight').placeholder = isMetric ? '70' : '154';
  }

  metricRadio?.addEventListener('change', () => { bmiUnit = 'metric'; updateLabels(); });
  imperialRadio?.addEventListener('change', () => { bmiUnit = 'imperial'; updateLabels(); });

  document.getElementById('bmi-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    let height = parseFloat(document.getElementById('bmi-height').value);
    let weight = parseFloat(document.getElementById('bmi-weight').value);
    if (!height || !weight) return;

    if (bmiUnit === 'imperial') {
      height = height * 2.54;
      weight = weight * 0.453592;
    }

    const bmi = weight / ((height / 100) ** 2);
    const entry = { bmi, height, weight, unit: bmiUnit, timestamp: new Date().toISOString() };
    const history = loadJSON(STORAGE_KEYS.bmiHistory, []);
    history.unshift(entry);
    saveJSON(STORAGE_KEYS.bmiHistory, history.slice(0, 50));

    showBMIResult(bmi);
    renderBMIHistory();
    renderDashboard();
    showToast('BMI recorded.');
  });

  document.getElementById('bmi-clear-history')?.addEventListener('click', () => {
    if (!confirm('Clear all BMI records?')) return;
    saveJSON(STORAGE_KEYS.bmiHistory, []);
    document.getElementById('bmi-result')?.classList.add('d-none');
    renderBMIHistory();
    renderDashboard();
  });

  renderBMIHistory();
}

function showBMIResult(bmi) {
  const box = document.getElementById('bmi-result');
  const cat = getBMICategory(bmi);
  document.getElementById('bmi-value').textContent = bmi.toFixed(1);
  const badge = document.getElementById('bmi-category');
  badge.textContent = cat.label;
  badge.className = `status-badge ${cat.status}`;
  document.getElementById('bmi-marker').style.left = `${bmiToMarkerPercent(bmi)}%`;
  box?.classList.remove('d-none');
}

function renderBMIHistory() {
  const tbody = document.getElementById('bmi-history');
  if (!tbody) return;
  const history = loadJSON(STORAGE_KEYS.bmiHistory, []);

  if (!history.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-secondary">No entries yet.</td></tr>';
    return;
  }

  tbody.innerHTML = history.slice(0, 15).map((e) => {
    const cat = getBMICategory(e.bmi);
    const h = e.unit === 'imperial' ? `${(e.height / 2.54).toFixed(1)} in` : `${e.height.toFixed(1)} cm`;
    const w = e.unit === 'imperial' ? `${(e.weight / 0.453592).toFixed(1)} lbs` : `${e.weight.toFixed(1)} kg`;
    return `<tr>
      <td class="fw-semibold">${e.bmi.toFixed(1)}</td>
      <td>${h} · ${w}</td>
      <td><span class="status-badge ${cat.status}">${cat.label}</span></td>
      <td class="text-secondary">${formatDateTime(e.timestamp)}</td>
    </tr>`;
  }).join('');
}

// ---------- Blood pressure ----------

function classifyBP(sys, dia) {
  if (sys < 120 && dia < 80) return { label: 'Normal', status: 'status-normal' };
  if (sys < 130 && dia < 80) return { label: 'Elevated', status: 'status-warning' };
  if (sys < 140 || dia < 90) return { label: 'High (Stage 1)', status: 'status-warning' };
  return { label: 'High (Stage 2)', status: 'status-danger' };
}

function initBloodPressure() {
  document.getElementById('bp-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const systolic = Number(document.getElementById('bp-systolic').value);
    const diastolic = Number(document.getElementById('bp-diastolic').value);
    const pulse = document.getElementById('bp-pulse').value;
    if (!systolic || !diastolic) return;

    const entry = {
      systolic, diastolic,
      pulse: pulse ? Number(pulse) : null,
      timestamp: new Date().toISOString(),
    };
    const history = loadJSON(STORAGE_KEYS.bloodPressure, []);
    history.unshift(entry);
    saveJSON(STORAGE_KEYS.bloodPressure, history.slice(0, 50));

    const cls = classifyBP(systolic, diastolic);
    const result = document.getElementById('bp-result');
    document.getElementById('bp-classification').textContent = cls.label;
    result?.classList.remove('d-none');
    e.target.reset();
    renderBPHistory();
    renderDashboard();
    showToast('Blood pressure saved.');
  });

  document.getElementById('bp-clear')?.addEventListener('click', () => {
    if (!confirm('Clear all blood pressure records?')) return;
    saveJSON(STORAGE_KEYS.bloodPressure, []);
    document.getElementById('bp-result')?.classList.add('d-none');
    renderBPHistory();
    renderDashboard();
  });

  renderBPHistory();
}

function renderBPHistory() {
  const tbody = document.getElementById('bp-history');
  if (!tbody) return;
  const history = loadJSON(STORAGE_KEYS.bloodPressure, []);

  if (!history.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-secondary">No readings logged.</td></tr>';
    return;
  }

  tbody.innerHTML = history.slice(0, 15).map((e) => {
    const cls = classifyBP(e.systolic, e.diastolic);
    return `<tr>
      <td class="fw-semibold">${e.systolic}/${e.diastolic} mmHg</td>
      <td>${e.pulse ?? '—'}</td>
      <td><span class="status-badge ${cls.status}">${cls.label}</span></td>
      <td class="text-secondary">${formatDateTime(e.timestamp)}</td>
    </tr>`;
  }).join('');
}

// ---------- Water ----------

function getAllWaterLogs() {
  return loadJSON(STORAGE_KEYS.waterLogs, {});
}

function getTodayWaterLogs() {
  return getAllWaterLogs()[todayKey()] || [];
}

function saveTodayWaterLogs(logs) {
  const all = getAllWaterLogs();
  all[todayKey()] = logs;
  saveJSON(STORAGE_KEYS.waterLogs, all);
}

function getDayWaterTotal(dateKey) {
  const logs = getAllWaterLogs()[dateKey] || [];
  return logs.reduce((s, l) => s + l.ml, 0);
}

function getWaterStreak() {
  const all = getAllWaterLogs();
  const goal = getWaterGoal();
  let streak = 0;
  const d = new Date();

  for (let i = 0; i < 365; i++) {
    const key = d.toISOString().slice(0, 10);
    const total = (all[key] || []).reduce((s, l) => s + l.ml, 0);
    if (total >= goal) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else if (i === 0 && total < goal) {
      d.setDate(d.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function initWaterTracker() {
  document.querySelectorAll('.water-add-btn').forEach((btn) => {
    btn.addEventListener('click', () => addWater(Number(btn.dataset.ml)));
  });

  document.getElementById('water-custom-add')?.addEventListener('click', () => {
    const val = Number(document.getElementById('water-custom').value);
    if (val > 0) {
      addWater(val);
      document.getElementById('water-custom').value = '';
    }
  });

  document.getElementById('water-reset-day')?.addEventListener('click', () => {
    if (!confirm("Reset today's water log?")) return;
    saveTodayWaterLogs([]);
    renderWaterTracker();
    renderWeekChart();
    renderDashboard();
  });

  renderWaterTracker();
}

function addWater(ml) {
  const logs = getTodayWaterLogs();
  logs.push({ ml, timestamp: new Date().toISOString() });
  saveTodayWaterLogs(logs);
  renderWaterTracker();
  renderWeekChart();
  renderDashboard();
}

function renderWaterTracker() {
  const goal = getWaterGoal();
  const logs = getTodayWaterLogs();
  const total = logs.reduce((s, l) => s + l.ml, 0);
  const pct = Math.min(100, Math.round((total / goal) * 100));

  document.getElementById('water-goal').textContent = goal;
  document.getElementById('water-total').textContent = total;
  document.getElementById('water-streak').textContent = getWaterStreak();

  const pctEl = document.getElementById('water-percent');
  if (pctEl) {
    pctEl.textContent = `${pct}%`;
    pctEl.className = `status-badge ${pct >= 100 ? 'status-normal' : 'status-neutral'}`;
  }

  const bar = document.getElementById('water-progress-bar');
  if (bar) {
    bar.style.width = `${pct}%`;
    bar.classList.toggle('complete', pct >= 100);
  }

  const tbody = document.getElementById('water-log');
  if (!tbody) return;

  if (!logs.length) {
    tbody.innerHTML = '<tr><td colspan="3" class="text-secondary">No water logged yet.</td></tr>';
    return;
  }

  let running = 0;
  tbody.innerHTML = logs.map((log) => {
    running += log.ml;
    return `<tr>
      <td>+${log.ml} ml</td>
      <td class="text-secondary">${formatTime(log.timestamp)}</td>
      <td>${running} ml</td>
    </tr>`;
  }).reverse().join('');
}

function renderWeekChart() {
  const container = document.getElementById('week-chart');
  if (!container) return;

  const goal = getWaterGoal();
  const days = [];

  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push({ key, label: d.toLocaleDateString(undefined, { weekday: 'short' }), total: getDayWaterTotal(key) });
  }

  container.innerHTML = days.map((day) => {
    const pct = Math.min(100, Math.round((day.total / goal) * 100));
    const complete = day.total >= goal;
    return `<div class="week-bar-group">
      <span class="week-bar-value">${day.total > 0 ? day.total : ''}</span>
      <div class="week-bar-track">
        <div class="week-bar-fill ${complete ? 'complete' : ''}" style="height: ${Math.max(4, pct)}%;"></div>
      </div>
      <span class="week-bar-label">${day.label}</span>
    </div>`;
  }).join('');
}

// ---------- Medications ----------

function getMedications() {
  return loadJSON(STORAGE_KEYS.medications, []);
}

function getMedTakenToday() {
  return loadJSON(STORAGE_KEYS.medTaken, {})[todayKey()] || [];
}

function saveMedTakenToday(ids) {
  const all = loadJSON(STORAGE_KEYS.medTaken, {});
  all[todayKey()] = ids;
  saveJSON(STORAGE_KEYS.medTaken, all);
}

function initMedications() {
  document.getElementById('med-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const med = {
      id: Date.now().toString(),
      name: document.getElementById('med-name').value.trim(),
      dose: document.getElementById('med-dose').value.trim(),
      time: document.getElementById('med-time').value,
    };
    const list = getMedications();
    list.push(med);
    saveJSON(STORAGE_KEYS.medications, list);
    e.target.reset();
    renderMedications();
    renderDashboard();
    showToast('Medication added.');
  });

  document.getElementById('med-clear')?.addEventListener('click', () => {
    if (!confirm('Remove all medications?')) return;
    saveJSON(STORAGE_KEYS.medications, []);
    saveJSON(STORAGE_KEYS.medTaken, {});
    renderMedications();
    renderDashboard();
  });

  renderMedications();
}

function renderMedications() {
  const container = document.getElementById('med-list');
  if (!container) return;

  const meds = getMedications();
  const taken = getMedTakenToday();

  if (!meds.length) {
    container.innerHTML = '<p class="text-secondary mb-0">No medications scheduled.</p>';
    return;
  }

  container.innerHTML = meds.map((med) => {
    const isTaken = taken.includes(med.id);
    return `<div class="med-item ${isTaken ? 'taken' : ''}">
      <div>
        <p class="fw-semibold mb-0 med-name">${med.name}</p>
        <p class="text-secondary small mb-0">${med.dose} · ${med.time}</p>
      </div>
      <div class="d-flex gap-2">
        <button type="button" class="btn btn-sm ${isTaken ? 'btn-outline-secondary' : 'btn-accent'} med-toggle" data-id="${med.id}">
          ${isTaken ? 'Taken' : 'Mark taken'}
        </button>
        <button type="button" class="btn btn-sm btn-outline-danger med-delete" data-id="${med.id}"><i class="bi bi-trash"></i></button>
      </div>
    </div>`;
  }).join('');

  container.querySelectorAll('.med-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      let takenIds = getMedTakenToday();
      const id = btn.dataset.id;
      if (takenIds.includes(id)) {
        takenIds = takenIds.filter((x) => x !== id);
      } else {
        takenIds.push(id);
      }
      saveMedTakenToday(takenIds);
      renderMedications();
      renderDashboard();
    });
  });

  container.querySelectorAll('.med-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      saveJSON(STORAGE_KEYS.medications, getMedications().filter((m) => m.id !== id));
      renderMedications();
      renderDashboard();
    });
  });
}

// ---------- Journal ----------

function initJournal() {
  document.getElementById('journal-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const entry = {
      mood: document.getElementById('journal-mood').value,
      note: document.getElementById('journal-note').value.trim(),
      timestamp: new Date().toISOString(),
    };
    const list = loadJSON(STORAGE_KEYS.journal, []);
    list.unshift(entry);
    saveJSON(STORAGE_KEYS.journal, list.slice(0, 100));
    e.target.reset();
    renderJournal();
    renderDashboard();
    showToast('Journal entry saved.');
  });

  document.getElementById('journal-clear')?.addEventListener('click', () => {
    if (!confirm('Clear all journal entries?')) return;
    saveJSON(STORAGE_KEYS.journal, []);
    renderJournal();
    renderDashboard();
  });

  renderJournal();
}

function renderJournal() {
  const container = document.getElementById('journal-list');
  if (!container) return;
  const entries = loadJSON(STORAGE_KEYS.journal, []);

  if (!entries.length) {
    container.innerHTML = '<p class="text-secondary mb-0">No journal entries yet.</p>';
    return;
  }

  container.innerHTML = entries.slice(0, 20).map((e) => {
    const moodClass = { Excellent: 'status-normal', Good: 'status-info', Fair: 'status-warning', Poor: 'status-danger' }[e.mood] || 'status-neutral';
    return `<div class="journal-entry">
      <div class="journal-entry-header">
        <span class="status-badge ${moodClass}">${e.mood}</span>
        <span class="text-secondary small">${formatDateTime(e.timestamp)}</span>
      </div>
      <p class="mb-0">${escapeHtml(e.note)}</p>
    </div>`;
  }).join('');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ---------- Smartwatch ----------

function getWatchData() {
  return loadJSON(STORAGE_KEYS.smartwatch, {
    connected: false, heartRate: null, steps: null, sleep: null, lastSync: null,
  });
}

function saveWatchData(data) {
  saveJSON(STORAGE_KEYS.smartwatch, data);
}

function updateDashboardStats(data) {
  const heartEl = document.getElementById('stat-heart-rate');
  const stepsEl = document.getElementById('stat-steps');
  const sleepEl = document.getElementById('stat-sleep');

  if (heartEl) heartEl.textContent = data.connected && data.heartRate != null ? data.heartRate : '—';
  if (stepsEl) stepsEl.textContent = data.connected && data.steps != null ? data.steps.toLocaleString() : '—';
  if (sleepEl) sleepEl.textContent = data.connected && data.sleep != null ? data.sleep.toFixed(1) : '—';
}

function renderWatchUI(data) {
  const connected = data.connected;

  document.getElementById('watch-status-dot')?.classList.toggle('connected', connected);
  document.getElementById('watch-status-dot')?.classList.toggle('disconnected', !connected);

  const statusText = document.getElementById('watch-status-text');
  if (statusText) statusText.textContent = connected ? 'Connected' : 'Not connected';

  const lastSync = document.getElementById('watch-last-sync');
  if (lastSync) {
    lastSync.textContent = connected && data.lastSync
      ? `Last sync: ${formatDateTime(data.lastSync)}`
      : 'No sync recorded';
  }

  document.getElementById('watch-connect-btn')?.classList.toggle('d-none', connected);
  document.getElementById('watch-disconnect-btn')?.classList.toggle('d-none', !connected);

  document.getElementById('watch-heart-rate').textContent = connected && data.heartRate != null ? data.heartRate : '—';
  document.getElementById('watch-steps').textContent = connected && data.steps != null ? data.steps.toLocaleString() : '—';
  document.getElementById('watch-sleep').textContent = connected && data.sleep != null ? data.sleep.toFixed(1) : '—';

  updateDashboardStats(data);
}

function generateMockReading(current) {
  return {
    heartRate: Math.max(58, Math.min(110, (current.heartRate ?? randomInRange(62, 78)) + randomInRange(-2, 2))),
    steps: (current.steps ?? randomInRange(1200, 3500)) + randomInRange(10, 60),
    sleep: current.sleep ?? randomInRange(55, 85) / 10,
    lastSync: new Date().toISOString(),
  };
}

function startWatchUpdates() {
  stopWatchUpdates();
  watchInterval = setInterval(() => {
    const data = getWatchData();
    if (!data.connected) return;
    const updated = { ...data, ...generateMockReading(data), connected: true };
    saveWatchData(updated);
    renderWatchUI(updated);
  }, 4000);
}

function stopWatchUpdates() {
  if (watchInterval) { clearInterval(watchInterval); watchInterval = null; }
}

function initSmartwatch() {
  const data = getWatchData();
  renderWatchUI(data);
  if (data.connected) startWatchUpdates();

  document.getElementById('watch-connect-btn')?.addEventListener('click', () => {
    const btn = document.getElementById('watch-connect-btn');
    btn.disabled = true;
    btn.textContent = 'Connecting…';

    setTimeout(() => {
      const reading = generateMockReading({});
      const newData = {
        connected: true,
        heartRate: reading.heartRate,
        steps: randomInRange(1500, 4000),
        sleep: randomInRange(55, 85) / 10,
        lastSync: new Date().toISOString(),
      };
      saveWatchData(newData);
      renderWatchUI(newData);
      startWatchUpdates();
      btn.disabled = false;
      btn.textContent = 'Connect device';
      btn.classList.add('d-none');
      showToast('Device connected.');
    }, 1200);
  });

  document.getElementById('watch-disconnect-btn')?.addEventListener('click', () => {
    stopWatchUpdates();
    saveWatchData({ connected: false, heartRate: null, steps: null, sleep: null, lastSync: null });
    renderWatchUI(getWatchData());
    showToast('Device disconnected.');
  });
}

// ---------- Dashboard summary ----------

function renderDashboard() {
  renderWeekChart();

  const goal = getWaterGoal();
  const waterTotal = getDayWaterTotal(todayKey());
  const waterPct = Math.min(100, Math.round((waterTotal / goal) * 100));

  document.getElementById('stat-water').textContent = `${waterPct}%`;
  document.getElementById('stat-water-detail').textContent = `${waterTotal} ml logged`;

  const watch = getWatchData();
  updateDashboardStats(watch);

  renderChecklist();
  renderRecentRecords();
}

function renderChecklist() {
  const list = document.getElementById('dashboard-checklist');
  if (!list) return;

  const meds = getMedications();
  const taken = getMedTakenToday();

  if (!meds.length) {
    list.innerHTML = '<li class="text-secondary small">Add medications to see your checklist.</li>';
    return;
  }

  list.innerHTML = meds.map((med) => {
    const checked = taken.includes(med.id);
    return `<li>
      <input type="checkbox" ${checked ? 'checked' : ''} disabled>
      <span class="${checked ? 'text-secondary' : ''}">${med.name} · ${med.time}</span>
    </li>`;
  }).join('');
}

function renderRecentRecords() {
  const tbody = document.getElementById('recent-records');
  if (!tbody) return;

  const records = [];

  loadJSON(STORAGE_KEYS.bmiHistory, []).slice(0, 5).forEach((e) => {
    records.push({ type: 'BMI', reading: e.bmi.toFixed(1), status: getBMICategory(e.bmi).label, time: e.timestamp });
  });

  loadJSON(STORAGE_KEYS.bloodPressure, []).slice(0, 5).forEach((e) => {
    records.push({ type: 'Blood Pressure', reading: `${e.systolic}/${e.diastolic}`, status: classifyBP(e.systolic, e.diastolic).label, time: e.timestamp });
  });

  loadJSON(STORAGE_KEYS.journal, []).slice(0, 3).forEach((e) => {
    records.push({ type: 'Journal', reading: e.mood, status: 'Logged', time: e.timestamp });
  });

  records.sort((a, b) => new Date(b.time) - new Date(a.time));

  if (!records.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-secondary">No records yet.</td></tr>';
    return;
  }

  tbody.innerHTML = records.slice(0, 8).map((r) => `
    <tr>
      <td>${r.type}</td>
      <td class="fw-semibold">${r.reading}</td>
      <td>${r.status}</td>
      <td class="text-secondary">${formatDateTime(r.time)}</td>
    </tr>
  `).join('');
}

// ---------- Toast ----------

function showToast(message) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'toast show align-items-center border-0';
  toast.innerHTML = `<div class="d-flex"><div class="toast-body">${message}</div></div>`;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

// ---------- Boot ----------

document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  initDashboard();
  initProfile();
  initBMI();
  initBloodPressure();
  initWaterTracker();
  initMedications();
  initJournal();
  initSmartwatch();
  renderDashboard();
});
