/* ============================================================
   步律 BULÜ — 丹尼尔斯跑步训练计划
   Vanilla JS. All calculations happen locally in the browser.
   ============================================================ */
(function () {
  'use strict';

  var V = window.VDOT;
  var P = window.PLAN;
  var T = window.TRACK;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var RACE_LABEL = {
    '100': '100 米', '200': '200 米', '400': '400 米', '800': '800 米',
    '1500': '1500 米', '3K': '3000 米',
    '5K': '5 公里', '10K': '10 公里', 'HM': '半程马拉松', 'M': '马拉松'
  };
  var RACE_SHORT = {
    '100': '100m', '200': '200m', '400': '400m', '800': '800m',
    '1500': '1500', '3K': '3K', '5K': '5K', '10K': '10K', 'HM': '半马', 'M': '全马'
  };
  var RACE_FAMILY = {
    '100': 'sprint', '200': 'sprint', '400': 'sprint', '800': 'middle'
  };
  var DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  var ZONE = {
    E: '#6C8CFF', M: '#2F9E7F', T: '#E7A33E', I: '#E2603F', R: '#A77BEA',
    A: '#E7A33E', V: '#E2603F', SE: '#A77BEA', SP: '#C04E8A',
    ST: '#2F9E7F', VO2: '#E2603F', TT: '#6C8CFF', MOB: '#B9B4A5',
    RACE: '#171914', REST: '#B9B4A5'
  };

  var state = {
    mode: 'race',
    vdot: 49.8,
    activeStep: 1,
    plan: null,
    toastTimer: null
  };

  /* ---------- small utilities ---------- */
  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function round1(n) { return Math.round(n * 10) / 10; }
  function isNum(n) { return typeof n === 'number' && isFinite(n); }

  function isoDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function parseISO(iso) {
    var p = String(iso).split('-');
    return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  }
  function addDays(iso, n) {
    var d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return isoDate(d);
  }
  function nextMondayISO() {
    var d = new Date();
    var day = d.getDay();
    var add = (8 - day) % 7;
    if (add === 0) add = 7;
    d.setDate(d.getDate() + add);
    return isoDate(d);
  }
  function formatDateCN(iso) {
    var d = parseISO(iso);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + DAY_NAMES[(d.getDay() + 6) % 7];
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function formatPace(sec) { return V.formatPace(sec); }
  function formatTime(sec) { return V.formatTime(sec); }
  function formatDuration(sec) { return V.formatDuration(sec); }

  function parseTime(raw) {
    var s = String(raw == null ? '' : raw).trim().replace(/：/g, ':').replace(/\s+/g, '');
    if (!s) return null;
    if (!/^\d{1,2}(:\d{1,2}){1,2}$/.test(s)) return null;
    var parts = s.split(':').map(function (v) { return parseInt(v, 10); });
    var total;
    if (parts.length === 3) {
      if (parts[1] >= 60 || parts[2] >= 60) return null;
      total = parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else {
      if (parts[1] >= 100) return null;
      total = parts[0] * 60 + parts[1];
    }
    if (total < 180 || total > 36000) return null;
    return total;
  }

  function raceFamily(race) {
    return RACE_FAMILY[race] || 'distance';
  }

  function parseTrackTime(raw) {
    var s = String(raw == null ? '' : raw).trim().replace(/：/g, ':').replace(/,/g, '.').replace(/\s+/g, '');
    if (!s) return null;
    var sec;
    if (/^\d{1,3}(\.\d+)?$/.test(s)) {
      sec = parseFloat(s);
    } else if (/^\d{1,2}:\d{1,2}(\.\d+)?$/.test(s)) {
      var parts = s.split(':');
      sec = parseInt(parts[0], 10) * 60 + parseFloat(parts[1]);
    } else {
      return null;
    }
    if (!isFinite(sec) || sec < 8 || sec > 3600) return null;
    return Math.round(sec * 100) / 100;
  }

  function formatTrackTime(sec) {
    if (!isNum(sec)) return '—';
    if (T && T.formatLap) return T.formatLap(sec, 2).replace(/\.00$/, '');
    return String(sec);
  }

  function levelFor(vdot) {
    if (vdot < 30) return '入门跑者';
    if (vdot < 40) return '初级跑者';
    if (vdot < 50) return '进阶跑者';
    if (vdot < 60) return '高级跑者';
    return '精英跑者';
  }

  /* ---------- local persistence (this browser only) ---------- */
  var STORAGE_KEY = 'bulu:plan:v1';
  var saveTimer = null;

  function readStorage() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var saved = JSON.parse(raw);
      return (saved && saved.v === 1) ? saved : null;
    } catch (err) {
      return null;
    }
  }

  function writeStorage(data) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (err) {
      return false;
    }
  }

  function formSnapshot() {
    var raceEl = document.querySelector('input[name="race"]:checked');
    var hr = {
      enabled: !!($('#hr-enable') && $('#hr-enable').checked),
      age: $('#hr-age') ? $('#hr-age').value : '',
      resting: $('#hr-rest') ? $('#hr-rest').value : '',
      max: $('#hr-max') ? $('#hr-max').value : '',
      runHr: $('#hr-run-hr') ? $('#hr-run-hr').value : '',
      runPace: $('#hr-run-pace') ? $('#hr-run-pace').value : ''
    };
    return {
      v: 1,
      race: raceEl ? raceEl.value : '5K',
      mode: state.mode,
      vdot: state.vdot,
      weeks: $('#weeks').value,
      days: $('#days').value,
      currentKm: $('#current-km').value,
      startDate: $('#start-date').value,
      goalTime: $('#goal-time').value,
      sprintTime: $('#sprint-time').value,
      raceDistance: $('#race-distance').value,
      raceTime: $('#race-time').value,
      hr: hr,
      generated: false
    };
  }

  function updateSaveNote() {
    var note = $('#save-note');
    if (!note) return;
    note.hidden = !readStorage();
  }

  function saveState(generated) {
    if (saveTimer) { window.clearTimeout(saveTimer); saveTimer = null; }
    var data = formSnapshot();
    data.generated = !!generated;
    data.savedAt = new Date().toISOString();
    if (writeStorage(data)) updateSaveNote();
  }

  function scheduleSave() {
    if (saveTimer) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(function () { saveState(false); }, 280);
  }

  function clearSaved() {
    if (saveTimer) { window.clearTimeout(saveTimer); saveTimer = null; }
    try { window.localStorage.removeItem(STORAGE_KEY); } catch (err) {}
    updateSaveNote();
    showToast('本地记录已清除');
  }

  function setInputValue(sel, value) {
    var el = $(sel);
    if (el && value != null) el.value = value;
  }

  function restoreState() {
    var saved = readStorage();
    if (!saved) return false;
    var raceEl = $$('input[name="race"]').filter(function (el) { return el.value === saved.race; })[0];
    if (!raceEl) return false;

    raceEl.checked = true;
    state.lastRace = saved.race;
    setInputValue('#weeks', saved.weeks);
    setInputValue('#days', saved.days);
    setInputValue('#current-km', saved.currentKm);
    setInputValue('#start-date', saved.startDate);
    setInputValue('#goal-time', saved.goalTime);
    setInputValue('#sprint-time', saved.sprintTime);
    setInputValue('#race-distance', saved.raceDistance);
    setInputValue('#race-time', saved.raceTime);
    var weeksOut = $('#weeks-out');
    if (weeksOut) weeksOut.textContent = $('#weeks').value + ' 周';

    if (isNum(saved.vdot)) state.vdot = clamp(saved.vdot, 20, 85);
    setMode(saved.mode === 'vdot' ? 'vdot' : 'race');
    syncFamilyUI();

    if (saved.hr) {
      var enable = $('#hr-enable');
      if (enable) {
        enable.checked = !!saved.hr.enabled;
        var fields = $('#hr-fields');
        if (fields) fields.classList.toggle('is-hidden', !enable.checked);
      }
      setInputValue('#hr-age', saved.hr.age);
      setInputValue('#hr-rest', saved.hr.resting);
      setInputValue('#hr-max', saved.hr.max);
      setInputValue('#hr-run-hr', saved.hr.runHr);
      setInputValue('#hr-run-pace', saved.hr.runPace);
    }

    updatePreview();
    updateSaveNote();

    if (saved.generated) {
      var ok = generatePlan({ silent: true, restored: true });
      showToast(ok ? '已恢复上次的训练计划' : '上次计划无法恢复，已保留输入，请确认后重新生成');
    } else {
      showToast('已恢复上次填写的内容');
    }
    return true;
  }

  /* ---------- form reading ---------- */
  function readRace() {
    var el = document.querySelector('input[name="race"]:checked');
    return el ? el.value : '5K';
  }
  function readInt(sel, fallback) {
    var n = parseInt($(sel).value, 10);
    return isFinite(n) ? n : fallback;
  }
  function readNum(sel, fallback) {
    var n = parseFloat($(sel).value);
    return isFinite(n) ? n : fallback;
  }

  function readHr() {
    var runHrRaw = $('#hr-run-hr') ? $('#hr-run-hr').value.trim() : '';
    var runPaceRaw = $('#hr-run-pace') ? $('#hr-run-pace').value.trim() : '';
    return {
      enabled: !!( $('#hr-enable') && $('#hr-enable').checked ),
      age: readNum('#hr-age', NaN),
      resting: readNum('#hr-rest', NaN),
      max: readNum('#hr-max', NaN),
      runHr: readNum('#hr-run-hr', NaN),
      runHrRaw: runHrRaw,
      runPaceRaw: runPaceRaw,
      runPaceSec: parseTime(runPaceRaw)
    };
  }

  function collect() {
    var race = readRace();
    var family = raceFamily(race);
    var weeks = readInt('#weeks', 12);
    var days = readInt('#days', 4);
    var currentKm = readNum('#current-km', NaN);
    var goalRaw = $('#goal-time').value.trim();
    var track = family !== 'distance';
    var goal = goalRaw ? (track ? parseTrackTime(goalRaw) : parseTime(goalRaw)) : null;
    var startRaw = $('#start-date').value;
    var startDate = startRaw || nextMondayISO();
    var vdot = state.vdot;
    var sprintRaw = $('#sprint-time') ? $('#sprint-time').value.trim() : '';
    var currentTimeSec = track && sprintRaw ? parseTrackTime(sprintRaw) : null;
    var hr = readHr();
    if (track) hr.enabled = false;
    var opts;

    if (track) {
      opts = {
        race: race,
        weeks: weeks,
        days: days,
        currentKm: 0,
        currentTimeSec: currentTimeSec,
        goalTimeSec: goal,
        startDate: startDate
      };
    } else {
      opts = {
        race: race,
        weeks: weeks,
        days: days,
        currentKm: currentKm,
        vdot: vdot,
        goalTimeSec: goal,
        startDate: startDate,
        hr: hr.enabled ? hr : null
      };
    }

    return {
      race: race,
      family: family,
      track: track,
      weeks: weeks,
      days: days,
      currentKm: currentKm,
      currentTimeSec: currentTimeSec,
      sprintRaw: sprintRaw,
      goalRaw: goalRaw,
      goal: goal,
      startRaw: startRaw,
      startDate: startDate,
      vdot: vdot,
      hr: hr,
      opts: opts
    };
  }

  function updateVdotUI() {
    var v = state.vdot;
    $('#vdot-value').textContent = v.toFixed(1);
    $('#vdot-slider-value').textContent = v.toFixed(1);
    var slider = $('#vdot-slider');
    if (slider) slider.value = String(clamp(Math.round(v * 2) / 2, 20, 85));
  }

  function setVdotNote(text) {
    var note = $('#vdot-note');
    if (note) note.textContent = text;
  }

  function syncVdotFromRace(showError) {
    var key = $('#race-distance').value;
    var race = V.RACES[key];
    var sec = parseTime($('#race-time').value);
    if (!race || !sec) {
      if (showError) setVdotNote('格式：分:秒，或 时:分:秒。');
      return false;
    }
    var v = V.vdotFromRace(race.meters, sec);
    if (!isNum(v) || v < 20 || v > 85) {
      if (showError) setVdotNote('这个成绩对应 VDOT ' + (isNum(v) ? v.toFixed(1) : '—') + '，超出 20–85 的可用范围。');
      return false;
    }
    state.vdot = Math.round(v * 100) / 100;
    updateVdotUI();
    setVdotNote('≈ ' + race.label + ' ' + V.formatTime(sec) + ' 的体能水平');
    updatePreview();
    return true;
  }

  function setMode(mode) {
    state.mode = mode;
    $$('.mode-tab').forEach(function (tab) {
      var active = tab.getAttribute('data-mode') === mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    $$('.fitness-panel').forEach(function (panel) {
      panel.classList.toggle('is-hidden', panel.getAttribute('data-panel') !== mode);
    });
    if (mode === 'vdot') {
      updateVdotUI();
      setVdotNote('手动设定：VDOT ' + state.vdot.toFixed(1) + '。不确定时宁可选低一点。');
      updatePreview();
    } else {
      syncVdotFromRace(true);
    }
  }

  function syncFamilyUI() {
    var race = readRace();
    var family = raceFamily(race);
    var track = family !== 'distance';
    var sprint = family === 'sprint';
    var meters = V.RACES[race] ? V.RACES[race].meters : 0;
    var raceChanged = state.lastRace && state.lastRace !== race;

    if (raceChanged) {
      var oldGoal = $('#goal-time');
      var oldCurrent = $('#sprint-time');
      if (oldGoal) oldGoal.value = '';
      if (oldCurrent) oldCurrent.value = '';
    }
    state.lastRace = race;

    $('#sprint-panel').classList.toggle('is-hidden', !track);
    $('#mode-tabs').classList.toggle('is-hidden', track);
    $('#hr-panel').classList.toggle('is-hidden', track);
    $$('.fitness-panel').forEach(function (panel) {
      panel.classList.toggle('is-hidden', track || panel.getAttribute('data-panel') !== state.mode);
    });
    $('#current-km-field').classList.toggle('is-hidden', track);

    var currentLabel = $('#sprint-time-label');
    var sprintInput = $('#sprint-time');
    if (sprint) {
      if (currentLabel) currentLabel.textContent = '当前 ' + meters + ' 米最好成绩';
      if (sprintInput) sprintInput.placeholder = meters <= 200 ? '例如 12.80' : meters === 400 ? '例如 58.50' : '例如 2:05';
    } else if (track) {
      if (currentLabel) currentLabel.textContent = '当前 800 米最好成绩';
      if (sprintInput) sprintInput.placeholder = '例如 2:20';
    }

    var goalLabel = $('#goal-label');
    var goalInput = $('#goal-time');
    var goalHint = $('#goal-hint');
    if (sprint) {
      if (goalLabel) goalLabel.textContent = '目标成绩';
      if (goalInput) goalInput.placeholder = meters <= 200 ? '例如 12.50' : '例如 57.00';
      if (goalHint) goalHint.textContent = '用于比赛策略；训练强度按专项设计。';
    } else if (track) {
      if (goalLabel) goalLabel.textContent = '目标成绩';
      if (goalInput) goalInput.placeholder = '例如 2:05';
      if (goalHint) goalHint.textContent = '用于比赛策略；训练配速按当前 800 米成绩推算。';
    } else {
      if (goalLabel) goalLabel.textContent = race === '1500' || race === '3K' ? '目标成绩' : '目标完赛时间';
      if (goalInput) {
        goalInput.placeholder = race === '1500' ? '例如 5:00'
          : race === '3K' ? '例如 11:30'
          : '例如 45:00 或 1:35:00';
      }
      if (goalHint) goalHint.textContent = race === '1500' || race === '3K'
        ? '用于比赛策略；训练配速按 VDOT 计算。'
        : '用于比赛策略；训练配速按当前体能计算。';
    }
  }

  /* ---------- preview ---------- */
  function previewPaceRows(plan) {
    var paces = plan.paces;
    var m = plan.meta;
    var order = m.track
      ? (m.family === 'sprint' ? ['A', 'V', 'SE', 'SP'] : ['E', 'T', 'VO2', 'SE'])
      : ['E', 'M', 'T', 'I', 'R'];
    return order.map(function (code) {
      var p = paces[code];
      if (!p) return '';
      var paceText;
      if (!m.track) {
        if (code === 'E') paceText = formatPace(p.fast) + '–' + formatPace(p.slow);
        else paceText = formatPace(p.pace);
      } else {
        paceText = p.main;
      }
      return '<div class="preview-pace"><span class="zone-badge" style="--zone:' + ZONE[code] + '">' + code + '</span><span>' + escapeHtml(p.cn) + '</span><b>' + escapeHtml(paceText) + '</b></div>';
    }).join('');
  }

  function applyHrCalibration(plan, d) {
    if (!plan || !d || !d.hr || !d.hr.enabled || !V.hrCalibration) return plan;
    var cal = V.hrCalibration(plan.paces, d.hr);
    if (!cal) return plan;
    plan.paces = cal.paces;
    plan.meta.hr = cal;
    return plan;
  }

  function updatePreview() {
    if (!V || !P) return;
    var d = collect();
    var plan;
    try {
      plan = P.generate(d.opts);
      plan = applyHrCalibration(plan, d);
    } catch (err) {
      return;
    }

    var m = plan.meta;
    var s = plan.summary;
    var isTrack = !!m.track;
    var v = (isNum(m.vdot) && m.vdot >= 20) ? m.vdot : state.vdot;

    if (isTrack) {
      $('#preview-vdot-label').textContent = m.family === 'sprint' ? 'SPRINT / 米' : 'MIDDLE / 米';
      $('#preview-vdot').textContent = String(m.raceMeters);
      $('#preview-level').textContent = m.family === 'sprint' ? '短跑专项' : '800 米专项';
      $('#preview-predict').textContent = '当前 ' + m.currentTimeLabel + (m.goalTimeLabel ? ' → 目标 ' + m.goalTimeLabel : '');
      $('#preview-race').textContent = RACE_SHORT[d.race] + ' · ' + d.weeks + ' 周';
      $('#preview-volume-label').textContent = m.family === 'sprint'
        ? s.startValue + ' → ' + s.peakValue + ' m'
        : s.startValue + ' → ' + s.peakValue + ' km';
    } else {
      $('#preview-vdot-label').textContent = 'VDOT';
      $('#preview-vdot').textContent = v.toFixed(1);
      $('#preview-level').textContent = levelFor(v);
      $('#preview-race').textContent = RACE_SHORT[d.race] + ' · ' + d.weeks + ' 周';
      $('#preview-predict').textContent = '预测 ' + formatTime(m.predictedTimeSec);
      $('#preview-volume-label').textContent = s.startKm + ' → ' + s.peakKm + ' km';
    }

    $('#preview-paces').innerHTML = previewPaceRows(plan);

    var vals = plan.weeks.map(function (w) { return isTrack ? (w.chartValue || 0) : (w.volumeKm || 0); });
    var max = Math.max.apply(null, vals);
    if (!isNum(max) || max <= 0) max = 1;
    $('#mini-bars').innerHTML = vals.map(function (value, index) {
      var w = plan.weeks[index];
      var h = Math.max(8, Math.round((value / max) * 100));
      var cls = w.raceWeek ? ' class="is-race"' : (w.cutback ? ' class="is-cut"' : '');
      return '<i' + cls + ' style="height:' + h + '%"></i>';
    }).join('');

    var note = isTrack
      ? (m.family === 'sprint'
        ? '短跑计划按起跑、最大速度、速度耐力与专项耐力编排；成绩只影响强度参照，不做 VDOT 换算。'
        : '800 米计划按 800 专项配速与有氧底盘编排；当前成绩用于推算训练配速。')
      : '训练配速会随体能输入实时更新。';
    if (d.goalRaw && !d.goal) {
      note = isTrack
        ? '目标成绩格式无法识别；短跑可写 12.50，800 米可写 2:05。'
        : '目标时间格式无法识别；先按当前体能计算，格式如 20:00 或 1:35:00。';
    } else if (d.goal) {
      if (isTrack) {
        note = '目标 ' + formatTrackTime(d.goal) + '，当前 ' + m.currentTimeLabel + '。比赛策略会按目标成绩拆解，训练强度按当前水平。';
      } else {
        var predicted = m.predictedTimeSec;
        if (d.goal < predicted * 0.97) {
          note = '目标比当前体能预测快 ' + formatDuration(predicted - d.goal) + '。计划仍按当前 VDOT 配速，先稳扎稳打。';
        } else if (d.goal > predicted * 1.02) {
          note = '目标留有余地；训练配速按当前 VDOT，比赛日可按状态调整。';
        } else {
          note = '目标与当前体能基本匹配；训练配速按 VDOT ' + v.toFixed(1) + ' 计算。';
        }
      }
    }
    if (plan.meta.hr && !(d.goalRaw && !d.goal)) {
      note = (plan.meta.hr.applied
        ? '已按年龄、静息心率与近期跑动心率校准 E/M/T/I 配速；R 仍按 VDOT。'
        : '已按年龄和静息心率估算心率区间；近期跑动心率/配速未填写，本次配速仍按 VDOT。') +
        (note ? ' ' + note : '');
    }
    $('#preview-note').textContent = note;
  }

  /* ---------- review + steps ---------- */
  function renderReview() {
    var d = collect();
    var start = d.startDate;
    var raceDate = addDays(start, (d.weeks - 1) * 7 + 6);
    var items;

    if (d.track) {
      var plan;
      try { plan = P.generate(d.opts); } catch (err) { plan = null; }
      var currentLabel = plan ? plan.meta.currentTimeLabel : (d.currentTimeSec ? formatTrackTime(d.currentTimeSec) : '通用课表');
      items = [
        ['目标赛事', RACE_LABEL[d.race], RACE_SHORT[d.race] + ' · ' + d.weeks + ' 周'],
        ['比赛日', formatDateCN(raceDate), '开始 ' + formatDateCN(start)],
        ['当前水平', currentLabel, d.family === 'sprint' ? '短跑专项 · 不做 VDOT 换算' : '800 米专项 · 按成绩推算配速'],
        ['训练安排', '每周 ' + d.days + ' 天', d.family === 'sprint' ? '起跑 / 速度 / 专项' : '有氧 + 专项配速'],
        ['目标成绩', d.goal ? formatTrackTime(d.goal) : '按当前水平', d.goal ? '用于比赛策略拆解' : '训练强度按当前水平'],
        ['计划结构', d.family === 'sprint' ? '起跑 → 速度 → 专项 → 减量' : '有氧 → 阈值 → 专项 → 减量', '每 4 周一次减量']
      ];
    } else {
      var v = isNum(d.vdot) ? d.vdot : 49.8;
      var predicted = V.predictTime(v, V.RACES[d.race].meters);
      items = [
        ['目标赛事', RACE_LABEL[d.race], RACE_SHORT[d.race] + ' · ' + d.weeks + ' 周'],
        ['比赛日', formatDateCN(raceDate), '开始 ' + formatDateCN(start)],
        ['当前体能', 'VDOT ' + v.toFixed(1), levelFor(v) + ' · 预测 ' + formatTime(predicted)],
        ['训练安排', '每周 ' + d.days + ' 天', '当前周跑量 ' + (isNum(d.currentKm) ? d.currentKm : '—') + ' km'],
        ['目标时间', d.goal ? formatTime(d.goal) : '按当前体能', d.goal ? '用于比赛策略拆解' : '训练配速按当前体能'],
        ['计划结构', '基础 → 强化 → 赛前 → 减量', '每 4 周一次减量']
      ];
      if (d.hr.enabled && isNum(d.hr.age) && isNum(d.hr.resting)) {
        if (isNum(d.hr.runHr) && isNum(d.hr.runPaceSec)) {
          items.push(['心率校准', '年龄 ' + d.hr.age + ' 岁 · 静息 ' + d.hr.resting + ' bpm',
            '近期跑 ' + formatPace(d.hr.runPaceSec) + ' /km · 平均 ' + d.hr.runHr + ' bpm']);
        } else {
          items.push(['心率校准', '已开启（心率区间参考）', '未填近期跑动数据，配速仍按 VDOT']);
        }
      }
    }

    $('#review-grid').innerHTML = items.map(function (item) {
      return '<div class="review-item"><span>' + item[0] + '</span><strong>' + item[1] + '</strong><small>' + item[2] + '</small></div>';
    }).join('');
  }

  function setStep(n) {
    showError('');
    state.activeStep = n;
    $$('.form-step').forEach(function (el) {
      el.classList.toggle('is-active', parseInt(el.getAttribute('data-step'), 10) === n);
    });
    $$('.step').forEach(function (el) {
      var num = parseInt(el.getAttribute('data-step-dot'), 10);
      el.classList.toggle('is-active', num === n);
      el.classList.toggle('is-done', num < n);
    });
    if (n === 3) renderReview();
    var shell = $('.planner-shell');
    if (shell && n > 1) {
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      shell.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function showError(msg) {
    var el = $('#form-error');
    el.textContent = msg || '';
    if (msg) {
      // The error lives outside the step panels so it is visible on every step.
      // Scroll it into view, otherwise the click can look like it did nothing.
      if (el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function validateStep(step) {
    var d = collect();
    var msg = '';
    if (step === 1) {
      if (d.goalRaw && !d.goal) {
        msg = d.track
          ? (d.family === 'sprint' ? '目标成绩格式不对。请用 12.50 或 57.00。' : '目标成绩格式不对。请用 2:05 或 1:58.50。')
          : '目标时间格式不对。请用 20:00 或 1:35:00。';
      }
    }
    if (step === 2) {
      if (d.track) {
        if (d.sprintRaw && !isNum(d.currentTimeSec)) {
          msg = d.family === 'sprint'
            ? '当前成绩格式不对。短跑可写 12.80，400 米可写 58.50。'
            : '当前 800 米成绩格式不对。请写 2:20 或 140。';
        } else if (!d.startRaw) {
          msg = '请选择计划开始日期。';
        }
      } else if (state.mode === 'race' && !syncVdotFromRace(true)) {
        msg = '请检查近期比赛成绩，或改用“直接输入 VDOT”。';
      } else if (!isNum(state.vdot) || state.vdot < 20 || state.vdot > 85) {
        msg = 'VDOT 需要在 20–85 之间。';
      } else if (!isNum(d.currentKm) || d.currentKm < 0 || d.currentKm > 200) {
        msg = '当前周跑量需要在 0–200 km 之间。';
      } else if (!d.startRaw) {
        msg = '请选择计划开始日期。';
      }
    }
    if (!msg && step >= 2 && d.hr.enabled) {
      if (!isNum(d.hr.age) || d.hr.age < 15 || d.hr.age > 90) {
        msg = '心率校准：请输入 15–90 岁的年龄。';
      } else if (!isNum(d.hr.resting) || d.hr.resting < 30 || d.hr.resting > 100) {
        msg = '心率校准：静息心率需在 30–100 bpm 之间。';
      } else if (isNum(d.hr.max) && (d.hr.max < 120 || d.hr.max > 230 || d.hr.max <= d.hr.resting + 30)) {
        msg = '心率校准：最大心率需在 120–230 bpm 且明显高于静息心率；不确定可留空。';
      } else if (d.hr.runHrRaw && (!isNum(d.hr.runHr) || d.hr.runHr <= d.hr.resting + 15 || d.hr.runHr > 220)) {
        msg = '心率校准：近期平均心率需高于静息心率，并填写真实测量值；不填可留空。';
      } else if (d.hr.runPaceRaw && !isNum(d.hr.runPaceSec)) {
        msg = '心率校准：近期配速格式如 6:00，需在 2:30–10:00 /km 之间；不填可留空。';
      }
    }
    if (step === 3 && !$('#consent').checked) {
      msg = '请先确认健康声明。';
    }
    if (msg) { showError(msg); return false; }
    showError('');
    return true;
  }

  function goNext(target) {
    if (!validateStep(state.activeStep)) return;
    if (target === 3) renderReview();
    setStep(target);
  }

  /* ---------- chart ---------- */
  function renderChart(plan) {
    var weeks = plan.weeks;
    var m = plan.meta;
    var isTrack = !!m.track;
    var unit = m.chartUnit || 'km';
    var n = weeks.length;
    var W = 1000, H = 300, left = 44, right = 16, top = 38, bottom = 32;
    var plotW = W - left - right, plotH = H - top - bottom;
    var vols = weeks.map(function (w) { return isTrack ? (w.chartValue || 0) : (w.volumeKm || 0); });
    var maxVol = Math.max.apply(null, vols);
    var max;
    if (isTrack && unit === 'm') {
      max = Math.ceil(maxVol / 200) * 200;
      if (!max || max < 200) max = 200;
    } else {
      max = Math.ceil(maxVol / 10) * 10;
      if (!max || max < 10) max = 10;
    }
    var step = plotW / n;
    var barW = Math.min(step * 0.62, 44);
    var svg = [];
    svg.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + escapeHtml(m.chartLabel || '周跑量') + '柱状图，共 ' + n + ' 周">');
    svg.push('<defs><pattern id="cutbackHatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="#fbf9f3" stroke-width="1.3" opacity="0.55"/></pattern></defs>');

    for (var g = 0; g <= 4; g++) {
      var val = Math.round((max * g) / 4);
      var y = top + plotH * (1 - g / 4);
      svg.push('<line class="chart-grid-line" x1="' + left + '" y1="' + y.toFixed(2) + '" x2="' + (W - right) + '" y2="' + y.toFixed(2) + '"/>');
      svg.push('<text class="chart-axis" x="' + (left - 8) + '" y="' + (y + 3).toFixed(2) + '" text-anchor="end">' + val + '</text>');
    }
    svg.push('<text class="chart-axis" x="' + left + '" y="12">' + escapeHtml(unit) + ' / 周</text>');

    var groups = [];
    weeks.forEach(function (w, i) {
      var last = groups[groups.length - 1];
      if (!last || last.key !== w.phaseKey) {
        last = { key: w.phaseKey, label: w.phase, color: w.phaseColor, start: i, count: 0 };
        groups.push(last);
      }
      last.count++;
    });
    groups.forEach(function (grp) {
      var x = left + step * grp.start;
      var gw = step * grp.count;
      svg.push('<rect x="' + x.toFixed(2) + '" y="20" width="' + gw.toFixed(2) + '" height="3" fill="' + grp.color + '"/>');
      if (gw > 48) {
        svg.push('<text class="chart-phase-label" x="' + (x + gw / 2).toFixed(2) + '" y="15" text-anchor="middle">' + escapeHtml(grp.label) + '</text>');
      }
    });

    weeks.forEach(function (w, i) {
      var value = isTrack ? (w.chartValue || 0) : (w.volumeKm || 0);
      var x = left + step * i + (step - barW) / 2;
      var h = Math.max(2, (value / max) * plotH);
      var y = top + plotH - h;
      var valueText = (Math.round(value * 10) / 10).toString();
      var title = 'W' + w.weekNumber + ' · ' + w.phase + ' · ' + valueText + ' ' + unit;
      svg.push('<rect class="chart-bar" x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + barW.toFixed(2) + '" height="' + h.toFixed(2) + '" rx="2" fill="' + w.phaseColor + '"><title>' + escapeHtml(title) + '</title></rect>');
      if (w.cutback) {
        svg.push('<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + barW.toFixed(2) + '" height="' + h.toFixed(2) + '" rx="2" fill="url(#cutbackHatch)"/>');
      }
      if (w.raceWeek) {
        svg.push('<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + barW.toFixed(2) + '" height="' + h.toFixed(2) + '" rx="2" fill="none" stroke="#171914" stroke-width="1.6"/>');
      }
      svg.push('<text class="chart-value" x="' + (x + barW / 2).toFixed(2) + '" y="' + (y - 4).toFixed(2) + '" text-anchor="middle">' + valueText + '</text>');
      svg.push('<text class="chart-week-label" x="' + (x + barW / 2).toFixed(2) + '" y="' + (H - bottom + 15) + '" text-anchor="middle">W' + w.weekNumber + '</text>');
    });

    svg.push('</svg>');
    $('#chart-wrap').innerHTML = svg.join('');

    $('#chart-legend').innerHTML = groups.map(function (grp) {
      return '<span class="legend-item" style="--phase:' + grp.color + '"><i></i>' + escapeHtml(grp.label) + '</span>';
    }).join('');

    var note = $('#chart-note');
    if (note) {
      note.textContent = isTrack
        ? (m.family === 'sprint'
          ? '柱高为每周高强度跑量（米）。速度课之间必须隔开；减量周降低组数，不降低动作质量。'
          : '柱高为每周跑量（公里）。800 米训练用有氧跑托底，周量不宜大起大落。')
        : '每根柱子是一周。颜色代表训练阶段；带斜线的柱子是减量周。赛前 2–3 周逐步收量，把状态留给比赛日。';
    }
  }

  /* ---------- weeks ---------- */
  function dayCard(day) {
    var zone = ZONE[day.code] || ZONE.REST;
    var distance = day.code === 'REST' ? '—' : (day.distanceKm ? day.distanceKm.toFixed(1) + ' km' : '—');
    return '<div class="day-card is-' + day.kind + '" style="--zone:' + zone + '">' +
      '<div class="day-top"><span class="day-name">' + day.dayName + '</span><span class="day-code">' + day.code + '</span></div>' +
      '<h5>' + escapeHtml(day.title) + '</h5>' +
      '<div class="day-main">' + escapeHtml(day.main) + '</div>' +
      '<div class="day-distance">' + distance + '</div>' +
      '<div class="day-detail">' + escapeHtml(day.detail) + '</div>' +
      '<div class="day-purpose">' + escapeHtml(day.purpose) + '</div>' +
      '</div>';
  }

  function weekMarkup(week, index, meta) {
    var open = index === 0;
    var isTrack = meta && meta.track;
    var keys = week.keyLabels.map(function (label, i) {
      var cls = week.raceWeek ? 'key-long' : (i === 0 ? 'key-quality' : 'key-long');
      return '<span class="key-pill ' + cls + '">' + escapeHtml(label) + '</span>';
    }).join('');
    if (week.cutback) keys += '<span class="key-pill">减量</span>';
    if (week.raceWeek) keys += '<span class="key-pill key-long">比赛周</span>';

    var volume = week.volumeKm + ' km';
    var volumeSub = week.raceWeek ? '比赛日' : week.qualityCount + ' 节质量课';
    if (isTrack) {
      if (meta.family === 'sprint') {
        volume = week.loadM + ' m';
        volumeSub = week.raceWeek ? '比赛日' : '高强度负荷';
      } else {
        volumeSub = week.raceWeek ? '比赛日' : '周跑量';
      }
    }

    return '<article class="week' + (open ? ' is-open' : '') + '">' +
      '<button class="week-toggle" type="button" aria-expanded="' + open + '" aria-controls="week-body-' + week.weekNumber + '">' +
      '<span class="week-num">W' + pad2(week.weekNumber) + '<small>WEEK</small></span>' +
      '<span class="week-phase" style="--phase:' + week.phaseColor + '"><i class="phase-dot"></i><span><b>' + escapeHtml(week.phase) + '</b><span>' + escapeHtml(week.dateLabel || '') + '</span></span></span>' +
      '<span class="week-keys">' + keys + '</span>' +
      '<span class="week-volume"><strong>' + volume + '</strong><span>' + volumeSub + '</span></span>' +
      '<span class="week-chevron" aria-hidden="true"></span>' +
      '</button>' +
      '<div class="week-body" id="week-body-' + week.weekNumber + '"><div class="week-body-inner"><div class="week-days">' +
      week.days.map(dayCard).join('') +
      '</div></div></div>' +
      '</article>';
  }

  function renderWeeks(plan) {
    $('#week-list').innerHTML = plan.weeks.map(function (week, index) {
      return weekMarkup(week, index, plan.meta);
    }).join('');
  }

  /* ---------- race strategy ---------- */
  function trackSplitRows(meta, raceSec) {
    var meters = meta.raceMeters;
    var step = meters <= 200 ? 50 : meters <= 400 ? 100 : 200;
    var bounds = [0];
    for (var d = step; d < meters; d += step) bounds.push(d);
    if (bounds[bounds.length - 1] !== meters) bounds.push(meters);

    var base = raceSec / meters;
    var count = bounds.length - 1;
    var segs = [];
    for (var i = 0; i < count; i++) {
      var len = bounds[i + 1] - bounds[i];
      var offset = 1;
      if (count >= 3 && i === 0) offset = 0.96;
      else if (count >= 3 && i === count - 1) offset = 1.04;
      segs.push({ len: len, raw: len * base * offset });
    }
    var rawTotal = segs.reduce(function (sum, s) { return sum + s.raw; }, 0);
    var scale = raceSec / rawTotal;
    var elapsed = 0;
    var rows = ['<div class="split-row head"><span>分段</span><span>累计时间</span><span>分段用时</span></div>'];
    segs.forEach(function (seg, i) {
      var sec = seg.raw * scale;
      elapsed += sec;
      var label = bounds[i] + '–' + bounds[i + 1] + ' m';
      rows.push('<div class="split-row"><span>' + label + '</span><span>' + formatTrackTime(elapsed) + '</span><strong>' + formatTrackTime(sec) + ' s</strong></div>');
    });
    return rows.join('');
  }

  function splitRows(meta, totalKm, raceSec) {
    if (meta.track) return trackSplitRows(meta, raceSec);
    var race = meta.race;
    var step = race === '5K' ? 1 : race === '10K' ? 2 : (race === '1500' || race === '3K') ? 0.5 : 5;
    var bounds = [0];
    for (var d = step; d < totalKm - 0.05; d += step) bounds.push(round1(d));
    bounds.push(round1(totalKm));

    var base = raceSec / totalKm;
    var count = bounds.length - 1;
    var segs = [];
    for (var i = 0; i < count; i++) {
      var len = bounds[i + 1] - bounds[i];
      var offset = 0;
      if (count >= 3 && i === 0) offset = 3;
      else if (count >= 3 && i === count - 1) offset = -3;
      segs.push({ len: len, raw: len * (base + offset) });
    }
    var rawTotal = segs.reduce(function (sum, s) { return sum + s.raw; }, 0);
    var scale = raceSec / rawTotal;
    var elapsed = 0;
    var rows = ['<div class="split-row head"><span>分段</span><span>累计时间</span><span>目标配速</span></div>'];
    segs.forEach(function (seg, i) {
      var sec = seg.raw * scale;
      elapsed += sec;
      var label = (Number.isInteger(bounds[i]) ? bounds[i] : bounds[i].toFixed(1)) + '–' +
        (Number.isInteger(bounds[i + 1]) ? bounds[i + 1] : bounds[i + 1].toFixed(1)) + ' km';
      rows.push('<div class="split-row"><span>' + label + '</span><span>' + formatTime(elapsed) + '</span><strong>' + formatPace(sec / seg.len) + ' /km</strong></div>');
    });
    return rows.join('');
  }

  function raceLead(meta, raceSec) {
    var goalLine = meta.goalTimeSec
      ? '目标 ' + formatTrackTime(meta.goalTimeSec)
      : (meta.track ? '当前 ' + formatTrackTime(meta.predictedTimeSec) : '按当前体能预测 ' + formatTime(meta.predictedTimeSec));

    if (meta.track) {
      if (meta.family === 'sprint') {
        return goalLine + '。短距离比赛的分段不是均匀配速：起跑 0–30 m 建立加速，途中跑把最高速度放在 40–70 m，最后 20–30 m 靠速度耐力顶住。' +
          '赛前充分热身，第一枪不要抢跑；把注意力放在动作放松和节奏，而不是盯着秒表。';
      }
      return goalLine + '。800 米按 200 m 分段：第一段略快但不要冲，第二段稳住，第三段最难受时保持步频，最后 150–200 m 再放开。' +
        '比赛日的高温、风和睡眠都会改变体感，配速是参考，不是命令。';
    }

    var totalKm = round1(meta.raceMeters / 1000);
    var avg = raceSec / totalKm;
    var early = meta.race === '5K' ? '前 1 km'
      : meta.race === '1500' ? '前 400–600 m'
      : meta.race === '3K' ? '前 800–1000 m'
      : '前 3–5 km';
    return goalLine + '，平均配速 ' + formatPace(avg) + ' /km。' + early +
      '，刻意保守 2–4 秒/km，中段把呼吸稳在可持续的节奏，最后 10–20% 再放开。比赛日的高温、风和睡眠都会改变体感，配速是参考，不是命令。';
  }

  function checklist(race, meta) {
    if (meta && meta.track) {
      if (meta.family === 'sprint') {
        return [
          '赛前 2–3 小时吃熟悉、易消化的碳水，避免油腻和过量纤维。',
          '提前 75–90 分钟到场：慢跑 10 分钟、动态拉伸、3–4 次 30 m 加速跑。',
          '起跑器/起跑姿势至少试 2 次；第一枪把注意力放在第一步，不抢跑。',
          '赛后慢走 10 分钟，补水和少量碳水；当天不做大重量力量训练。'
        ];
      }
      return [
        '赛前 2–3 小时吃熟悉、易消化的碳水，不尝试新食物。',
        '提前 60–90 分钟到场，慢跑 10–15 分钟 + 4×20 秒加速跑。',
        '前 200 m 不要冲太猛；400 m 处确认呼吸和动作还能控制。',
        '最后 150–200 m 再全力；赛后慢跑或慢走 10 分钟再补水。'
      ];
    }

    var base = [
      '赛前 2–3 小时吃熟悉、易消化的碳水，不尝试新食物。',
      '提前 60–90 分钟到场，慢跑 10–15 分钟 + 4×20 秒加速跑。',
      '起跑不要跟着人群冲，按计划配速执行。',
      '赛后先慢走或慢跑 5–10 分钟，再补水和碳水。'
    ];
    var extra = {
      '5K': ['前 1 km 比目标慢 3–5 秒，最后 800 m 再全力。', '比赛前 24 小时不要做力量训练。'],
      '10K': ['前 2 km 保守，5 km 处检查呼吸与动作。', '最后 2 km 再逐步提速，不要提前冲刺。'],
      'HM': ['赛前 2–3 天增加碳水，比赛日每 40–45 分钟补一支能量胶。', '前 5 km 比目标慢 3–5 秒，10 km 处确认还能控制配速。'],
      'M': ['赛前 3 天碳水负荷，赛前少纤维；从第 45 分钟起每 35–40 分钟补胶。', '前 5 km 比目标慢约 5 秒；半程处如果状态好也不要突然加速。'],
      '1500': ['前 400 m 控制在目标节奏内，不要被大集团带快。', '最后 300 m 再提速；赛前 24 小时只做轻量激活。'],
      '3K': ['前 1 km 保守 2–3 秒，2 km 处确认还能维持。', '最后 600–800 m 再逐步提速，不要提前耗掉冲刺能力。']
    };
    return base.concat(extra[race] || []);
  }

  function renderRace(plan) {
    var m = plan.meta;
    var totalKm = round1(m.raceMeters / 1000);
    var raceSec = m.goalTimeSec || m.predictedTimeSec;
    $('#race-badge').textContent = RACE_SHORT[m.race];
    $('#race-plan-lead').textContent = raceLead(m, raceSec);
    $('#split-table').innerHTML = splitRows(m, totalKm, raceSec);
    $('#race-checklist').innerHTML = checklist(m.race, m).map(function (item) {
      return '<li>' + escapeHtml(item) + '</li>';
    }).join('');
  }

  /* ---------- results ---------- */
  function renderGauge(plan) {
    var m = plan.meta;

    if (m.track) {
      var goalLine = m.goalTimeSec ? '<span>目标 ' + formatTrackTime(m.goalTimeSec) + '</span>' : '<span>以当前水平为起点</span>';
      $('#vdot-gauge').innerHTML =
        '<div class="track-gauge">' +
        '<span class="track-event">' + escapeHtml(RACE_LABEL[m.race]) + ' · 专项</span>' +
        '<strong>' + formatTrackTime(m.predictedTimeSec) + '</strong>' +
        '<span class="track-caption">当前成绩 · ' + (m.family === 'sprint' ? '短跑' : '中距离') + '</span>' +
        '<div class="track-gauge-goal">' + goalLine + '</div>' +
        '<p>' + (m.family === 'sprint'
          ? '短跑不套用 VDOT。计划按起跑、最大速度、速度耐力与专项耐力分块编排。'
          : '800 米是速度与耐力的混合项目，计划同时安排有氧底盘、阈值与专项速度。') + '</p>' +
        '</div>';
      return;
    }

    var v = m.vdot;
    var r = 46;
    var C = 2 * Math.PI * r;
    var pct = clamp((v - 20) / 65, 0, 1);
    goalLine = m.goalTimeSec ? '<span>目标 ' + formatTime(m.goalTimeSec) + '</span>' : '';

    $('#vdot-gauge').innerHTML =
      '<svg viewBox="0 0 120 120" role="img" aria-label="VDOT ' + v.toFixed(1) + '">' +
      '<circle class="gauge-track" cx="60" cy="60" r="' + r + '"/>' +
      '<circle class="gauge-fill" cx="60" cy="60" r="' + r + '" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + C.toFixed(2) + '" transform="rotate(-90 60 60)"/>' +
      '<text class="gauge-center" x="60" y="64" text-anchor="middle">' + v.toFixed(1) + '</text>' +
      '<text class="gauge-sub" x="60" y="80" text-anchor="middle">VDOT</text>' +
      '</svg>' +
      '<div class="gauge-copy"><strong>' + levelFor(v) + '</strong>' +
      '<span>当前预测 ' + formatTime(m.predictedTimeSec) + '</span>' + goalLine + '</div>';

    var fill = $('#vdot-gauge .gauge-fill');
    if (fill) {
      window.requestAnimationFrame(function () {
        fill.style.strokeDashoffset = String(C * (1 - pct));
      });
    }
  }

  function renderEquivalents(plan) {
    var m = plan.meta;
    if (m.track) {
      var trackRows = [['当前成绩', formatTrackTime(m.predictedTimeSec)]];
      if (m.goalTimeSec) trackRows.push(['目标成绩', formatTrackTime(m.goalTimeSec)]);
      trackRows.push(['专项', RACE_LABEL[m.race]]);
      $('#equiv-list').innerHTML = trackRows.map(function (row) {
        return '<div class="equiv-row"><span>' + escapeHtml(row[0]) + '</span><strong>' + escapeHtml(row[1]) + '</strong></div>';
      }).join('');
      return;
    }
    var wanted = ['5K', '10K', 'HM', 'M'];
    var rows = plan.equivalents.filter(function (e) { return wanted.indexOf(e.key) !== -1; });
    $('#equiv-list').innerHTML = rows.map(function (e) {
      return '<div class="equiv-row"><span>' + escapeHtml(e.label) + '</span><strong>' + formatTime(e.seconds) + '</strong></div>';
    }).join('');
  }

  function renderPaces(plan) {
    var m = plan.meta;
    var order, desc;
    if (m.track) {
      if (m.family === 'sprint') {
        order = ['A', 'V', 'SE', 'SP'];
        desc = {
          A: '起跑与前三步加速',
          V: '途中跑最高速度',
          SE: '后程维持速度',
          SP: '模拟比赛专项耐力'
        };
      } else {
        order = ['E', 'T', 'VO2', 'SE'];
        desc = {
          E: '有氧底盘 · 能说话',
          T: '阈值 · 舒适地吃力',
          VO2: '最大摄氧量',
          SE: '800 米比赛节奏'
        };
      }
    } else {
      order = ['E', 'M', 'T', 'I', 'R'];
      desc = {
        E: '有氧基础 · 能完整说话',
        M: '马拉松专项 · 稳态',
        T: '阈值 · 舒适地吃力',
        I: '最大摄氧量 · 3–5 分钟',
        R: '速度与跑姿 · 短间歇'
      };
    }

    var cards = $('#pace-cards');
    cards.classList.toggle('is-four', order.length === 4);
    cards.innerHTML = order.map(function (code) {
      var p = plan.paces[code];
      if (!p) return '';
      var main, unit, range;
      if (m.track) {
        main = p.main;
        unit = '';
        range = p.range || desc[code];
      } else {
        main = code === 'E' ? formatPace(p.fast) + '–' + formatPace(p.slow) : formatPace(p.pace);
        unit = '<small> /km</small>';
        range = code === 'E' ? '轻松跑区间' : (code === 'R' ? '重复跑配速' : (code === 'I' ? '间歇配速' : (code === 'T' ? '阈值配速' : '马拉松配速')));
      }
      var hrZone = (!m.track && m.hr && m.hr.applied && m.hr.zones) ? m.hr.zones[code] : null;
      if (hrZone) range += ' · HR ' + hrZone.low + '–' + hrZone.high;
      return '<article class="pace-card-mini" style="--zone:' + (ZONE[code] || 'var(--ink)') + '">' +
        '<span class="zone-badge">' + code + '</span>' +
        '<h4>' + escapeHtml(p.cn) + '</h4>' +
        '<div class="pace-main">' + main + unit + '</div>' +
        '<div class="pace-range">' + escapeHtml(range) + '</div>' +
        '<p>' + escapeHtml(desc[code] || p.purpose || '') + '</p></article>';
    }).join('');

    var note = $('#pace-footnote');
    if (note) note.textContent = m.track
      ? (m.family === 'sprint'
        ? '短跑以强度百分比和距离控制，不按每公里配速执行；恢复不足时宁可少跑一组。'
        : '800 米训练以 200/400 米分段和强度控制为主；轻松跑仍以能说话为准。')
      : (m.hr
        ? (m.hr.applied
          ? '已用年龄、静息心率与近期跑动心率校准；E/M/T/I 为估算配速，R 仍按 VDOT。心率区间是参考，训练时以呼吸和体感优先。'
          : '已按年龄和静息心率估算心率区间；因未填写近期跑动心率与配速，E/M/T/I 配速仍按 VDOT。心率区间仅供参考。')
        : 'E 为轻松跑区间；训练时以呼吸可控为准，配速只作为边界参考。');
  }

  function renderSummary(plan) {
    var m = plan.meta;
    var s = plan.summary;
    var items;
    if (m.track) {
      if (m.family === 'sprint') {
        items = [
          ['当前成绩', formatTrackTime(m.predictedTimeSec), RACE_LABEL[m.race]],
          ['峰值负荷', s.peakValue + ' m', '起始 ' + s.startValue + ' m'],
          ['总负荷', s.totalValue + ' m', m.weeks + ' 周累计'],
          ['质量课', s.qualitySessions + ' 节', '以起跑/速度/耐力为主']
        ];
      } else {
        items = [
          ['当前 800 米', formatTrackTime(m.predictedTimeSec), '中距离'],
          ['峰值周跑量', s.peakKm + ' km', '起始 ' + s.startKm + ' km'],
          ['总跑量', s.totalKm + ' km', m.weeks + ' 周累计'],
          ['质量课', s.qualitySessions + ' 节', '含专项速度']
        ];
      }
    } else {
      items = [
        ['VDOT', m.vdot.toFixed(1), levelFor(m.vdot)],
        ['峰值周跑量', s.peakKm + ' km', '起始 ' + s.startKm + ' km'],
        ['总跑量', s.totalKm + ' km', m.weeks + ' 周累计'],
        ['质量课', s.qualitySessions + ' 节', '最长 ' + s.longestRunKm + ' km']
      ];
    }
    $('#summary-strip').innerHTML = items.map(function (item) {
      return '<div class="summary-item"><span>' + item[0] + '</span><strong>' + item[1] + '</strong><small>' + item[2] + '</small></div>';
    }).join('');
  }

  function renderNotes(plan) {
    var m = plan.meta;
    var cutbacks = plan.weeks.filter(function (w) { return w.cutback; }).length;
    var notes;
    if (m.track) {
      notes = m.family === 'sprint' ? [
        ['质量优先', '短跑计划里，起跑、最大速度、速度耐力每一组都要在完全恢复后再跑。宁可少一组，也不要在疲劳里堆次数。'],
        ['减量与比赛周', '计划里有 ' + cutbacks + ' 个主动减量周。赛前 7–10 天只保留短而快的激活，让神经系统保持兴奋，而不是把腿跑沉。'],
        ['力量与恢复', '每周 2 次、每次 20–30 分钟力量：深蹲/硬拉/弓步/核心。睡眠 8–9 小时；腘绳肌或跟腱疼痛超过 3/10 先停跑。']
      ] : [
        ['有氧与速度并重', '800 米既要有氧底盘，也要绝对速度。E 跑保持能说话；VO₂ 与专项速度课之间至少隔 48 小时。'],
        ['减量与比赛周', '计划里有 ' + cutbacks + ' 个主动减量周。比赛周只做短而轻的激活，不要用跑量证明自己。'],
        ['力量与恢复', '每周 2 次髋/臀/核心力量；睡眠 7–9 小时。小腿或跟腱持续疼痛时，先减少跳跃与高强度跑。']
      ];
    } else {
      notes = [
        ['配速纪律', 'E 跑必须轻到能完整说话；T 是“舒适地吃力”，I 和 R 只占很小比例。质量课之间至少隔一天轻松跑，不要用轻松跑补跑量。'],
        ['减量与比赛周', '计划里有 ' + cutbacks + ' 个主动减量周。减量不是偷懒，是让训练被身体吸收。比赛周只做短而轻的激活，不要用跑量证明自己。'],
        ['力量与恢复', '每周 2 次、每次 20 分钟髋/臀/核心力量即可。睡眠 7–9 小时；疼痛超过 3/10 或持续两天，先停跑并咨询专业人士。']
      ];
    }
    $('#notes-grid').innerHTML = notes.map(function (n) {
      return '<div class="note-card"><h4>' + n[0] + '</h4><p>' + n[1] + '</p></div>';
    }).join('');
  }

  function renderResults(plan) {
    var m = plan.meta;
    $('#result-title').innerHTML = RACE_LABEL[m.race] + ' · ' + m.weeks + ' 周<span class="nowrap">训练计划</span>';
    var sub = formatDateCN(m.startDate) + ' → ' + formatDateCN(m.raceDate) +
      ' · <span class="nowrap">每周 ' + m.days + ' 天</span>';
    if (m.track) {
      sub += ' · 当前 ' + formatTrackTime(m.predictedTimeSec);
    } else {
      sub += ' · VDOT ' + m.vdot.toFixed(1);
    }
    $('#result-sub').innerHTML = sub;

    renderSummary(plan);
    renderGauge(plan);
    renderEquivalents(plan);
    renderPaces(plan);
    renderChart(plan);
    renderWeeks(plan);
    renderRace(plan);
    renderNotes(plan);
  }

  /* ---------- generate ---------- */
  function generatePlan(options) {
    options = options || {};
    if (!validateStep(1)) { setStep(1); return false; }
    if (!validateStep(2)) { setStep(2); return false; }
    if (!validateStep(3)) return false;

    var d = collect();
    var plan;
    try {
      plan = P.generate(d.opts);
      plan = applyHrCalibration(plan, d);
    } catch (err) {
      showError('生成计划时出了点问题，请检查输入后重试。');
      if (window.console) console.error(err);
      return false;
    }

    state.plan = plan;
    var results = $('#results');
    results.hidden = false;
    renderResults(plan);
    saveState(true);

    document.title = RACE_LABEL[d.race] + ' ' + d.weeks + ' 周训练计划 · 步律 BULÜ';
    if (!options.silent) {
      showToast('训练计划已生成并保存到本机');
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.setTimeout(function () {
        results.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      }, 70);
    }
    return true;
  }

  /* ---------- ICS export ---------- */
  function icsEscape(s) {
    return String(s == null ? '' : s)
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  }
  function icsLocal(d) {
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) +
      'T' + pad2(d.getHours()) + pad2(d.getMinutes()) + '00';
  }
  function icsStampUTC() {
    var d = new Date();
    return d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate()) +
      'T' + pad2(d.getUTCHours()) + pad2(d.getUTCMinutes()) + pad2(d.getUTCSeconds()) + 'Z';
  }
  function eventStart(iso) {
    var d = parseISO(iso);
    d.setHours(7, 0, 0, 0);
    return d;
  }
  function buildICS(plan) {
    var m = plan.meta;
    var stamp = icsStampUTC();
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//BULU//Daniels Training Plan//CN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:步律 · ' + RACE_LABEL[m.race] + ' ' + m.weeks + ' 周计划',
      'X-WR-TIMEZONE:Asia/Shanghai'
    ];
    var raceSec = m.goalTimeSec || m.predictedTimeSec;
    var count = 0;

    plan.weeks.forEach(function (w) {
      w.days.forEach(function (day) {
        if (day.code === 'REST' || !day.distanceKm) return;
        var date = addDays(w.startDate, day.day);
        var duration;
        if (day.code === 'RACE') duration = Math.round(raceSec / 60) + 30;
        else duration = Math.max(20, Math.round(day.distanceKm * 6.2 + 18));

        var start = eventStart(date);
        var end = new Date(start.getTime() + duration * 60000);
        var summary = day.code === 'RACE'
          ? '比赛日 · ' + RACE_LABEL[m.race]
          : 'W' + pad2(w.weekNumber) + ' ' + day.dayName + ' · ' + day.title;
        var description = '第 ' + w.weekNumber + ' 周 · ' + w.phase + '\n' +
          day.main + '\n' + day.detail + '\n目标：' + day.purpose;

        count++;
        lines.push('BEGIN:VEVENT');
        lines.push('UID:' + date.replace(/-/g, '') + '-' + day.day + '-' + count + '@bulu.local');
        lines.push('DTSTAMP:' + stamp);
        lines.push('DTSTART:' + icsLocal(start));
        lines.push('DTEND:' + icsLocal(end));
        lines.push('SUMMARY:' + icsEscape(summary));
        lines.push('DESCRIPTION:' + icsEscape(description));
        lines.push('CATEGORIES:跑步训练');
        lines.push('STATUS:CONFIRMED');
        lines.push('TRANSP:OPAQUE');
        lines.push('END:VEVENT');
      });
    });

    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  function exportPDF() {
    if (!state.plan) { showToast('请先生成训练计划'); return; }
    var m = state.plan.meta;
    var oldTitle = document.title;
    var safe = ('步律-' + RACE_LABEL[m.race] + '-' + m.weeks + '周训练计划').replace(/[\\/:*?"<>|]/g, '-');
    document.title = safe;

    var restore = function () {
      document.title = oldTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    showToast('在打印窗口选择“另存为 PDF”即可保存');

    window.setTimeout(function () {
      window.print();
    }, 120);
  }

  function exportICS() {
    if (!state.plan) { showToast('请先生成训练计划'); return; }
    var m = state.plan.meta;
    var ics = buildICS(state.plan);
    var blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'bulu-' + m.race.toLowerCase() + '-' + m.weeks + 'w.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
    showToast('日历文件已生成，可导入系统日历');
  }

  /* ---------- static table ---------- */
  function renderMethodology() {
    var vdots = [40, 45, 50, 55, 60, 65];
    var head = ['VDOT', 'E 轻松', 'M 马拉松', 'T 阈值', 'I 间歇', 'R 重复'];
    var html = ['<div class="table-head">' + head.map(function (h) { return '<span>' + h + '</span>'; }).join('') + '</div>'];
    vdots.forEach(function (v) {
      var p = V.trainingPaces(v);
      html.push('<div class="formula-row"><strong>' + v + '</strong>' +
        '<span>' + formatPace(p.E.fast) + '–' + formatPace(p.E.slow) + '</span>' +
        '<span>' + formatPace(p.M.pace) + '</span>' +
        '<span>' + formatPace(p.T.pace) + '</span>' +
        '<span>' + formatPace(p.I.pace) + '</span>' +
        '<span>' + formatPace(p.R.pace) + '</span></div>');
    });
    html.push('<div class="table-note">E 列为轻松跑配速区间；M/T/I/R 为单配速。单位为分钟/公里。</div>');
    $('#vdot-table').innerHTML = html.join('');
  }

  /* ---------- interaction glue ---------- */
  function showToast(msg) {
    var toast = $('#toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-visible');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      toast.classList.remove('is-visible');
    }, 2800);
  }

  /* ---------- install to home screen ---------- */
  var deferredInstall = null;
  var INSTALL_DISMISS_KEY = 'bulu:install-dismissed';

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
  }

  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function installDismissed() {
    try { return localStorage.getItem(INSTALL_DISMISS_KEY) === '1'; }
    catch (error) { return false; }
  }

  function hideInstallBar() {
    var bar = $('#install-bar');
    if (bar) bar.hidden = true;
    document.body.classList.remove('has-install-bar');
  }

  function showInstallBar(note) {
    if (isStandalone() || installDismissed()) return;
    if (window.matchMedia && !window.matchMedia('(max-width: 860px)').matches) return;
    var bar = $('#install-bar');
    if (!bar) return;
    if (note) $('#install-bar-note').textContent = note;
    bar.hidden = false;
    document.body.classList.add('has-install-bar');
  }

  function installInstructions() {
    if (isIOS()) {
      return '<p>iPhone / iPad 需要通过 Safari 的分享菜单添加：</p>' +
        '<ol class="install-steps">' +
        '<li><b>1</b><span>用 Safari 打开本页，点击底部「分享」按钮。</span></li>' +
        '<li><b>2</b><span>向上滑动，选择「添加到主屏幕」。</span></li>' +
        '<li><b>3</b><span>确认名称「步律」，点击「添加」。</span></li>' +
        '</ol>';
    }
    return '<p>在你的手机浏览器里，用菜单把它添加到桌面：</p>' +
      '<ol class="install-steps">' +
      '<li><b>1</b><span>点击浏览器右上角的「⋮」或菜单按钮。</span></li>' +
      '<li><b>2</b><span>选择「安装应用」或「添加到主屏幕」。</span></li>' +
      '<li><b>3</b><span>确认安装，桌面会出现「步律」图标。</span></li>' +
      '</ol>';
  }

  function openInstallDialog() {
    var dialog = $('#install-dialog');
    if (!dialog) return;
    $('#install-help-body').innerHTML = installInstructions();
    if (!dialog.open) dialog.showModal();
  }

  function promptInstall() {
    if (deferredInstall) {
      deferredInstall.prompt();
      deferredInstall.userChoice.then(function (choice) {
        if (choice && choice.outcome === 'accepted') {
          hideInstallBar();
          showToast('正在安装到手机');
        }
        deferredInstall = null;
      }).catch(function () { deferredInstall = null; });
      return;
    }
    openInstallDialog();
  }

  function setupInstall() {
    if (isStandalone()) {
      var footerRow = $('.footer-install-row');
      if (footerRow) footerRow.hidden = true;
      return;
    }

    document.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      deferredInstall = event;
      showInstallBar('离线也能打开，像 App 一样使用');
    });

    window.addEventListener('appinstalled', function () {
      hideInstallBar();
      var dialog = $('#install-dialog');
      if (dialog && dialog.open) dialog.close();
      showToast('已安装到手机');
    });

    var barBtn = $('#install-btn');
    if (barBtn) barBtn.addEventListener('click', promptInstall);

    var closeBtn = $('#install-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        hideInstallBar();
        try { localStorage.setItem(INSTALL_DISMISS_KEY, '1'); } catch (error) { /* ignore */ }
      });
    }

    var footerBtn = $('#footer-install');
    if (footerBtn) footerBtn.addEventListener('click', promptInstall);

    var dialog = $('#install-dialog');
    if (dialog) {
      var dialogClose = $('#install-dialog-close');
      var dialogDone = $('#install-dialog-done');
      if (dialogClose) dialogClose.addEventListener('click', function () { dialog.close(); });
      if (dialogDone) dialogDone.addEventListener('click', function () { dialog.close(); });
      dialog.addEventListener('click', function (event) {
        if (event.target === dialog) dialog.close();
      });
    }

    if (isIOS()) {
      window.setTimeout(function () { showInstallBar('iPhone 需通过分享菜单添加'); }, 1800);
    } else {
      window.setTimeout(function () { showInstallBar(); }, 2400);
    }
  }

  function setupServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    var host = location.hostname;
    var secure = location.protocol === 'https:' || host === 'localhost' || host === '127.0.0.1';
    if (!secure) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* graceful fallback */ });
    });
  }

  function bindEvents() {
    $('#plan-form').addEventListener('input', scheduleSave);
    $('#plan-form').addEventListener('change', scheduleSave);

    $('#plan-form').addEventListener('submit', function (event) {
      event.preventDefault();
      generatePlan();
    });

    var clearBtn = $('#clear-saved');
    if (clearBtn) clearBtn.addEventListener('click', clearSaved);

    $('#plan-form').addEventListener('click', function (event) {
      var next = event.target.closest('[data-next]');
      if (next) { goNext(parseInt(next.getAttribute('data-next'), 10)); return; }
      var prev = event.target.closest('[data-prev]');
      if (prev) { setStep(parseInt(prev.getAttribute('data-prev'), 10)); }
    });

    $$('input[name="race"]').forEach(function (input) {
      input.addEventListener('change', function () {
        syncFamilyUI();
        updatePreview();
        if (state.activeStep === 3) renderReview();
      });
    });

    $('#weeks').addEventListener('input', function () {
      $('#weeks-out').textContent = this.value + ' 周';
      updatePreview();
      if (state.activeStep === 3) renderReview();
    });
    $('#days').addEventListener('change', function () {
      updatePreview();
      if (state.activeStep === 3) renderReview();
    });
    $('#current-km').addEventListener('input', function () {
      updatePreview();
      if (state.activeStep === 3) renderReview();
    });
    $('#start-date').addEventListener('change', function () {
      updatePreview();
      if (state.activeStep === 3) renderReview();
    });
    $('#goal-time').addEventListener('input', function () {
      updatePreview();
      if (state.activeStep === 3) renderReview();
    });
    $('#sprint-time').addEventListener('input', function () {
      updatePreview();
      if (state.activeStep === 3) renderReview();
    });

    $('#hr-enable').addEventListener('change', function () {
      $('#hr-fields').classList.toggle('is-hidden', !this.checked);
      updatePreview();
      if (state.activeStep === 3) renderReview();
    });
    $$('#hr-fields input').forEach(function (input) {
      input.addEventListener('input', function () {
        updatePreview();
        if (state.activeStep === 3) renderReview();
      });
    });

    $('#race-distance').addEventListener('change', function () { syncVdotFromRace(true); });
    $('#race-time').addEventListener('input', function () { syncVdotFromRace(false); });

    $$('.mode-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        setMode(tab.getAttribute('data-mode'));
      });
    });

    $('#vdot-slider').addEventListener('input', function () {
      state.vdot = parseFloat(this.value);
      updateVdotUI();
      setVdotNote('手动设定：VDOT ' + state.vdot.toFixed(1) + '。');
      updatePreview();
      if (state.activeStep === 3) renderReview();
    });

    $('#expand-all').addEventListener('click', function () {
      $$('.week', $('#week-list')).forEach(function (week) {
        week.classList.add('is-open');
        var btn = $('.week-toggle', week);
        if (btn) btn.setAttribute('aria-expanded', 'true');
      });
    });
    $('#collapse-all').addEventListener('click', function () {
      $$('.week', $('#week-list')).forEach(function (week) {
        week.classList.remove('is-open');
        var btn = $('.week-toggle', week);
        if (btn) btn.setAttribute('aria-expanded', 'false');
      });
    });

    $('#week-list').addEventListener('click', function (event) {
      var btn = event.target.closest('.week-toggle');
      if (!btn) return;
      var week = btn.closest('.week');
      var open = week.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', String(open));
    });

    $('#print-btn').addEventListener('click', exportPDF);
    $('#ics-btn').addEventListener('click', exportICS);
    $('#restart-btn').addEventListener('click', function () {
      $('#results').hidden = true;
      saveState(false);
      setStep(1);
      $('#planner').scrollIntoView({ behavior: 'smooth', block: 'start' });
      showToast('回到第一步，修改后重新生成');
    });

    var header = $('#site-header');
    var nav = $('#site-nav');
    var menuBtn = $('#menu-btn');
    function closeMenu() {
      nav.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.setAttribute('aria-label', '打开菜单');
      document.body.classList.remove('no-scroll');
    }
    menuBtn.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
      document.body.classList.toggle('no-scroll', open);
    });
    $$('a', nav).forEach(function (link) { link.addEventListener('click', closeMenu); });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeMenu();
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 980) closeMenu();
    });

    function onScroll() {
      header.classList.toggle('is-scrolled', window.scrollY > 12);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  function setupReveal() {
    if (!('IntersectionObserver' in window)) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var targets = $$('.section-head, .method-card, .planner-shell, .formula-grid, .faq-list, .footer-top');
    if (!targets.length) return;
    targets.forEach(function (el) { el.classList.add('reveal'); });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    targets.forEach(function (el) { io.observe(el); });
  }

  function init() {
    var start = nextMondayISO();
    $('#start-date').value = start;

    var v = V.vdotFromRace(5000, 1200);
    state.vdot = Math.round(v * 100) / 100;
    updateVdotUI();
    setVdotNote('≈ 5 公里 20:00 的体能水平');

    bindEvents();
    setupInstall();
    setupServiceWorker();
    renderMethodology();
    var restored = restoreState();
    if (!restored) {
      syncFamilyUI();
      updatePreview();
    }
    setupReveal();

    var year = $('#year');
    if (year) year.textContent = new Date().getFullYear();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();