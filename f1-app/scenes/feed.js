// Feed 推荐流场景：首帧即点亮 F1 五灯倒计时，灭灯瞬间单击测毫秒反应力 + 自绘按钮进详情页 5 轮排位赛
import {
  f1,
  resetRun,
  stepRun,
  triggerRunTap,
  recordSingleMs,
  spawnSparks,
  drawTrackBackdrop,
  drawPill,
  drawF1Gantry,
  drawButton,
  roundedRect,
  hitRect,
  hexToRgba,
} from '../f1-core.js';

const TAP_SLOP = 22;
const TAP_TIME = 750;

export function createScene() {
  let app = null;
  let press = null;
  let pressedKey = null;
  let layout = null;

  function computeLayout() {
    if (!app || !app.box || !app.regions) return null;
    const top = app.box.top;
    const bottom = app.box.bottom;

    const pillY = top + 34;
    const titleY = top + 96;
    const gantryY = top + 154;
    const gantryBand = app.centeredBand(gantryY, gantryY + 230, 16);
    const gantryW = Math.min(510, Math.max(340, gantryBand.width));

    // 中央测速状态面板
    const panelY = gantryY + 248;
    const panelH = 228;
    const panelBand = app.centeredBand(panelY, panelY + panelH, 16);
    const panelW = Math.min(540, Math.max(330, panelBand.width));
    const panelRect = { x: panelBand.cx - panelW / 2, y: panelY, w: panelW, h: panelH };

    // 主交互大按钮
    const btnMain = app.placeCenteredHitbox({
      width: 500,
      height: 110,
      hardMinWidth: 260,
      preferredY: panelY + panelH + 26,
      avoidGap: 16,
    });

    // 次按钮 / 进入详情页按钮
    const btnSub = app.placeCenteredHitbox({
      width: 500,
      height: 92,
      hardMinWidth: 260,
      preferredY: Math.min(bottom - 94, btnMain.y + btnMain.h + 18),
      avoidGap: 16,
    });

    return { pillY, titleY, gantryY, gantryW, gantryCx: gantryBand.cx, panelRect, btnMain, btnSub };
  }

  function handleIdleButton(target) {
    if (target === 'detail') {
      app.vibrate();
      app.enterDetail();
      app.invalidate();
      return;
    }
    if (target === 'again') {
      app.vibrate();
      resetRun(f1.feedRun, false);
      app.invalidate();
    }
  }

  return {
    mount(hostApp) {
      app = hostApp;
      press = null;
      pressedKey = null;
      layout = computeLayout();
    },
    unmount() {
      app = null;
      press = null;
      pressedKey = null;
      layout = null;
    },
    onLayout() {
      press = null;
      pressedKey = null;
      layout = computeLayout();
    },
    update(dt) {
      const ev = stepRun(f1.feedRun, dt, true);
      if (ev === 'go' && app) app.vibrate();
    },
    onPointer(type, p, e) {
      if (!app || !layout) return;
      const run = f1.feedRun;
      const activePhase = run.phase === 'counting' || run.phase === 'armed' || run.phase === 'go';

      if (type === 'pointerdown') {
        if (activePhase) {
          if (hitRect(p, layout.btnSub)) {
            press = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, target: 'detail' };
            pressedKey = 'detail';
            app.invalidate();
            return;
          }
          // 测速瞬间在 pointerdown 立即触发，保证毫秒级零延迟精度
          if (hitRect(p, layout.btnMain) || hitRect(p, layout.panelRect) || app.isPointInteractive(p, 8)) {
            const res = triggerRunTap(run, performance.now());
            if (res) {
              app.vibrate();
              if (res.type === 'result') {
                recordSingleMs(res.result.ms, app.cloud, false);
                spawnSparks(p.x, p.y, res.result.accent);
              } else {
                spawnSparks(p.x, p.y, '#ff9500');
              }
              app.invalidate();
            }
          }
          return;
        }

        // 结果 / 抢跑状态：常规按钮点按（pointerup 确认防误触滑屏）
        if (!press || e.timeStamp - press.time > TAP_TIME) {
          let target = null;
          if (hitRect(p, layout.btnMain)) target = 'detail';
          else if (hitRect(p, layout.btnSub)) target = 'again';
          press = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, target };
          pressedKey = target;
          if (pressedKey) app.invalidate();
        }
        return;
      }

      if (!press || e.pointerId !== press.id) return;
      const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP;
      if (type === 'pointerup' && !moved && e.timeStamp - press.time <= TAP_TIME) {
        if (press.target) handleIdleButton(press.target);
      }
      if (type === 'pointerup' || type === 'pointercancel' || moved) {
        const had = pressedKey !== null;
        press = null;
        pressedKey = null;
        if (had) app.invalidate();
      }
    },
    render(ctx) {
      if (!app) return;
      if (!layout) layout = computeLayout();
      const run = f1.feedRun;

      drawTrackBackdrop(ctx, app.canvas, run);
      app.applyDesignTransform(ctx);
      if (!layout) return;

      const font = app.font;
      const headBand = app.centeredBand(layout.pillY - 26, layout.titleY + 34, 16);
      const topLabel = f1.archive.bestMs !== null
        ? `F1 发车信号 · 个人最佳 ${f1.archive.bestMs} ms`
        : 'F1 五灯灭反应力 · 灭灯瞬间立刻点';
      drawPill(ctx, font, topLabel, headBand.cx, layout.pillY, 44, run.phase === 'go' ? '#2ef2a4' : '#ff2442');

      app.drawFittedText(ctx, 'F1 五灯灭 · 毫秒测速', headBand.cx, layout.titleY, headBand.width, 56, {
        maxSize: 44,
        minSize: 30,
        weight: '900',
        color: '#ffffff',
      });

      drawF1Gantry(ctx, layout.gantryCx, layout.gantryY, layout.gantryW, run);

      // 中央状态 / 成绩卡片
      const pn = layout.panelRect;
      const accent = run.phase === 'go'
        ? '#2ef2a4'
        : run.phase === 'jump'
          ? '#ff9500'
          : (run.lastResult ? run.lastResult.accent : '#ff2442');

      roundedRect(ctx, pn.x, pn.y, pn.w, pn.h, 30);
      ctx.fillStyle = run.phase === 'go' ? 'rgba(46, 242, 164, 0.16)' : 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = hexToRgba(accent, 0.68);
      ctx.stroke();

      if (run.phase === 'counting' || run.phase === 'armed') {
        const msg = run.phase === 'armed' ? '五灯全亮！盯紧灯架...' : `发车红灯点亮中 (${run.litCount}/5)`;
        app.drawFittedText(ctx, msg, pn.x + pn.w / 2, pn.y + 84, pn.w - 44, 54, {
          maxSize: 38,
          minSize: 26,
          weight: '800',
          color: '#ffffff',
        });
        app.drawFittedText(ctx, '红灯全灭立刻点屏 · 提前点算抢跑', pn.x + pn.w / 2, pn.y + 154, pn.w - 44, 42, {
          maxSize: 25,
          minSize: 20,
          weight: '600',
          color: 'rgba(255,255,255,0.78)',
        });

        drawButton(ctx, font, '等待灭灯（别提前点）', layout.btnMain, '#3a3f54', false, true);
        drawButton(ctx, font, '进 5 轮排位赛 + 假闪干扰 →', layout.btnSub, '#ff2442', pressedKey === 'detail', true);
      } else if (run.phase === 'go') {
        app.drawFittedText(ctx, '灯灭！立刻点！', pn.x + pn.w / 2, pn.y + 88, pn.w - 40, 68, {
          maxSize: 54,
          minSize: 36,
          weight: '900',
          color: '#2ef2a4',
        });
        app.drawFittedText(ctx, 'GO! GO! GO!', pn.x + pn.w / 2, pn.y + 162, pn.w - 40, 44, {
          maxSize: 32,
          minSize: 24,
          weight: '800',
          color: '#ffffff',
        });

        drawButton(ctx, font, '立刻点击起跑！', layout.btnMain, '#10b981', false, false);
        drawButton(ctx, font, '进 5 轮排位赛 + 假闪干扰 →', layout.btnSub, '#ff2442', pressedKey === 'detail', true);
      } else if (run.phase === 'jump') {
        app.drawFittedText(ctx, '抢跑犯规！', pn.x + pn.w / 2, pn.y + 78, pn.w - 40, 60, {
          maxSize: 48,
          minSize: 34,
          weight: '900',
          color: '#ff9500',
        });
        app.drawFittedText(ctx, run.jumpReason, pn.x + pn.w / 2, pn.y + 150, pn.w - 44, 44, {
          maxSize: 26,
          minSize: 21,
          weight: '600',
          color: 'rgba(255,255,255,0.9)',
        });

        drawButton(ctx, font, '挑战 5 轮正式排位赛 →', layout.btnMain, '#ff2442', pressedKey === 'detail', false);
        drawButton(ctx, font, '重新发车再试一次', layout.btnSub, '#ff9500', pressedKey === 'again', true);
      } else if (run.lastResult) {
        const r = run.lastResult;
        app.drawFittedText(ctx, `${r.ms} ms`, pn.x + pn.w / 2, pn.y + 68, pn.w - 40, 74, {
          maxSize: 64,
          minSize: 44,
          weight: '900',
          color: r.accent,
        });
        app.drawFittedText(ctx, `${r.tier} · 击败 ${r.beatPct}% 玩家`, pn.x + pn.w / 2, pn.y + 134, pn.w - 40, 42, {
          maxSize: 29,
          minSize: 22,
          weight: '800',
          color: '#ffffff',
        });
        app.drawFittedText(ctx, r.comment, pn.x + pn.w / 2, pn.y + 184, pn.w - 44, 42, {
          maxSize: 23,
          minSize: 19,
          weight: '500',
          color: 'rgba(255,255,255,0.84)',
        });

        drawButton(ctx, font, '进 5 轮排位赛拿车手驾照 →', layout.btnMain, r.accent, pressedKey === 'detail', false);
        drawButton(ctx, font, '再测一发刷纪录', layout.btnSub, r.accent, pressedKey === 'again', true);
      }
    },
  };
}
