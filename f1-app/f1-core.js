// F1 五灯灭毫秒反应力核心规则、假闪干扰逻辑、段位评定、云存档与 Canvas 2D 赛道灯架绘制
import { drawFittedText } from './safe-layout.js';

export const LIGHT_INTERVAL = 0.52; // 每盏红灯点亮间隔（秒）
export const TOTAL_ROUNDS = 5;

export function gradeReaction(ms) {
  const m = Math.max(1, Math.round(ms));
  const beatPct = Math.max(5, Math.min(99, Math.round(100 - Math.max(0, m - 145) * 0.24)));
  const neuralAge = Math.max(16, Math.min(62, Math.round(17 + Math.max(0, m - 165) * 0.14)));

  if (m < 195) {
    return {
      ms: m,
      tier: 'F1 现役车手级',
      badge: 'S+',
      accent: '#3be8b0',
      beatPct: Math.max(97, beatPct),
      neuralAge,
      comment: '这神经传导速度，直接发超级驾照去跑正赛！',
    };
  }
  if (m < 235) {
    return {
      ms: m,
      tier: '职业电竞级',
      badge: 'S',
      accent: '#59c3ff',
      beatPct: Math.max(88, beatPct),
      neuralAge,
      comment: '眼疾手快天花板，排位赛抢跑线永远快半拍。',
    };
  }
  if (m < 285) {
    return {
      ms: m,
      tier: '稳健老司机',
      badge: 'A',
      accent: '#ffd166',
      beatPct,
      neuralAge,
      comment: '反应利落稳健，绿灯起步绝不被后车按喇叭。',
    };
  }
  if (m < 360) {
    return {
      ms: m,
      tier: '佛系巡航级',
      badge: 'B',
      accent: '#ff9f43',
      beatPct,
      neuralAge,
      comment: '主打一个优雅不慌，再集中盯灯能快 50 毫秒。',
    };
  }
  return {
    ms: m,
    tier: '树懒醒醒级',
    badge: 'C',
    accent: '#ff5268',
    beatPct,
    neuralAge,
    comment: '别人已经过一号弯了，你刚松开手刹，再来一把！',
  };
}

// 单套灯架状态机创建器（Feed 与 Detail 各自独立状态，共享历史纪录与云存档）
export function createLightRun(allowFakeout = false) {
  return {
    phase: 'counting', // 'counting' | 'armed' | 'go' | 'result' | 'jump'
    litCount: 0,
    timer: 0,
    holdDuration: 0.9 + Math.random() * 1.6,
    goPerfMs: 0,
    goElapsed: 0,
    allowFakeout,
    fakeoutDone: false,
    fakeoutAt: 0.35 + Math.random() * 0.75,
    fakeoutFlash: 0, // >0 时顶部黄色假闪警示灯短暂亮起晃点
    lastResult: null, // gradeReaction 返回对象
    jumpReason: '',
  };
}

export function resetRun(run, allowFakeout) {
  run.phase = 'counting';
  run.litCount = 0;
  run.timer = 0;
  run.holdDuration = allowFakeout ? (1.2 + Math.random() * 1.7) : (0.85 + Math.random() * 1.55);
  run.goPerfMs = 0;
  run.goElapsed = 0;
  run.allowFakeout = Boolean(allowFakeout);
  run.fakeoutDone = false;
  run.fakeoutAt = 0.35 + Math.random() * Math.max(0.3, run.holdDuration - 0.65);
  run.fakeoutFlash = 0;
  run.lastResult = null;
  run.jumpReason = '';
}

export function stepRun(run, dt, autoLoopInFeed = false) {
  if (run.fakeoutFlash > 0) {
    run.fakeoutFlash = Math.max(0, run.fakeoutFlash - dt);
  }
  if (run.phase === 'counting') {
    run.timer += dt;
    const nextLit = Math.min(5, Math.floor(run.timer / LIGHT_INTERVAL) + 1);
    if (nextLit !== run.litCount) {
      run.litCount = nextLit;
      if (run.litCount >= 5) {
        run.phase = 'armed';
        run.timer = 0;
      }
      return 'tick';
    }
    return null;
  }
  if (run.phase === 'armed') {
    run.timer += dt;
    if (run.allowFakeout && !run.fakeoutDone && run.timer >= run.fakeoutAt) {
      run.fakeoutDone = true;
      run.fakeoutFlash = 0.32;
      return 'fakeout';
    }
    if (run.timer >= run.holdDuration) {
      run.phase = 'go';
      run.litCount = 0;
      run.goPerfMs = performance.now();
      run.goElapsed = 0;
      return 'go';
    }
    return null;
  }
  if (run.phase === 'go') {
    run.goElapsed += dt;
    // Feed 长时间无人点击时自动重启五灯循环，保证滑到的路人永远看到活灯
    if (autoLoopInFeed && run.goElapsed >= 3.8) {
      resetRun(run, false);
      return 'reset';
    }
  }
  return null;
}

