/* ============================================================
   Track plans — 100 m / 200 m / 400 m / 800 m
   Sprint plans are session-based (acceleration, max velocity,
   speed endurance, special endurance), not VDOT-based.
   ============================================================ */
(function (global) {
  'use strict';

  var V = global.VDOT;
  var DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  var EVENTS = {
    '100': { key: '100', family: 'sprint', label: '100 米', short: '100m', meters: 100, defaultTime: 12.8, minTime: 9.8, maxTime: 20 },
    '200': { key: '200', family: 'sprint', label: '200 米', short: '200m', meters: 200, defaultTime: 26.2, minTime: 20, maxTime: 45 },
    '400': { key: '400', family: 'sprint', label: '400 米', short: '400m', meters: 400, defaultTime: 58.5, minTime: 43, maxTime: 100 },
    '800': { key: '800', family: 'middle', label: '800 米', short: '800m', meters: 800, defaultTime: 140, minTime: 100, maxTime: 240 }
  };

  var PHASE_META = {
    gpp:   { name: '基础准备期', en: 'GPP',   color: '#6C8CFF' },
    spp:   { name: '专项准备期', en: 'SPP',   color: '#E7A33E' },
    comp:  { name: '赛前期',     en: 'COMP',  color: '#E2603F' },
    taper: { name: '减量期',     en: 'TAPER', color: '#3FA97B' }
  };

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  function round1(v) { return Math.round(v * 10) / 10; }
  function roundHalf(v) { return Math.round(v * 2) / 2; }
  function pad(n) { return String(n).padStart(2, '0'); }

  function parseDate(iso) {
    var p = String(iso || '').split('-').map(Number);
    return new Date(p[0] || 2026, (p[1] || 1) - 1, p[2] || 1);
  }
  function toISO(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function addDays(d, n) {
    var c = new Date(d.getTime());
    c.setDate(c.getDate() + n);
    return c;
  }
  function mondayOf(d) {
    var day = d.getDay();
    return addDays(d, day === 0 ? -6 : 1 - day);
  }
  function shortDate(d) { return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }

  function formatLap(sec, digits) {
    sec = Number(sec);
    if (!isFinite(sec)) return '—';
    if (sec >= 60) {
      var m = Math.floor(sec / 60);
      var s = sec - m * 60;
      return m + ':' + (s < 10 ? '0' : '') + s.toFixed(digits == null ? 2 : digits);
    }
    return sec.toFixed(digits == null ? 2 : digits);
  }

  function buildPhases(weeks) {
    var taper = weeks <= 9 ? 1 : weeks <= 16 ? 2 : 3;
    var build = weeks - taper;
    var base = Math.max(2, Math.round(build * 0.32));
    var quality = Math.max(2, Math.round(build * 0.42));
    var peak = build - base - quality;
    if (peak < 1) { quality += peak - 1; peak = 1; }
    if (quality < 1) { base += quality - 1; quality = 1; }
    if (base < 1) base = 1;

    var ranges = [];
    var cursor = 1;
    [['gpp', base], ['spp', quality], ['comp', peak], ['taper', taper]].forEach(function (item) {
      if (item[1] <= 0) return;
      ranges.push({
        key: item[0],
        name: PHASE_META[item[0]].name,
        en: PHASE_META[item[0]].en,
        color: PHASE_META[item[0]].color,
        startWeek: cursor,
        endWeek: cursor + item[1] - 1,
        weeks: item[1]
      });
      cursor += item[1];
    });
    return ranges;
  }

  function phaseForWeek(n, ranges) {
    for (var i = 0; i < ranges.length; i++) {
      if (n >= ranges[i].startWeek && n <= ranges[i].endWeek) return ranges[i];
    }
    return ranges[ranges.length - 1];
  }

  function buildLoadCurve(weeks, ev, ranges, days) {
    var taper = ranges[ranges.length - 1].weeks;
    var buildWeeks = weeks - taper;
    var sprint = ev.family === 'sprint';
    var start = sprint ? (ev.meters <= 200 ? 620 : 760) : 14 + days * 4;
    var peak = sprint ? (ev.meters <= 200 ? 1320 : 1560) : 24 + days * 5.5;
    var values = [];
    var i;

    for (i = 0; i < buildWeeks; i++) {
      var t = buildWeeks <= 1 ? 1 : i / (buildWeeks - 1);
      var value = start + (peak - start) * Math.pow(t, 0.88);
      var cutback = i > 0 && (i + 1) % 4 === 0 && i < buildWeeks - 1;
      if (cutback) value *= 0.8;
      values.push({
        value: sprint ? Math.round(value / 10) * 10 : Math.round(value),
        cutback: cutback
      });
    }

    var factors = taper === 3 ? [0.78, 0.58, 0.4] : taper === 2 ? [0.72, 0.48] : [0.55];
    for (i = 0; i < taper; i++) {
      values.push({
        value: sprint
          ? Math.max(280, Math.round(peak * (factors[i] || 0.4)))
          : Math.max(10, Math.round(peak * (factors[i] || 0.45))),
        cutback: false
      });
    }

    return values;
  }

  function sprintPaces() {
    return {
      A: {
        code: 'A', cn: '加速', name: 'Acceleration',
        main: '90–95%', range: '10–30 m 起跑',
        purpose: '改善起跑器/站立式起跑的前三步与身体前倾。'
      },
      V: {
        code: 'V', cn: '最大速度', name: 'Max velocity',
        main: '95–100%', range: '40–60 m 途中跑',
        purpose: '提高步频、步幅与高重心下的放松能力。'
      },
      SE: {
        code: 'SE', cn: '速度耐力', name: 'Speed endurance',
        main: '90–95%', range: '120–300 m',
        purpose: '在乳酸上升后维持速度，是 100/200 的后程能力。'
      },
      SP: {
        code: 'SP', cn: '专项耐力', name: 'Special endurance',
        main: '85–95%', range: '300–450 m',
        purpose: '模拟比赛后程，建立 400 m 的节奏与耐受。'
      }
    };
  }

  function middlePaces(currentSec) {
    var perKm = (currentSec / 800) * 1000;
    var eFast = perKm * 1.85;
    var eSlow = perKm * 2.05;
    var t = perKm * 1.38;
    var vo2 = perKm * 1.22;
    return {
      E: {
        code: 'E', cn: '轻松跑', name: 'Easy',
        main: formatLap(eFast / 60 * 60, 0) + '–' + formatLap(eSlow / 60 * 60, 0),
        range: '轻松跑 · 能说话',
        purpose: '建立有氧底盘，支持高强度训练后的恢复。'
      },
      T: {
        code: 'T', cn: '阈值跑', name: 'Threshold',
        main: formatLap(t / 60 * 60, 0),
        range: '阈值 · 舒适地吃力',
        purpose: '抬高乳酸阈值，让 800 m 的后程更稳。'
      },
      VO2: {
        code: 'VO2', cn: 'VO₂ 间歇', name: 'VO2 max',
        main: formatLap(vo2 / 60 * 60, 0),
        range: '400–1000 m 间歇',
        purpose: '提高最大摄氧量与高配速下的跑步经济性。'
      },
      SE: {
        code: 'SE', cn: '专项速度', name: 'Speed endurance',
        main: Math.round(currentSec / 2) + ' s',
        range: '每 400 m',
        purpose: '按 800 m 比赛节奏训练，建立专项耐受。'
      },
      SP: {
        code: 'SP', cn: '速度冲刺', name: 'Sprint',
        main: Math.round(currentSec / 4 - 1) + ' s',
        range: '每 200 m',
        purpose: '保持绝对速度，不让 800 m 变成纯耐力项目。'
      }
    };
  }

  function makeDay(kind, code, title, main, distanceKm, paceKey, detail, purpose, loadM) {
    return {
      kind: kind,
      code: code,
      title: title,
      main: main,
      distanceKm: roundHalf(distanceKm || 0),
      paceKey: paceKey || null,
      detail: detail,
      purpose: purpose,
      loadM: loadM || 0
    };
  }

  function restDay() {
    return makeDay('rest', 'REST', '休息', '完全休息或 20 分钟拉伸', 0, null,
      '不跑。可做髋、踝灵活性与泡沫轴放松。', '适应发生在恢复里，不发生在训练里。', 0);
  }

  function accDay(variant) {
    var mains = [
      '4 × 20 m 起跑 + 3 × 30 m 行进间',
      '5 × 30 m 起跑（起跑器/站立式）',
      '3 × 30 m 阻力跑 + 4 × 20 m 起跑'
    ];
    return makeDay('quality', 'A', '加速与起跑', mains[variant % mains.length], 3.3, 'A',
      '热身 1.2 km + 动态拉伸 + 3×20 m 加速跑；主课全休 2–3 分钟；冷身 0.8 km。',
      '把力量放进前 10 米，而不是靠步频硬抡。', 180);
  }

  function maxVelocityDay(variant) {
    var mains = [
      '3 × 60 m 飞跑（30 m 加速 + 30 m 保持）',
      '4 × 40 m 行进间（助跑 20 m）',
      '5 × 50 m 行进间，全速但不紧张'
    ];
    return makeDay('quality', 'V', '最大速度', mains[variant % mains.length], 4.0, 'V',
      '热身 1.5 km + 动态拉伸 + 3×30 m 加速；每组之间走回/坐姿休息 3–4 分钟；冷身 1 km。',
      '速度课的质量取决于恢复，不是组数。动作一旦变紧就停。', 220);
  }

  function speedEnduranceDay(eventKey, variant) {
    var mains;
    if (eventKey === '100' || eventKey === '200') {
      mains = [
        '4 × 120 m @ 95%，走回恢复',
        '3 × 150 m @ 95%，组间 4 分钟',
        '2 × 200 m @ 90–95%，组间 6 分钟'
      ];
    } else {
      mains = [
        '3 × 200 m @ 90–95%，组间 5 分钟',
        '4 × 150 m @ 95%，走回恢复',
        '2 × 250 m @ 90%，组间 6 分钟'
      ];
    }
    return makeDay('quality', 'SE', '速度耐力', mains[variant % mains.length], 4.2, 'SE',
      '热身 1.5 km + 动态拉伸；主课按目标强度跑，恢复要足够；冷身 1 km。',
      '在速度不掉的前提下完成，最后一组应该和第一组一样快。', 560);
  }

  function specialEnduranceDay(eventKey, variant) {
    var mains;
    if (eventKey === '400') {
      mains = [
        '2 × 300 m @ 比赛节奏，组间 8 分钟',
        '2 × 350 m @ 比赛节奏，组间 10 分钟',
        '1 × 450 m @ 比赛节奏 + 1 × 200 m 放松跑'
      ];
    } else {
      mains = [
        '2 × 250 m @ 95%，组间 8 分钟',
        '3 × 200 m @ 95%，组间 6 分钟',
        '1 × 300 m @ 90%，充分恢复'
      ];
    }
    return makeDay('quality', 'SP', '专项耐力', mains[variant % mains.length], 4.6, 'SP',
      '热身 1.5 km + 动态拉伸 + 2×30 m 加速；主课强调节奏，不追求每组都 PB；冷身 1 km。',
      '400 m 的胜负在最后 100 m；专项耐力课就是为那里准备的。', 780);
  }

  function tempoDay() {
    return makeDay('easy', 'E', '节奏慢跑', '20–30 分钟轻松跑 + 4×20 秒加速跑', 5.0, 'E',
      '全程能说话；最后做 4×20 秒轻快加速，组间慢走。',
      '用少量有氧维持心肺与恢复能力，不制造额外疲劳。', 0);
  }

  function easyDay() {
    return makeDay('easy', 'E', '恢复跑', '20–30 分钟非常轻松跑', 3.5, 'E',
      '能完整说话，心率不用看表；结束后做髋、踝灵活性。',
      '让神经系统恢复，为下一节速度课储备。', 0);
  }

  function strengthDay() {
    return makeDay('strength', 'ST', '力量与爆发', '45 分钟：深蹲/硬拉/弓步 + 跳箱 + 核心', 0, null,
      '以动作质量为先：3 组 × 5 次大重量或 4 组 × 6 次跳箱；不做到力竭。',
      '短跑的力量在健身房和跑道上共同建立。', 0);
  }

  function mobilityDay() {
    return makeDay('easy', 'MOB', '灵活性恢复', '20 分钟髋/踝/胸椎灵活性 + 泡沫轴', 0, null,
      '不跑。重点解决髋屈肌、臀中肌与踝背屈。', '把紧张卸掉，速度才出得来。', 0);
  }

  function middleEasy(km) {
    return makeDay('easy', 'E', '轻松跑', km + ' km @ E', km, 'E',
      '全程 E 配速，能完整说话；结束后 4×20 秒加速跑。',
      '有氧底盘是 800 m 后程的底气。', 0);
  }

  function middleVO2(week) {
    var mains = [
      '5 × 600 m @ VO₂，组间 2 分钟慢跑',
      '4 × 800 m @ VO₂，组间 2.5 分钟慢跑',
      '6 × 400 m @ VO₂，组间 90 秒慢跑'
    ];
    var main = mains[week % mains.length];
    return makeDay('quality', 'VO2', 'VO₂ 间歇', main, 8.5, 'VO2',
      '热身 2 km + 动态拉伸 + 4×20 秒加速；' + main + '；冷身 1.5 km。',
      '把最大摄氧量推高，同时保持 800 m 需要的速度感。', 0);
  }

  function middleSE(week) {
    var mains = [
      '4 × 200 m @ 800 专项，组间 3 分钟慢跑',
      '3 × 300 m @ 800 专项，组间 4 分钟慢跑',
      '2 × 400 m @ 800 专项，组间 6 分钟慢跑'
    ];
    var main = mains[week % mains.length];
    return makeDay('quality', 'SE', '专项速度耐力', main, 7.5, 'SE',
      '热身 2 km + 动态拉伸；' + main + '；冷身 1.5 km。',
      '按比赛节奏重复，学会在乳酸上来后保持动作。', 0);
  }

  function middleTT(week) {
    return makeDay('quality', 'TT', '专项计时', '600 m 计时 + 2 × 200 m 放松跑', 7.0, 'SE',
      '热身 2 km + 3×30 m 加速；600 m 按目标 800 m 的前 600 m 节奏跑；充分恢复后冷身。',
      '用一次可控的计时确认比赛节奏，而不是每次都全力。', 0);
  }

  function middleTempo(week) {
    return makeDay('quality', 'T', '阈值跑', '3 × 5 分钟 @ T，组间 1 分钟慢跑', 7.5, 'T',
      '热身 1.5 km；3×5 分钟阈值，组间 1 分钟慢跑；冷身 1.5 km。',
      '提高乳酸清除能力，让 800 m 第二圈更从容。', 0);
  }

  function middleSpeed() {
    return makeDay('quality', 'SP', '速度与跑姿', '6 × 100 m 加速跑 + 4 × 30 m 起跑', 6.0, 'SP',
      '热身 1.5 km + 动态拉伸；100 m 逐步加速到 90%，走回恢复；冷身 1 km。',
      '保持绝对速度，不让 800 m 训练把速度磨掉。', 0);
  }

  function middleLong(km) {
    return makeDay('long', 'LR', '有氧长跑', km + ' km @ E', km, 'E',
      '全程 E 配速，最后 4×20 秒加速；每 20 分钟补水。',
      '扩大有氧底盘，让高强度课之间的恢复更快。', 0);
  }

  function middleStrength() {
    return makeDay('strength', 'ST', '力量与核心', '40 分钟：深蹲/单腿硬拉/弓步 + 核心', 0, null,
      '3 组 × 6 次，动作质量优先；不做力竭。',
      '下肢力量与核心稳定是 800 m 最后 200 m 的资本。', 0);
  }

  function sprintWeek(weekNumber, phase, cutback, opts, ranges, curveValue) {
    var days = opts.days;
    var eventKey = opts.race;
    var variant = weekNumber % 3;
    var qCount = 3;
    var schedule = new Array(7).fill(null);

    schedule[1] = accDay(variant);
    schedule[3] = maxVelocityDay(variant);
    schedule[5] = eventKey === '400' ? specialEnduranceDay(eventKey, variant) : speedEnduranceDay(eventKey, variant);

    if (days >= 4) schedule[6] = tempoDay();
    if (days >= 5) schedule[2] = easyDay();
    if (days >= 6) schedule[4] = strengthDay();
    if (days >= 7) schedule[0] = mobilityDay();

    for (var i = 0; i < 7; i++) {
      if (!schedule[i]) schedule[i] = restDay();
      schedule[i].day = i;
      schedule[i].dayName = DAY_NAMES[i];
    }

    var volume = schedule.reduce(function (sum, d) { return sum + (d.distanceKm || 0); }, 0);
    var rawLoad = schedule.reduce(function (sum, d) { return sum + (d.loadM || 0); }, 0);
    var targetLoad = Number(curveValue) || rawLoad;
    var factor = clamp(targetLoad / Math.max(1, rawLoad), 0.55, 1.45);
    schedule.forEach(function (d) {
      if (d.loadM) d.loadM = Math.round(d.loadM * factor);
    });
    var load = schedule.reduce(function (sum, d) { return sum + (d.loadM || 0); }, 0);
    var keys = [schedule[1].main, schedule[3].main, schedule[5].main];

    return {
      weekNumber: weekNumber,
      phaseKey: phase.key,
      phase: phase.name,
      phaseEn: phase.en,
      phaseColor: phase.color,
      cutback: cutback,
      taper: phase.key === 'taper',
      volumeKm: roundHalf(volume),
      chartValue: load,
      loadM: load,
      longRunKm: 0,
      qualityCount: qCount,
      keyLabels: keys,
      days: schedule,
      focus: '起跑 · 最大速度 · 速度耐力',
      note: weekNote(phase.key, cutback, opts, 'sprint')
    };
  }

  function middleWeek(weekNumber, phase, cutback, opts, ranges, curveValue) {
    var days = opts.days;
    var variant = weekNumber % 3;
    var schedule = new Array(7).fill(null);
    var taper = phase.key === 'taper';
    var km = curveValue || 18;

    schedule[1] = middleVO2(variant);
    schedule[3] = middleSE(variant);
    schedule[5] = phase.key === 'comp' ? middleTT(variant) : middleTempo(variant);
    schedule[6] = middleLong(Math.max(8, Math.round(km * 0.26)));

    if (days >= 4) schedule[0] = middleEasy(6);
    if (days >= 5) schedule[2] = middleEasy(5);
    if (days >= 6) schedule[4] = middleStrength();
    if (days >= 7) schedule[4] = middleSpeed();

    for (var i = 0; i < 7; i++) {
      if (!schedule[i]) schedule[i] = restDay();
      schedule[i].day = i;
      schedule[i].dayName = DAY_NAMES[i];
    }

    var nonLong = schedule.reduce(function (sum, d) { return sum + (d.distanceKm || 0); }, 0) - schedule[6].distanceKm;
    var lr = clamp(km - nonLong, 6, 16);
    schedule[6].distanceKm = roundHalf(lr);
    schedule[6].main = schedule[6].distanceKm + ' km @ E';

    var volume = schedule.reduce(function (sum, d) { return sum + (d.distanceKm || 0); }, 0);
    return {
      weekNumber: weekNumber,
      phaseKey: phase.key,
      phase: phase.name,
      phaseEn: phase.en,
      phaseColor: phase.color,
      cutback: cutback,
      taper: taper,
      volumeKm: roundHalf(volume),
      chartValue: roundHalf(volume),
      longRunKm: schedule[6].distanceKm,
      qualityCount: 3,
      keyLabels: [schedule[1].main, schedule[3].main, schedule[5].main],
      days: schedule,
      focus: '速度 · 专项耐力 · 有氧',
      note: weekNote(phase.key, cutback, opts, 'middle')
    };
  }

  function weekNote(phase, cutback, opts, family) {
    if (cutback) return '减量周：训练量下调约 20%，速度课保留质量，但不要加组。';
    if (phase === 'taper') return '减量周：组数减少、恢复拉长，把最好的状态留到比赛日。';
    if (phase === 'comp') return '赛前期：开始把单次课接到比赛节奏上，质量优先于数量。';
    if (family === 'sprint') {
      return '速度课之间必须隔开。热身充分、恢复完整，动作变紧就结束这一组。';
    }
    return '强化期：有氧跑只负责恢复，专项课才是重点。睡眠不足时宁可减一组。';
  }

  function raceWeek(weekNumber, opts) {
    var ev = opts.ev;
    var sprint = ev.family === 'sprint';
    var schedule = new Array(7).fill(null);

    if (sprint) {
      schedule[1] = makeDay('easy', 'A', '赛前激活', '3 × 30 m 起跑 + 2 × 60 m 加速', 2.8, 'A',
        '热身充分，只做少量高质量加速；不要追求疲劳。', '唤醒神经系统，保留腿部弹性。', 120);
      schedule[3] = makeDay('easy', 'V', '短加速', '2 × 60 m 行进间 + 4 × 20 m 起跑', 3.0, 'V',
        '全速但放松，组间充分休息；结束后早点睡。', '保持速度感，不消耗糖原。', 140);
      schedule[5] = makeDay('easy', 'E', '赛前唤醒', '10 分钟慢跑 + 3 × 20 m 加速', 2.2, 'E',
        '非常轻松；检查钉鞋、号码布与起跑器设置。', '把身体叫醒，不制造疲劳。', 60);
    } else {
      schedule[1] = makeDay('easy', 'E', '赛前激活', '5 km @ E + 4 × 20 秒加速', 5, 'E',
        '轻松跑，最后做几组轻快加速。', '保持节奏感。', 0);
      schedule[3] = makeDay('easy', 'SE', '专项唤醒', '4 km @ E + 2 × 200 m @ 800 节奏', 4.5, 'SE',
        '200 m 按比赛节奏，但不全力。', '确认比赛配速。', 0);
      schedule[5] = makeDay('easy', 'E', '赛前唤醒', '3 km @ E + 3 × 20 秒加速', 3, 'E',
        '非常轻松，早点休息。', '保留状态。', 0);
    }

    schedule[6] = makeDay('race', 'RACE', '比赛日', ev.label, ev.meters / 1000, 'RACE',
      sprint ? '按比赛策略执行：起跑果断，途中跑放松，最后 20 m 保持频率。' : '按比赛策略执行：前 200 m 控制，第二圈逐步提速。',
      '把训练兑现成成绩。', 0);

    for (var i = 0; i < 7; i++) {
      if (!schedule[i]) schedule[i] = restDay();
      schedule[i].day = i;
      schedule[i].dayName = DAY_NAMES[i];
    }

    var volume = schedule.reduce(function (sum, d) { return sum + (d.distanceKm || 0); }, 0);
    var load = sprint ? 320 : 0;
    return {
      weekNumber: weekNumber,
      phaseKey: 'race',
      phase: '比赛周',
      phaseEn: 'RACE',
      phaseColor: '#D7FF3F',
      cutback: false,
      taper: true,
      raceWeek: true,
      volumeKm: roundHalf(volume),
      chartValue: sprint ? load : roundHalf(volume),
      longRunKm: 0,
      qualityCount: 0,
      keyLabels: ['比赛日 ' + ev.label],
      days: schedule,
      focus: '比赛周 · 激活与执行',
      note: '比赛周：只做短而轻的激活。把状态留到比赛日，不要用训练量证明自己。'
    };
  }

  function generate(opts) {
    opts = Object.assign({
      race: '100',
      weeks: 12,
      days: 4,
      currentTimeSec: null,
      goalTimeSec: null,
      startDate: null
    }, opts || {});

    var ev = EVENTS[opts.race] || EVENTS['100'];
    var weeks = clamp(Math.round(opts.weeks || 12), 8, 24);
    var days = clamp(Math.round(opts.days || 4), 3, 7);
    var current = Number(opts.currentTimeSec);
    if (!isFinite(current) || current <= 0) current = ev.defaultTime;
    current = clamp(current, ev.minTime, ev.maxTime);
    var goal = Number(opts.goalTimeSec);
    if (!isFinite(goal) || goal <= 0) goal = null;
    if (goal) goal = clamp(goal, ev.minTime - 0.5, ev.maxTime);

    var start = mondayOf(opts.startDate ? parseDate(opts.startDate) : new Date());
    var ranges = buildPhases(weeks);
    var curve = buildLoadCurve(weeks, ev, ranges, days);
    var list = [];
    var totalKm = 0;
    var totalLoad = 0;
    var peakKm = 0;
    var peakLoad = 0;
    var longest = 0;

    for (var i = 0; i < weeks; i++) {
      var n = i + 1;
      var phase = phaseForWeek(n, ranges);
      var isRace = n === weeks;
      var week = isRace
        ? raceWeek(n, { ev: ev, days: days })
        : (ev.family === 'sprint'
          ? sprintWeek(n, phase, curve[i].cutback, { days: days, race: opts.race }, ranges, curve[i].value)
          : middleWeek(n, phase, curve[i].cutback, { days: days, race: opts.race }, ranges, curve[i].value));

      week.startDate = toISO(addDays(start, i * 7));
      week.endDate = toISO(addDays(start, i * 7 + 6));
      week.dateLabel = shortDate(addDays(start, i * 7)) + ' – ' + shortDate(addDays(start, i * 7 + 6));
      list.push(week);
      totalKm += week.volumeKm || 0;
      totalLoad += week.chartValue || 0;
      peakKm = Math.max(peakKm, week.volumeKm || 0);
      peakLoad = Math.max(peakLoad, week.chartValue || 0);
      longest = Math.max(longest, week.longRunKm || 0);
    }

    var raceDate = addDays(start, weeks * 7 - 1);
    var sprint = ev.family === 'sprint';
    var paceSet = sprint ? sprintPaces() : middlePaces(current);
    var summary = {
      startValue: sprint ? curve[0].value : Math.round(totalKm / weeks),
      peakValue: sprint ? peakLoad : peakKm,
      totalValue: sprint ? totalLoad : Math.round(totalKm),
      qualitySessions: list.reduce(function (sum, w) { return sum + w.qualityCount; }, 0),
      startKm: Math.round(totalKm / weeks),
      peakKm: peakKm,
      totalKm: Math.round(totalKm),
      longestRunKm: longest
    };

    return {
      meta: {
        race: ev.key,
        raceLabel: ev.label,
        raceMeters: ev.meters,
        family: ev.family,
        track: true,
        weeks: weeks,
        days: days,
        vdot: null,
        currentTimeSec: current,
        currentTimeLabel: formatLap(current),
        predictedTimeSec: current,
        predictedLabel: formatLap(current),
        goalTimeSec: goal,
        goalTimeLabel: goal ? formatLap(goal) : null,
        startDate: toISO(start),
        startLabel: shortDate(start),
        raceDate: toISO(raceDate),
        raceDateLabel: shortDate(raceDate),
        chartUnit: sprint ? 'm' : 'km',
        chartLabel: sprint ? '高强度跑量' : '周跑量'
      },
      paces: paceSet,
      equivalents: [],
      phases: ranges,
      weeks: list,
      summary: summary
    };
  }

  global.TRACK = {
    EVENTS: EVENTS,
    isTrack: function (race) { return !!EVENTS[race]; },
    generate: generate,
    formatLap: formatLap
  };
})(typeof window !== 'undefined' ? window : globalThis);