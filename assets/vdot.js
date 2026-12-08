/* ============================================================
   VDOT engine
   Based on the oxygen-cost and sustainable-fraction equations
   published in Jack Daniels, PhD — Daniels' Running Formula.
   ============================================================ */
(function (global) {
  'use strict';

  var RACES = {
    '100': { key: '100', label: '100 米', short: '100m', meters: 100, track: true },
    '200': { key: '200', label: '200 米', short: '200m', meters: 200, track: true },
    '400': { key: '400', label: '400 米', short: '400m', meters: 400, track: true },
    '800': { key: '800', label: '800 米', short: '800m', meters: 800, track: true },
    '1500':{ key: '1500',label: '1500 米', short: '1500m', meters: 1500, track: true },
    '3K':  { key: '3K',  label: '3000 米', short: '3000m', meters: 3000, track: true },
    '1mi': { key: '1mi', label: '1 英里', short: '1 mi', meters: 1609.344 },
    '5K':  { key: '5K',  label: '5 公里', short: '5K',  meters: 5000 },
    '10K': { key: '10K', label: '10 公里', short: '10K', meters: 10000 },
    '15K': { key: '15K', label: '15 公里', short: '15K', meters: 15000 },
    '10mi':{ key: '10mi',label: '10 英里', short: '10 mi', meters: 16093.44 },
    'HM':  { key: 'HM',  label: '半程马拉松', short: '半马', meters: 21097.5 },
    'M':   { key: 'M',   label: '马拉松', short: '全马', meters: 42195 }
  };

  var MARATHON_M = RACES.M.meters;

  /* Oxygen cost of running at velocity v (metres / minute). */
  function oxygenCost(v) {
    return -4.60 + 0.182258 * v + 0.000104 * v * v;
  }

  /* Sustainable fraction of VO2max for a race lasting t minutes. */
  function sustainableFraction(t) {
    return 0.8 + 0.1894393 * Math.exp(-0.012778 * t) +
      0.2989558 * Math.exp(-0.1932605 * t);
  }

  /* VDOT from a race performance. */
  function vdotFromRace(meters, seconds) {
    var minutes = seconds / 60;
    var velocity = meters / minutes;
    return oxygenCost(velocity) / sustainableFraction(minutes);
  }

  /* Race time (seconds) that corresponds to a VDOT for a given distance. */
  function predictTime(vdot, meters) {
    var lo = 0.5;
    var hi = 1200;
    for (var i = 0; i < 90; i++) {
      var mid = (lo + hi) / 2;
      var value = oxygenCost(meters / mid) / sustainableFraction(mid);
      if (value > vdot) lo = mid;
      else hi = mid;
    }
    return ((lo + hi) / 2) * 60;
  }

  /* Velocity (m/min) at a given fraction of VDOT. */
  function velocityAtFraction(vdot, fraction) {
    var target = vdot * fraction;
    var a = 0.000104;
    var b = 0.182258;
    var c = -(target + 4.6);
    var disc = b * b - 4 * a * c;
    return (-b + Math.sqrt(disc)) / (2 * a);
  }

  function paceSecPerKm(vdot, fraction) {
    return (1000 / velocityAtFraction(vdot, fraction)) * 60;
  }

  function paceSecPerMile(vdot, fraction) {
    return paceSecPerKm(vdot, fraction) / 0.621371192;
  }

  /* All five Daniels training paces, in seconds per kilometre. */
  function trainingPaces(vdot) {
    var easySlow = paceSecPerKm(vdot, 0.59);
    var easyFast = paceSecPerKm(vdot, 0.74);
    var marathonPace = predictTime(vdot, MARATHON_M) / (MARATHON_M / 1000);
    var tPace = paceSecPerKm(vdot, 0.88);
    var iPace = paceSecPerKm(vdot, 0.98);
    var rPace = paceSecPerKm(vdot, 1.06);
    var mFraction = oxygenCost(1000 / (marathonPace / 60)) / vdot;

    return {
      E: {
        code: 'E', name: 'Easy', cn: '轻松跑',
        slow: easySlow, fast: easyFast,
        fraction: [0.59, 0.74], mFraction: null,
        purpose: '建立有氧基础、促进恢复'
      },
      M: {
        code: 'M', name: 'Marathon', cn: '马拉松配速',
        pace: marathonPace, fraction: [0.75, 0.84], mFraction: mFraction,
        purpose: '模拟比赛节奏、提升脂肪供能'
      },
      T: {
        code: 'T', name: 'Threshold', cn: '乳酸阈值',
        pace: tPace, fraction: [0.83, 0.88], mFraction: 0.88,
        purpose: '抬高乳酸阈值、延长高配速续航'
      },
      I: {
        code: 'I', name: 'Interval', cn: '最大摄氧量',
        pace: iPace, fraction: [0.95, 1.00], mFraction: 0.98,
        purpose: '刺激最大摄氧量、提升跑步经济性'
      },
      R: {
        code: 'R', name: 'Repetition', cn: '重复跑',
        pace: rPace, fraction: [1.05, 1.10], mFraction: 1.06,
        purpose: '改善速度、步频与神经肌肉协调'
      }
    };
  }

  function equivalents(vdot) {
    return ['1mi', '1500', '3K', '5K', '10K', '15K', '10mi', 'HM', 'M'].map(function (key) {
      return {
        key: key,
        label: RACES[key].label,
        short: RACES[key].short,
        meters: RACES[key].meters,
        seconds: predictTime(vdot, RACES[key].meters)
      };
    });
  }

  function hrCalibration(basePaces, input) {
    var age = Number(input && input.age);
    var resting = Number(input && input.resting);
    var measuredMax = Number(input && input.max);
    var runHr = Number(input && input.runHr);
    var runPaceSec = Number(input && input.runPaceSec);
    if (!isFinite(age) || age < 15 || age > 90) return null;
    if (!isFinite(resting) || resting < 30 || resting > 100) return null;
    var maxHr = (isFinite(measuredMax) && measuredMax > 0) ? measuredMax : 208 - 0.7 * age;
    if (!isFinite(maxHr) || maxHr <= resting + 30) return null;

    var reserve = maxHr - resting;

    function zone(lo, hi) {
      return {
        low: Math.round(resting + reserve * lo),
        high: Math.round(resting + reserve * hi)
      };
    }

    function result(applied, paces, reason) {
      return {
        applied: applied,
        reason: reason || null,
        age: age,
        maxHr: Math.round(maxHr),
        restingHr: Math.round(resting),
        reserve: Math.round(reserve),
        maxSource: (isFinite(measuredMax) && measuredMax > 0) ? 'measured' : 'tanaka',
        runHr: isFinite(runHr) ? Math.round(runHr) : null,
        runPaceSec: isFinite(runPaceSec) ? runPaceSec : null,
        zones: { E: zone(0.65, 0.79), M: zone(0.80, 0.85), T: zone(0.86, 0.90), I: zone(0.92, 0.95) },
        paces: paces
      };
    }

    // 近期跑动心率/配速都是选填：缺少任一项时只估算心率区间，不改变训练配速。
    if (!isFinite(runHr) || !isFinite(runPaceSec)) {
      return result(false, basePaces, 'no-run-data');
    }
    if (runHr <= resting + 15 || runHr > 220) {
      return result(false, basePaces, 'invalid-run-hr');
    }
    if (runPaceSec < 150 || runPaceSec > 900) {
      return result(false, basePaces, 'invalid-run-pace');
    }

    var speed = 60000 / runPaceSec;
    var k = speed / (runHr - resting);
    if (!isFinite(k) || k <= 0) return result(false, basePaces, 'invalid-run-data');

    function paceAt(pct) {
      return 60000 / (k * pct * reserve);
    }
    function clampPace(sec, base, tolerance) {
      var low = base * (1 - tolerance);
      var high = base * (1 + tolerance);
      return Math.min(high, Math.max(low, sec));
    }

    var eFast = clampPace(paceAt(0.79), basePaces.E.fast, 0.04);
    var eSlow = clampPace(paceAt(0.65), basePaces.E.slow, 0.06);
    if (eFast > eSlow) { var tmp = eFast; eFast = eSlow; eSlow = tmp; }
    if (eSlow - eFast < 20) eSlow = eFast + 20;

    var paces = {
      E: { code: 'E', name: 'Easy', cn: '轻松跑', fast: eFast, slow: eSlow, purpose: basePaces.E.purpose },
      M: { code: 'M', name: 'Marathon', cn: '马拉松配速', pace: clampPace(paceAt(0.82), basePaces.M.pace, 0.06), purpose: basePaces.M.purpose },
      T: { code: 'T', name: 'Threshold', cn: '乳酸阈值', pace: clampPace(paceAt(0.88), basePaces.T.pace, 0.05), purpose: basePaces.T.purpose },
      I: { code: 'I', name: 'Interval', cn: '最大摄氧量', pace: clampPace(paceAt(0.93), basePaces.I.pace, 0.035), purpose: basePaces.I.purpose },
      R: basePaces.R
    };

    return result(true, paces, null);
  }

  function formatTime(seconds, forceHours) {
    seconds = Math.max(0, Math.round(seconds));
    var h = Math.floor(seconds / 3600);
    var m = Math.floor((seconds % 3600) / 60);
    var s = seconds % 60;
    if (h > 0 || forceHours) {
      return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }
    return m + ':' + String(s).padStart(2, '0');
  }

  function formatPace(secondsPerKm, unit) {
    var value = unit === 'mi' ? secondsPerKm / 0.621371192 : secondsPerKm;
    var total = Math.round(value);
    var m = Math.floor(total / 60);
    var s = total % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  function formatDuration(seconds) {
    var total = Math.round(seconds / 60);
    if (total < 60) return total + ' 分钟';
    var h = Math.floor(total / 60);
    var m = total % 60;
    return m === 0 ? h + ' 小时' : h + ' 小时 ' + m + ' 分';
  }

  global.VDOT = {
    RACES: RACES,
    MARATHON_M: MARATHON_M,
    oxygenCost: oxygenCost,
    sustainableFraction: sustainableFraction,
    vdotFromRace: vdotFromRace,
    predictTime: predictTime,
    velocityAtFraction: velocityAtFraction,
    paceSecPerKm: paceSecPerKm,
    paceSecPerMile: paceSecPerMile,
    trainingPaces: trainingPaces,
    hrCalibration: hrCalibration,
    equivalents: equivalents,
    formatTime: formatTime,
    formatPace: formatPace,
    formatDuration: formatDuration
  };
})(typeof window !== 'undefined' ? window : globalThis);