/* ============================================================
   Plan builder — Daniels-style race plans
   Requires assets/vdot.js to be loaded first.
   ============================================================ */
(function (global) {
  'use strict';

  var V = global.VDOT;
  var DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  var PHASE_META = {
    base:    { name: '基础期', en: 'BASE',    color: '#6C8CFF' },
    quality: { name: '强化期', en: 'QUALITY', color: '#E7A33E' },
    peak:    { name: '赛前期', en: 'PEAK',    color: '#E2603F' },
    taper:   { name: '减量期', en: 'TAPER',   color: '#3FA97B' }
  };

  var RACE_LABEL = {
    '100': '100 米', '200': '200 米', '400': '400 米', '800': '800 米',
    '1500': '1500 米', '3K': '3000 米',
    '5K': '5 公里', '10K': '10 公里', 'HM': '半程马拉松', 'M': '马拉松'
  };
  var RACE_CAP = { '1500': 52, '3K': 62, '5K': 90, '10K': 100, 'HM': 115, 'M': 140 };
  var LONG_CAP = { '1500': 11, '3K': 13, '5K': 16, '10K': 18, 'HM': 22, 'M': 32 };
  var LONG_MIN = { '1500': 5, '3K': 6, '5K': 7, '10K': 8, 'HM': 10, 'M': 12 };
  var VOL_FLOOR = { '1500': 18, '3K': 22, '5K': 24, '10K': 32, 'HM': 44, 'M': 54 };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function roundHalf(value) {
    return Math.round(value * 2) / 2;
  }

  function roundKm(value) {
    return Math.max(0, Math.round(value));
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function parseDate(iso) {
    var parts = String(iso || '').split('-').map(Number);
    return new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
  }

  function toISO(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function addDays(date, days) {
    var copy = new Date(date.getTime());
    copy.setDate(copy.getDate() + days);
    return copy;
  }

  function formatShortDate(date) {
    return (date.getMonth() + 1) + '月' + date.getDate() + '日';
  }

  /* Monday of the week containing the supplied date. */
  function mondayOf(date) {
    var day = date.getDay(); // 0 Sun .. 1 Mon
    var diff = day === 0 ? -6 : 1 - day;
    return addDays(date, diff);
  }

  function buildPhaseRanges(weeks, race) {
    var taper = race === 'M' ? (weeks >= 16 ? 3 : 2) : 2;
    if (weeks <= 8) taper = 1;
    if (weeks <= 9 && race !== 'M') taper = 1;

    var build = weeks - taper;
    var base = Math.max(2, Math.round(build * 0.28));
    var quality = Math.max(2, Math.round(build * 0.42));
    var peak = build - base - quality;
    if (peak < 1) {
      quality += peak - 1;
      peak = 1;
    }
    if (quality < 1) {
      base += quality - 1;
      quality = 1;
    }
    if (base < 1) base = 1;

    var ranges = [];
    var cursor = 1;
    [
      ['base', base],
      ['quality', quality],
      ['peak', peak],
      ['taper', taper]
    ].forEach(function (item) {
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

  function phaseForWeek(weekNumber, ranges) {
    for (var i = 0; i < ranges.length; i++) {
      if (weekNumber >= ranges[i].startWeek && weekNumber <= ranges[i].endWeek) {
        return ranges[i];
      }
    }
    return ranges[ranges.length - 1];
  }

  function buildVolumeCurve(opts, ranges) {
    var weeks = opts.weeks;
    var days = opts.days;
    var race = opts.race;
    var start = Math.max(Number(opts.currentKm) || 0, days * 3, 9);
    start = Math.min(start, 170);

    var factor = race === 'M' ? 1.45 : race === 'HM' ? 1.4 :
      race === '5K' ? 1.3 : race === '3K' ? 1.26 : race === '1500' ? 1.2 : 1.3;
    var floor = VOL_FLOOR[race] * (0.55 + 0.09 * days);
    var peak = Math.max(start * factor, Math.min(floor, start * 1.55));
    peak = Math.max(peak, start);
    peak = Math.min(peak, start * 1.7 + 6);
    peak = Math.min(peak, RACE_CAP[race]);
    peak = Math.max(peak, start);
    peak = Math.round(peak);

    var taper = ranges[ranges.length - 1].weeks;
    var buildWeeks = weeks - taper;
    var volumes = [];
    var i;

    for (i = 0; i < buildWeeks; i++) {
      var t = buildWeeks <= 1 ? 1 : i / (buildWeeks - 1);
      var vol = start + (peak - start) * Math.pow(t, 0.88);
      var isCutback = i > 0 && (i + 1) % 4 === 0 && i < buildWeeks - 1;
      if (isCutback) vol *= 0.8;
      volumes.push({
        target: Math.max(9, Math.round(vol)),
        cutback: isCutback
      });
    }

    var taperFactors = taper === 3 ? [0.8, 0.62, 0.45] : taper === 2 ? [0.75, 0.5] : [0.6];
    for (i = 0; i < taper; i++) {
      var factorT = taperFactors[i] || 0.45;
      volumes.push({
        target: Math.max(Math.round(race === 'M' ? 30 : 18), Math.round(peak * factorT)),
        cutback: false
      });
    }

    /* The race week is driven by the race itself, not a target volume. */
    volumes[volumes.length - 1].target = Math.max(
      volumes[volumes.length - 1].target,
      Math.round(V.RACES[race].meters / 1000 + 12)
    );

    return { start: start, peak: peak, volumes: volumes };
  }

  function qualityCount(days, vol, phase) {
    if (days <= 3) return 1;
    if (vol < 28) return 1;
    if (days === 4) return 1;
    if (days >= 5 && vol < 32) return 1;
    if (phase === 'base' && vol < 34) return 1;
    return 2;
  }

  function qualityTypes(race, phase, taper) {
    if (race === '1500' || race === '3K' || race === '5K' || race === '10K') {
      if (taper) return ['T', 'R'];
      if (phase === 'base') return ['T', 'R'];
      if (phase === 'peak') return (race === '5K' || race === '1500') ? ['I', 'R'] : ['I', 'T'];
      return ['I', 'T'];
    }
    if (taper) return ['T', 'M'];
    if (phase === 'base') return ['T', 'R'];
    return ['T', 'M'];
  }

  function qualityDistanceBudget(vol, code) {
    var compact = vol < 32;
    if (code === 'T') return clamp(vol * 0.10, compact ? 2.4 : 3.6, 12);
    if (code === 'I') return clamp(vol * 0.08, compact ? 2 : 3.2, 8);
    if (code === 'R') return clamp(vol * 0.04, 1.2, 3.2);
    if (code === 'M') return clamp(vol * 0.16, 5, 16);
    return 0;
  }

  function makeT(vol, vdot, taper) {
    var compact = vol < 32;
    var wu = compact ? 1.5 : 2.5;
    var cd = compact ? 1 : 2;
    var target = qualityDistanceBudget(vol, 'T');
    var paceMin = V.trainingPaces(vdot).T.pace / 60;
    var title, main, mainKm, recKm, note;

    if (taper) {
      var repsT = vol < 32 ? 2 : 3;
      mainKm = repsT * 1;
      recKm = repsT * 0.18;
      title = '短节奏跑';
      main = repsT + ' × 1 km @ T';
      note = '热身 ' + wu + ' km + 动态拉伸；' + main + '，每组间 60 秒慢跑；冷身 ' + cd + ' km。';
    } else if (target < 4.8) {
      var minutes = clamp(Math.round((target * paceMin) / 5) * 5, 15, 35);
      mainKm = minutes / paceMin;
      recKm = 0;
      title = '节奏跑';
      main = minutes + ' 分钟 @ T';
      note = '热身 ' + wu + ' km + 动态拉伸；连续 ' + minutes + ' 分钟 T 配速；冷身 ' + cd + ' km。';
    } else {
      var reps, repKm;
      if (target < 6.4) { reps = 3; repKm = 1.6; }
      else if (target < 8) { reps = 4; repKm = 1.6; }
      else if (target < 9.5) { reps = 4; repKm = 2; }
      else { reps = 5; repKm = 2; }
      mainKm = reps * repKm;
      recKm = reps * 0.2;
      title = '巡航间歇';
      main = reps + ' × ' + repKm + ' km @ T';
      note = '热身 ' + wu + ' km + 动态拉伸；' + main + '，每组间 60–90 秒慢跑；冷身 ' + cd + ' km。';
    }

    return {
      kind: 'quality',
      code: 'T',
      title: title,
      main: main,
      distanceKm: roundHalf(wu + mainKm + recKm + cd),
      paceKey: 'T',
      detail: note,
      purpose: '抬高乳酸阈值，让目标配速变得更“便宜”。'
    };
  }

  function makeI(vol, vdot, taper) {
    var ultra = vol < 24;
    var compact = vol < 34;
    var wu = ultra ? 1.5 : compact ? 2 : 3;
    var cd = ultra ? 1 : compact ? 1 : 2;
    var target = qualityDistanceBudget(vol, 'I');
    if (taper) target = Math.min(target, 3.2);

    var reps, repKm, recKmEach;
    if (ultra) { reps = 3; repKm = 0.8; recKmEach = 0.3; }
    else if (taper) { reps = 4; repKm = 0.8; recKmEach = 0.3; }
    else if (target <= 3.2) { reps = 4; repKm = 0.8; recKmEach = 0.3; }
    else if (target <= 4) { reps = 5; repKm = 0.8; recKmEach = 0.3; }
    else if (target <= 5) { reps = 5; repKm = 1; recKmEach = 0.4; }
    else if (target <= 6) { reps = 6; repKm = 1; recKmEach = 0.4; }
    else if (target <= 7) { reps = 7; repKm = 1; recKmEach = 0.4; }
    else { reps = 8; repKm = 1; recKmEach = 0.4; }

    var mainKm = reps * repKm;
    var recKm = reps * recKmEach;
    var title = taper ? '短间歇' : '间歇跑';
    var main = reps + ' × ' + (repKm === 1 ? '1000 m' : '800 m') + ' @ I';
    var restText = repKm === 1 ? '3 分钟慢跑' : '2.5 分钟慢跑';

    return {
      kind: 'quality',
      code: 'I',
      title: title,
      main: main,
      distanceKm: roundHalf(wu + mainKm + recKm + cd),
      paceKey: 'I',
      detail: '热身 ' + wu + ' km + 4×20 秒加速跑；' + main + '，每组间 ' + restText +
        '；冷身 ' + cd + ' km。',
      purpose: '把最大摄氧量往上推，同时练到比赛节奏。'
    };
  }

  function makeR(vol, vdot, taper) {
    var compact = vol < 40;
    var wu = compact ? 1.5 : 2;
    var cd = compact ? 1 : 1.5;
    var target = qualityDistanceBudget(vol, 'R');
    if (taper) target = Math.min(target, 0.8);

    var reps, repM, repKm, recKmEach;
    if (taper) { reps = 4; repM = 200; }
    else if (compact) { reps = 6; repM = 200; }
    else if (target <= 1.6) { reps = 8; repM = 200; }
    else if (target <= 2.4) { reps = 10; repM = 200; }
    else if (target <= 3.2) { reps = 6; repM = 400; }
    else { reps = 8; repM = 400; }
    repKm = repM / 1000;
    recKmEach = repKm; // equal-distance jog recovery
    var mainKm = reps * repKm;
    var recKm = reps * recKmEach;

    return {
      kind: 'quality',
      code: 'R',
      title: taper ? '短重复跑' : '重复跑',
      main: reps + ' × ' + repM + ' m @ R',
      distanceKm: roundHalf(wu + mainKm + recKm + cd),
      paceKey: 'R',
      detail: '热身 ' + wu + ' km + 动态拉伸；' + reps + ' × ' + repM + ' m @ R，' +
        '每组间 ' + repM + ' m 慢跑恢复；冷身 ' + cd + ' km。',
      purpose: '改善步频、触地时间与神经肌肉协调，不制造大量乳酸。'
    };
  }

  function makeM(vol, vdot, race, taper) {
    var cap = race === 'HM' ? 12 : 16;
    var target = clamp(vol * 0.16, 5, cap);
    if (taper) target = Math.min(target, 6);
    target = roundHalf(target);

    return {
      kind: 'quality',
      code: 'M',
      title: taper ? '短马拉松配速跑' : '马拉松配速跑',
      main: target + ' km @ M',
      distanceKm: roundHalf(target + 4),
      paceKey: 'M',
      detail: '2 km E 热身；连续 ' + target + ' km @ M；2 km E 冷身。' +
        ' 把注意力放在呼吸稳定、补给节奏和动作放松上。',
      purpose: '让身体记住比赛配速，练习脂肪供能与补给。'
    };
  }

  function makeQuality(code, vol, vdot, race, taper) {
    if (code === 'T') return makeT(vol, vdot, taper);
    if (code === 'I') return makeI(vol, vdot, taper);
    if (code === 'R') return makeR(vol, vdot, taper);
    return makeM(vol, vdot, race, taper);
  }

  function longRun(vol, vdot, race, phase, taper, days, weekNumber, weeks, cutback, startVol) {
    var min = LONG_MIN[race];
    var cap = LONG_CAP[race];
    var floors = { '1500': 5, '3K': 6, '5K': 7, '10K': 8, 'HM': 10, 'M': 12 };
    var startRatios = { '1500': 0.16, '3K': 0.18, '5K': 0.22, '10K': 0.24, 'HM': 0.24, 'M': 0.28 };
    var startLr = Math.max(floors[race], (startVol || vol) * startRatios[race]);
    var progress = weeks <= 1 ? 1 : (weekNumber - 1) / (weeks - 1);
    var lr = startLr + (cap - startLr) * Math.pow(progress, 0.9);
    var ratioCap = race === 'M' ? 0.45 : race === 'HM' ? 0.4 : (race === '1500' || race === '3K') ? 0.34 : 0.38;
    lr = Math.min(lr, Math.max(min, vol * ratioCap));
    if (cutback) lr *= 0.85;
    if (taper) {
      var weeksLeft = Math.max(1, weeks - weekNumber);
      lr = Math.min(lr, race === 'M' ? 24 : race === 'HM' ? 16 : 12);
      lr *= weeksLeft >= 2 ? 0.9 : 0.65;
    }
    lr = roundHalf(clamp(lr, 5, cap));

    var mKm = 0;
    var useMPace = false;
    if (!taper) {
      if (race === 'M' && (phase === 'quality' || phase === 'peak') && lr >= 18) {
        var share = phase === 'peak' ? 0.55 : 0.34;
        mKm = clamp(lr * share, phase === 'peak' ? 10 : 6, phase === 'peak' ? 16 : 10);
        useMPace = true;
      } else if (race === 'HM' && phase === 'peak' && lr >= 16 && weekNumber % 2 === 0) {
        mKm = clamp(lr * 0.34, 5, 8);
        useMPace = true;
      } else if (race === 'HM' && phase === 'quality' && lr >= 16 && weekNumber % 3 === 0) {
        mKm = 5;
        useMPace = true;
      }
    }

    if (mKm > 0) {
      mKm = roundHalf(Math.min(mKm, lr - 6));
      var eKm = roundHalf(lr - mKm);
      var firstE = roundHalf(eKm * 0.6);
      var lastE = roundHalf(eKm - firstE);
      return {
        kind: 'long',
        code: 'LR',
        title: '长距离 + M 配速',
        main: lr + ' km（含 ' + mKm + ' km @ M）',
        distanceKm: lr,
        paceKey: 'E',
        mKm: mKm,
        detail: firstE + ' km E + ' + mKm + ' km @ M + ' + lastE + ' km E。' +
          ' M 段模拟比赛节奏，其余保持轻松；每 20 分钟补水。',
        purpose: '把有氧耐力与比赛配速接在一起，这是马拉松专项的核心课。'
      };
    }

    return {
      kind: 'long',
      code: 'LR',
      title: '长距离跑',
      main: lr + ' km @ E',
      distanceKm: lr,
      paceKey: 'E',
      detail: '全程 E 配速，保持可以完整说话的强度；每 20 分钟补水。' +
        (race === '5K' || race === '10K' ? ' 最后 4×20 秒加速跑，唤醒腿部。' : ''),
      purpose: '扩大有氧底盘，提高长时间供能与抗疲劳能力。'
    };
  }

  function makeEasy(distance, opts) {
    var recovery = distance <= 6;
    return {
      kind: 'easy',
      code: 'E',
      title: recovery ? '恢复跑' : '轻松跑',
      main: distance + ' km @ E',
      distanceKm: distance,
      paceKey: 'E',
      detail: recovery
        ? 'E 配速慢跑，重点是把腿“跑开”，不追速度；结束后做 5 分钟拉伸。'
        : 'E 配速，能完整说话；结束后加 4×20 秒轻快加速跑（可选），再做拉伸。',
      purpose: recovery ? '促进恢复，为下一节质量课储备。' : '积累有氧里程，巩固跑步经济性。'
    };
  }

  function restDay() {
    return {
      kind: 'rest',
      code: 'REST',
      title: '休息',
      main: '完全休息或 20–30 分钟拉伸',
      distanceKm: 0,
      paceKey: null,
      detail: '不跑。可做髋、踝灵活性训练与泡沫轴放松。',
      purpose: '适应发生在恢复里，不是训练里。'
    };
  }

  function easyDayIndices(days, qCount) {
    var all;
    if (days === 3) all = [3];
    else if (days === 4) all = [3, 5];
    else if (days === 5) all = [0, 3, 5];
    else if (days === 6) all = [0, 2, 3, 5];
    else all = [0, 2, 3, 4, 5];
    if (qCount >= 2) {
      return all.filter(function (d) { return d !== 3; });
    }
    return all;
  }

  function allocateEasy(total, count) {
    if (count <= 0) return [];
    var min = 2.5;
    if (total < count * min) total = count * min;
    var each = total / count;
    var values = [];
    var sum = 0;
    for (var i = 0; i < count; i++) {
      var value = roundHalf(each);
      if (value < min) value = min;
      values.push(value);
      sum += value;
    }
    var diff = roundHalf(total - sum);
    values[values.length - 1] = roundHalf(Math.max(min, values[values.length - 1] + diff));
    return values;
  }

  function buildStandardWeek(weekNumber, targetVol, phase, cutback, opts, ranges) {
    var race = opts.race;
    var days = opts.days;
    var vdot = opts.vdot;
    var taper = phase === 'taper';
    var qCount = qualityCount(days, targetVol, phase);

    var types = qualityTypes(race, phase, taper);
    if (qCount === 1 && phase === 'base' && (race === '1500' || race === '3K' || race === '5K' || race === '10K') && weekNumber % 3 === 0) {
      types = ['R'];
    } else if (qCount === 1 && types.length > 1) {
      if (phase === 'quality' || phase === 'peak') {
        types = (race === '1500' || race === '3K' || race === '5K' || race === '10K') ? ['I'] : ['M'];
      } else {
        types = ['T'];
      }
    } else {
      types = types.slice(0, qCount);
    }
    var qualities = types.map(function (type) {
      return makeQuality(type, targetVol, vdot, race, taper);
    });

    var lr = longRun(targetVol, vdot, race, phase, taper, days, weekNumber, opts.weeks, cutback, opts.currentKm);
    var fixed = qualities.reduce(function (sum, q) { return sum + q.distanceKm; }, 0) + lr.distanceKm;
    var easyDays = easyDayIndices(days, qCount);
    var easyCount = easyDays.length;
    var easyTotal = targetVol - fixed;

    /* If the week is too tight, trim the long run first, then quality volume. */
    if (easyTotal < easyCount * 2.5 && !taper) {
      var deficit = easyCount * 2.5 - easyTotal;
      var lrMin = Math.max(5, LONG_MIN[race] - 1);
      var lrTrim = Math.min(deficit, Math.max(0, lr.distanceKm - lrMin));
      if (lrTrim > 0) {
        lr.distanceKm = roundHalf(lr.distanceKm - lrTrim);
        lr.main = lr.distanceKm + ' km @ E';
        if (lr.mKm) lr.main = lr.distanceKm + ' km（含 ' + lr.mKm + ' km @ M）';
        deficit -= lrTrim;
        fixed -= lrTrim;
        easyTotal += lrTrim;
      }
      if (deficit > 0) {
        var scale = Math.max(0.72, 1 - deficit / Math.max(1, fixed));
        qualities.forEach(function (q) {
          q.distanceKm = roundHalf(Math.max(5, q.distanceKm * scale));
        });
        fixed = qualities.reduce(function (sum, q) { return sum + q.distanceKm; }, 0) + lr.distanceKm;
        easyTotal = targetVol - fixed;
      }
    }

    var easyValues = allocateEasy(easyTotal, easyCount);
    var schedule = new Array(7).fill(null);
    var qualityDays = [1, 3];
    qualities.forEach(function (q, idx) {
      schedule[qualityDays[idx]] = q;
    });
    easyDays.forEach(function (day, idx) {
      schedule[day] = makeEasy(easyValues[idx], opts);
    });
    schedule[6] = lr;

    for (var d = 0; d < 7; d++) {
      if (!schedule[d]) schedule[d] = restDay();
      schedule[d].day = d;
      schedule[d].dayName = DAY_NAMES[d];
    }

    var keyLabels = qualities.map(function (q) { return q.main.split(' @ ')[0]; });
    keyLabels.push('长距离 ' + lr.distanceKm + ' km');

    var volume = schedule.reduce(function (sum, s) { return sum + (s.distanceKm || 0); }, 0);
    return {
      weekNumber: weekNumber,
      phaseKey: phase,
      phase: PHASE_META[phase].name,
      phaseEn: PHASE_META[phase].en,
      phaseColor: PHASE_META[phase].color,
      cutback: cutback,
      taper: taper,
      volumeKm: roundHalf(volume),
      longRunKm: lr.distanceKm,
      qualityCount: qualities.length,
      keyLabels: keyLabels,
      days: schedule,
      focus: weekFocus(qualities, phase),
      note: weekNote(phase, cutback, weekNumber, opts, ranges)
    };
  }

  function weekFocus(qualities, phase) {
    var labels = qualities.map(function (q) {
      if (q.code === 'T') return 'T 节奏';
      if (q.code === 'I') return 'I 间歇';
      if (q.code === 'R') return 'R 速度';
      return 'M 配速';
    });
    if (phase === 'taper') return '减量 + ' + labels.join(' + ');
    return labels.join(' + ') + ' · 长距离';
  }

  function weekNote(phase, cutback, weekNumber, opts, ranges) {
    if (weekNumber === 1) {
      return '第一周不追跑量，先把动作、呼吸和配速感找回来。所有 E 跑都应该轻到能完整说话。';
    }
    if (cutback) {
      return '减量周：周跑量主动下调约 20%，让身体吸收前几周的训练。强度课保留，但不要加码。';
    }
    if (phase === 'taper') {
      return '减量周：跑量下降，但保留短距离比赛配速刺激。不要用“多跑一点”来缓解紧张。';
    }
    if (phase === 'peak') {
      return opts.race === 'M'
        ? '专项期：长距离里的 M 配速段是本周核心。轻松跑只负责恢复，不要偷偷加速。'
        : '专项期：质量优先于跑量。每组配速要稳，最后 1–2 组仍能保持动作不变形。';
    }
    if (phase === 'quality') {
      return '强化期：两节质量课之间至少隔一天轻松跑。若睡眠不足或腿部沉重，把质量课换成 E 跑。';
    }
    return '基础期：先把周跑量稳稳接住，再加入短促的 R 配速刺激。不要连续两天上强度。';
  }

  function buildRaceWeek(weekNumber, opts) {
    var raceM = V.RACES[opts.race].meters;
    var raceKm = Math.round(raceM / 100) / 10;
    var schedule = new Array(7).fill(null);

    var shortRace = opts.race === '1500' || opts.race === '3K' || opts.race === '5K' || opts.race === '10K';
    var d1 = shortRace ? 4 : 6;
    var d2 = shortRace ? 3 : 4;
    var d3 = shortRace ? 2 : 3;
    schedule[1] = {
      kind: 'easy', code: 'E', title: '激活跑', main: d1 + ' km @ E + 4×20 秒加速跑',
      distanceKm: d1, paceKey: 'E',
      detail: '轻松跑 ' + d1 + ' km，最后做 4×20 秒轻快加速跑，组间慢走恢复。',
      purpose: '保持腿部活跃，不制造疲劳。'
    };
    schedule[3] = {
      kind: 'easy', code: 'E', title: '轻松跑', main: d2 + ' km @ E + 4×20 秒加速跑',
      distanceKm: d2, paceKey: 'E',
      detail: d2 + ' km 非常轻松，结束后 4×20 秒加速跑。',
      purpose: '赛前保持节奏感。'
    };
    schedule[5] = {
      kind: 'easy', code: 'E', title: '赛前唤醒', main: d3 + ' km @ E + 4×20 秒加速跑',
      distanceKm: d3, paceKey: 'E',
      detail: d3 + ' km 轻松跑，加 4×20 秒加速跑；早点睡，准备好比赛装备。',
      purpose: '唤醒神经系统，不消耗糖原。'
    };
    schedule[6] = {
      kind: 'race', code: 'RACE', title: '比赛日',
      main: RACE_LABEL[opts.race] + ' ' + raceKm + ' km',
      distanceKm: raceKm, paceKey: 'RACE',
      detail: '按比赛策略执行：前 1–2 km 保守 3–5 秒/km，中段稳定，最后再提速。',
      purpose: '把训练兑现成成绩。'
    };

    for (var d = 0; d < 7; d++) {
      if (!schedule[d]) schedule[d] = restDay();
      schedule[d].day = d;
      schedule[d].dayName = DAY_NAMES[d];
    }

    var volume = schedule.reduce(function (sum, s) { return sum + (s.distanceKm || 0); }, 0);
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
      longRunKm: 0,
      qualityCount: 0,
      keyLabels: ['比赛日 ' + raceKm + ' km'],
      days: schedule,
      focus: '比赛周 · 激活与执行',
      note: '比赛周：只做短而轻的激活。把状态留到比赛日，不要用训练量证明自己。'
    };
  }

  function generatePlan(opts) {
    if (global.TRACK && global.TRACK.isTrack(opts && opts.race)) {
      return global.TRACK.generate(opts);
    }
    opts = Object.assign({
      race: 'HM',
      weeks: 14,
      days: 5,
      currentKm: 35,
      vdot: 45,
      goalTimeSec: null,
      startDate: null
    }, opts || {});

    opts.weeks = clamp(Math.round(opts.weeks || 14), 8, 24);
    opts.days = clamp(Math.round(opts.days || 5), 3, 7);
    opts.vdot = clamp(Number(opts.vdot) || 40, 20, 85);
    opts.currentKm = clamp(Number(opts.currentKm) || 0, 0, 180);

    var start = mondayOf(opts.startDate ? parseDate(opts.startDate) : new Date());
    var ranges = buildPhaseRanges(opts.weeks, opts.race);
    var volume = buildVolumeCurve(opts, ranges);
    var weeks = [];
    var totalKm = 0;
    var longest = 0;

    for (var i = 0; i < opts.weeks; i++) {
      var weekNumber = i + 1;
      var phase = phaseForWeek(weekNumber, ranges);
      var isRaceWeek = weekNumber === opts.weeks;
      var week;

      if (isRaceWeek) {
        week = buildRaceWeek(weekNumber, opts);
      } else {
        week = buildStandardWeek(
          weekNumber,
          volume.volumes[i].target,
          phase.key,
          volume.volumes[i].cutback,
          opts,
          ranges
        );
      }

      week.startDate = toISO(addDays(start, i * 7));
      week.endDate = toISO(addDays(start, i * 7 + 6));
      week.dateLabel = formatShortDate(addDays(start, i * 7)) + ' – ' +
        formatShortDate(addDays(start, i * 7 + 6));
      weeks.push(week);
      totalKm += week.volumeKm;
      longest = Math.max(longest, week.longRunKm || 0);
    }

    var raceDate = addDays(start, opts.weeks * 7 - 1);
    var paces = V.trainingPaces(opts.vdot);
    var predictedTime = V.predictTime(opts.vdot, V.RACES[opts.race].meters);

    return {
      meta: {
        race: opts.race,
        raceLabel: RACE_LABEL[opts.race],
        raceMeters: V.RACES[opts.race].meters,
        family: 'distance',
        track: false,
        chartUnit: 'km',
        chartLabel: '周跑量',
        weeks: opts.weeks,
        days: opts.days,
        vdot: opts.vdot,
        currentKm: opts.currentKm,
        startDate: toISO(start),
        startLabel: formatShortDate(start),
        raceDate: toISO(raceDate),
        raceDateLabel: formatShortDate(raceDate),
        goalTimeSec: opts.goalTimeSec || null,
        goalVdot: opts.goalTimeSec ? V.vdotFromRace(V.RACES[opts.race].meters, opts.goalTimeSec) : null,
        predictedTimeSec: predictedTime,
        predictedLabel: V.formatTime(predictedTime, predictedTime >= 3600)
      },
      paces: paces,
      equivalents: V.equivalents(opts.vdot),
      phases: ranges,
      weeks: weeks,
      summary: {
        startValue: volume.start,
        peakValue: volume.peak,
        totalValue: Math.round(totalKm),
        startKm: volume.start,
        peakKm: volume.peak,
        totalKm: Math.round(totalKm),
        longestRunKm: longest,
        qualitySessions: weeks.reduce(function (sum, w) { return sum + w.qualityCount; }, 0)
      }
    };
  }

  global.PLAN = {
    generate: generatePlan,
    PHASE_META: PHASE_META,
    DAY_NAMES: DAY_NAMES,
    RACE_LABEL: RACE_LABEL
  };
})(typeof window !== 'undefined' ? window : globalThis);