export function triggerRunTap(run, nowPerfMs) {
  if (run.phase === 'counting' || run.phase === 'armed') {
    const wasFake = run.fakeoutFlash > 0;
    run.phase = 'jump';
    run.jumpReason = wasFake ? '中计了！黄灯假闪不是灭灯' : '红灯还没全灭！抢跑犯规';
    return { type: 'jump', wasFake };
  }
  if (run.phase === 'go') {
    const ms = Math.max(60, Math.round(nowPerfMs - run.goPerfMs));
    run.phase = 'result';
    run.lastResult = gradeReaction(ms);
    return { type: 'result', result: run.lastResult };
  }
  return null;
}

export const f1 = {
  feedRun: createLightRun(false),
  detailMode: 'qualifying', // 'qualifying' (5轮排位) | 'fakeout' (极限假闪干扰)
  detailRun: createLightRun(false),
  detailRounds: [], // 5 轮排位赛每轮 ms
  detailSummary: null, // 5 轮完成后汇总
  fakeoutStreak: 0,
  time: 0,
  sparks: [],
  archive: {
    bestMs: null,
    bestAvgMs: null,
    totalTests: 0,
    fakeoutBestStreak: 0,
  },
};

export function recordSingleMs(ms, cloud, isFakeout = false) {
  f1.archive.totalTests = (f1.archive.totalTests || 0) + 1;
  if (f1.archive.bestMs === null || ms < f1.archive.bestMs) {
    f1.archive.bestMs = ms;
  }
  if (isFakeout) {
    f1.fakeoutStreak += 1;
    if (f1.fakeoutStreak > (f1.archive.fakeoutBestStreak || 0)) {
      f1.archive.fakeoutBestStreak = f1.fakeoutStreak;
    }
  }
  if (cloud) cloud.changed();
}

export function recordQualifyingAvg(avgMs, cloud) {
  if (f1.archive.bestAvgMs === null || avgMs < f1.archive.bestAvgMs) {
    f1.archive.bestAvgMs = avgMs;
  }
  if (cloud) cloud.changed();
}

export function getArchiveSnapshot() {
  return {
    v: 1,
    bestMs: f1.archive.bestMs,
    bestAvgMs: f1.archive.bestAvgMs,
    totalTests: f1.archive.totalTests,
    fakeoutBestStreak: f1.archive.fakeoutBestStreak,
  };
}

export function mergeArchiveRestore(parsed) {
  if (!parsed || typeof parsed !== 'object') return;
  if (Number.isFinite(parsed.bestMs) && parsed.bestMs > 0) {
    f1.archive.bestMs = f1.archive.bestMs === null ? Math.round(parsed.bestMs) : Math.min(f1.archive.bestMs, Math.round(parsed.bestMs));
  }
  if (Number.isFinite(parsed.bestAvgMs) && parsed.bestAvgMs > 0) {
    f1.archive.bestAvgMs = f1.archive.bestAvgMs === null ? Math.round(parsed.bestAvgMs) : Math.min(f1.archive.bestAvgMs, Math.round(parsed.bestAvgMs));
  }
  if (Number.isFinite(parsed.totalTests)) {
    f1.archive.totalTests = Math.max(f1.archive.totalTests || 0, Math.floor(parsed.totalTests));
  }
  if (Number.isFinite(parsed.fakeoutBestStreak)) {
    f1.archive.fakeoutBestStreak = Math.max(f1.archive.fakeoutBestStreak || 0, Math.floor(parsed.fakeoutBestStreak));
  }
}

const MAX_SPARKS = 32;
export function spawnSparks(x, y, color) {
  for (let i = 0; i < 14; i++) {
    if (f1.sparks.length >= MAX_SPARKS) f1.sparks.shift();
    const ang = Math.random() * Math.PI * 2;
    const spd = 150 + Math.random() * 260;
    f1.sparks.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      r: 3 + Math.random() * 4.5,
      life: 0,
      maxLife: 0.42 + Math.random() * 0.2,
      color: color || '#3be8b0',
    });
  }
}

export function stepF1Visuals(dt) {
  f1.time += dt;
  for (let i = f1.sparks.length - 1; i >= 0; i--) {
    const s = f1.sparks[i];
    s.life += dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= 0.92;
    s.vy *= 0.92;
    if (s.life >= s.maxLife) f1.sparks.splice(i, 1);
  }
}

// ---------- Canvas 2D 赛道美学绘制 ----------

export function roundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function hitRect(p, r) {
  return Boolean(p && r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
}

export function hexToRgba(hex, alpha) {
  const clean = String(hex || '#ff2a44').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha.toFixed(3)})`;
}

export function drawTrackBackdrop(ctx, canvas, run) {
  const cw = canvas.width;
  const ch = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const bg = ctx.createLinearGradient(0, 0, 0, ch);
  bg.addColorStop(0, '#090a10');
  bg.addColorStop(0.5, '#131622');
  bg.addColorStop(1, '#08090e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cw, ch);

  // 随信号状态切换氛围光晕（红灯紧张 / 灭灯瞬间绿光爆发 / 抢跑警报）
  let aura = '#ff2442';
  let alpha = 0.14;
  if (run.phase === 'go') { aura = '#2ef2a4'; alpha = 0.30; }
  else if (run.phase === 'jump') { aura = '#ff9500'; alpha = 0.26; }
  else if (run.phase === 'result' && run.lastResult) { aura = run.lastResult.accent; alpha = 0.24; }
  else if (run.fakeoutFlash > 0) { aura = '#ffc107'; alpha = 0.26; }
  else if (run.litCount > 0) { alpha = 0.12 + run.litCount * 0.032; }

  const g = ctx.createRadialGradient(cw * 0.5, ch * 0.34, 0, cw * 0.5, ch * 0.34, Math.max(cw, ch) * 0.5);
  g.addColorStop(0, hexToRgba(aura, alpha));
  g.addColorStop(0.6, hexToRgba(aura, alpha * 0.25));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cw, ch);

  // 底部发车格透视白线（纯装饰，增强赛道沉浸感）
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = Math.max(2, cw * 0.004);
  for (let i = 0; i < 4; i++) {
    const ly = ch * (0.76 + i * 0.065);
    ctx.beginPath();
    ctx.moveTo(cw * (0.14 - i * 0.025), ly);
    ctx.lineTo(cw * (0.86 + i * 0.025), ly);
    ctx.stroke();
  }
}

export function drawPill(ctx, font, text, cx, cy, h, accent) {
  ctx.font = `700 23px ${font}`;
  const tw = ctx.measureText(text).width;
  const w = Math.max(140, tw + 46);
  const x = cx - w / 2;
  const y = cy - h / 2;
  roundedRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = hexToRgba(accent, 0.22);
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = hexToRgba(accent, 0.58);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 1);
}

// 专业 F1 五组发车灯架（每柱双层 LED：上层黄灯假闪干扰，下层两颗F1发车红灯）
export function drawF1Gantry(ctx, cx, y, width, run) {
  const barH = 20;
  const podCount = 5;
  const gap = 14;
  const podW = Math.floor((width - gap * (podCount - 1)) / podCount);
  const podH = 196;
  const totalW = podW * podCount + gap * (podCount - 1);
  const startX = cx - totalW / 2;

  ctx.save();
  // 顶部横梁
  roundedRect(ctx, startX - 18, y, totalW + 36, barH, 10);
  ctx.fillStyle = '#262b3d';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const podTop = y + barH + 8;
  const ledR = Math.min(26, Math.floor(podW * 0.34));

  for (let i = 0; i < podCount; i++) {
    const px = startX + i * (podW + gap);
    const pcx = px + podW / 2;

    // 单个灯柱碳纤外壳
    roundedRect(ctx, px, podTop, podW, podH, 18);
    ctx.fillStyle = '#141824';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.stroke();

    // 顶部干扰警示黄灯（极限假闪模式晃点用）
    const amberOn = run.fakeoutFlash > 0 && (i === 1 || i === 3);
    drawLed(ctx, pcx, podTop + 34, ledR * 0.62, amberOn ? '#ffc107' : '#252938', amberOn);

    // 下方两颗标准 F1 发车红灯
    const redOn = (run.phase === 'counting' || run.phase === 'armed') && i < run.litCount;
    const greenGo = run.phase === 'go';
    const col = greenGo ? '#2ef2a4' : (redOn ? '#ff2442' : '#252938');
    const lit = redOn || greenGo;
    drawLed(ctx, pcx, podTop + 98, ledR, col, lit);
    drawLed(ctx, pcx, podTop + 156, ledR, col, lit);
  }

  // 火花粒子
  for (const s of f1.sparks) {
    const a = Math.max(0, 1 - s.life / s.maxLife);
    ctx.fillStyle = hexToRgba(s.color, a);
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  return { bottom: podTop + podH };
}

function drawLed(ctx, x, y, r, color, lit) {
  if (lit) {
    const halo = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2.1);
    halo.addColorStop(0, hexToRgba(color, 0.72));
    halo.addColorStop(0.55, hexToRgba(color, 0.22));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = lit ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.12)';
  ctx.stroke();

  if (lit) {
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.fill();
  }
}

export function drawButton(ctx, font, label, rect, accent, pressed, ghost = false) {
  const pad = pressed ? 4 : 0;
  const x = rect.x + pad;
  const y = rect.y + pad;
  const w = rect.w - pad * 2;
  const h = rect.h - pad * 2;

  ctx.save();
  roundedRect(ctx, x, y, w, h, h / 2);
  if (ghost) {
    ctx.fillStyle = pressed ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.09)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.stroke();
  } else {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, accent || '#ff2442');
    grad.addColorStop(1, '#ff5c7c');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.stroke();
  }

  drawFittedText(ctx, font, label, x + w / 2, y + h / 2 + 1, w - 34, h - 16, {
    maxSize: ghost ? 28 : 34,
    minSize: 21,
    weight: ghost ? '600' : '800',
    color: '#ffffff',
  });
  ctx.restore();
}
