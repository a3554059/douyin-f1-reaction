// 详情页场景：双专业模式（「5 轮排位赛」算平均反应与神经年龄 + 「极限假闪干扰」黄灯晃点挑战）+ 云存档纪录
import {
  TOTAL_ROUNDS,
  f1,
  gradeReaction,
  resetRun,
  stepRun,
  triggerRunTap,
  recordSingleMs,
  recordQualifyingAvg,
  spawnSparks,
  drawTrackBackdrop,
  drawPill,
  drawF1Gantry,
  drawButton,
  roundedRect,
  hitRect,
  hexToRgba,
} from '../f1-core.js';

export function createScene() {
  let app = null;
  let pressedKey = null;
  let layout = null;

  function startMode(mode) {
    f1.detailMode = mode;
    f1.detailSummary = null;
    if (mode === 'qualifying') {
      f1.detailRounds = [];
      resetRun(f1.detailRun, false);
    } else {
      f1.fakeoutStreak = 0;
      resetRun(f1.detailRun, true);
    }
  }

  function computeLayout() {
    if (!app || !app.box || !app.regions) return null;
    const top = app.box.top;
    const bottom = app.box.bottom;

    const pillY = top + 30;
    const tabY = top + 68;
    const tabBand = app.centeredBand(tabY, tabY + 88, 16);
    const tabAreaW = Math.min(580, Math.max(360, tabBand.width));
    const tabW = Math.floor((tabAreaW - 16) / 2);
    const tabX = tabBand.cx - (tabW * 2 + 16) / 2;
    const tabQual = { x: tabX, y: tabY, w: tabW, h: 88 };
    const tabFake = { x: tabX + tabW + 16, y: tabY, w: tabW, h: 88 };

    // 5 轮排位遥测进度条
    const roundY = tabY + 106;
    const roundBand = app.centeredBand(roundY, roundY + 56, 16);
    const roundAreaW = Math.min(580, Math.max(360, roundBand.width));
    const rGap = 10;
    const rW = Math.floor((roundAreaW - rGap * (TOTAL_ROUNDS - 1)) / TOTAL_ROUNDS);
    const rStartX = roundBand.cx - (rW * TOTAL_ROUNDS + rGap * (TOTAL_ROUNDS - 1)) / 2;
    const roundChips = Array.from({ length: TOTAL_ROUNDS }, (_, i) => ({
      x: rStartX + i * (rW + rGap),
      y: roundY,
      w: rW,
      h: 54,
    }));

    const gantryY = roundY + 76;
    const gantryBand = app.centeredBand(gantryY, gantryY + 230, 16);
    const gantryW = Math.min(540, Math.max(340, gantryBand.width));

    const panelY = gantryY + 248;
    const panelH = 246;
    const panelBand = app.centeredBand(panelY, panelY + panelH, 16);
    const panelW = Math.min(580, Math.max(340, panelBand.width));
    const panelRect = { x: panelBand.cx - panelW / 2, y: panelY, w: panelW, h: panelH };

    const btnMain = app.placeCenteredHitbox({
      width: 520,
      height: 112,
      hardMinWidth: 260,
      preferredY: Math.min(bottom - 116, panelY + panelH + 30),
      avoidGap: 16,
    });

    // 5 轮排位总结证书卡
    const certTop = tabY + 114;
    const certH = Math.min(580, Math.max(440, bottom - certTop - 150));
    const certBand = app.centeredBand(certTop, certTop + certH, 16);
    const certW = Math.min(580, Math.max(360, certBand.width));
    const certRect = { x: certBand.cx - certW / 2, y: certTop, w: certW, h: certH };

    const btnCertReplay = app.placeCenteredHitbox({
      width: 500,
      height: 104,
      hardMinWidth: 260,
      preferredY: Math.min(bottom - 108, certTop + certH + 28),
      avoidGap: 16,
    });

    return {
      pillY,
      tabQual,
      tabFake,
      roundChips,
      gantryY,
      gantryW,
      gantryCx: gantryBand.cx,
      panelRect,
      btnMain,
      certRect,
      btnCertReplay,
    };
  }

  return {
    prepareScene() { return Promise.resolve(); },
    mount(hostApp) {
      app = hostApp;
      pressedKey = null;
      if (!f1.detailSummary && f1.detailRounds.length === 0 && f1.detailRun.phase === 'counting' && f1.detailRun.litCount === 0) {
        startMode(f1.detailMode);
      }
      layout = computeLayout();
    },
    unmount() {
      app = null;
      pressedKey = null;
      layout = null;
    },
    onLayout() {
      pressedKey = null;
      layout = computeLayout();
    },
    update(dt) {
      if (f1.detailSummary) return;
      const ev = stepRun(f1.detailRun, dt, false);
      if ((ev === 'go' || ev === 'fakeout') && app) app.vibrate();
    },
    onPointer(type, p) {
      if (!app || !layout) return;
      if (type === 'pointerdown') {
        if (hitRect(p, layout.tabQual)) {
          pressedKey = 'tabQ';
          app.vibrate();
          startMode('qualifying');
          app.invalidate();
          return;
        }
        if (hitRect(p, layout.tabFake)) {
          pressedKey = 'tabF';
          app.vibrate();
          startMode('fakeout');
          app.invalidate();
          return;
        }

        if (f1.detailSummary) {
          if (hitRect(p, layout.btnCertReplay)) {
            pressedKey = 'replay';
            app.vibrate();
            startMode('qualifying');
            app.invalidate();
          }
          return;
        }

        const run = f1.detailRun;
        const active = run.phase === 'counting' || run.phase === 'armed' || run.phase === 'go';
        if (active) {
          if (hitRect(p, layout.btnMain) || hitRect(p, layout.panelRect) || app.isPointInteractive(p, 8)) {
            const res = triggerRunTap(run, performance.now());
            if (res) {
              app.vibrate();
              if (res.type === 'result') {
                const isFake = f1.detailMode === 'fakeout';
                recordSingleMs(res.result.ms, app.cloud, isFake);
                spawnSparks(p.x, p.y, res.result.accent);
                if (!isFake) {
                  f1.detailRounds.push(res.result.ms);
                }
              } else {
                if (f1.detailMode === 'fakeout') f1.fakeoutStreak = 0;
                spawnSparks(p.x, p.y, '#ff9500');
              }
              app.invalidate();
            }
          }
          return;
        }

        // 本轮结束后点主按钮继续下一轮 / 重试 / 看证书
        if (hitRect(p, layout.btnMain)) {
          pressedKey = 'main';
          app.vibrate();
          if (f1.detailMode === 'qualifying') {
            if (f1.detailRounds.length >= TOTAL_ROUNDS) {
              const avg = Math.round(f1.detailRounds.reduce((a, b) => a + b, 0) / TOTAL_ROUNDS);
              const best = Math.min(...f1.detailRounds);
              f1.detailSummary = { avg, best, grade: gradeReaction(avg), rounds: f1.detailRounds.slice() };
              recordQualifyingAvg(avg, app.cloud);
            } else {
              resetRun(f1.detailRun, false);
            }
          } else {
            resetRun(f1.detailRun, true);
          }
          app.invalidate();
        }
      } else if (type === 'pointerup' || type === 'pointercancel') {
        if (pressedKey !== null) {
          pressedKey = null;
          app.invalidate();
        }
      }
    },
    render(ctx) {
      if (!app) return;
      if (!layout) layout = computeLayout();
      const run = f1.detailRun;

      drawTrackBackdrop(ctx, app.canvas, f1.detailSummary ? { phase: 'result', lastResult: f1.detailSummary.grade, litCount: 0, fakeoutFlash: 0 } : run);
      app.applyDesignTransform(ctx);
      if (!layout) return;

      const font = app.font;
      const bestLine = f1.archive.bestMs !== null
        ? `最佳单发 ${f1.archive.bestMs}ms · 5轮均速 ${f1.archive.bestAvgMs !== null ? f1.archive.bestAvgMs + 'ms' : '--'}`
        : 'F1 车手神经反应认证 · 选择模式开跑';
      drawPill(ctx, font, bestLine, app.regions.cx, layout.pillY, 42, '#ff2442');

      drawModeTab(ctx, font, '5 轮排位赛', layout.tabQual, '#ff2442', f1.detailMode === 'qualifying');
      drawModeTab(ctx, font, '极限假闪干扰', layout.tabFake, '#ffc107', f1.detailMode === 'fakeout');

      if (f1.detailSummary) {
        renderCertificate(ctx, font, f1.detailSummary);
        return;
      }

      // 顶部状态栏：排位赛显示 5 轮遥测块，假闪模式显示连胜条
      if (f1.detailMode === 'qualifying') {
        for (let i = 0; i < TOTAL_ROUNDS; i++) {
          const rc = layout.roundChips[i];
          const val = f1.detailRounds[i];
          const isCur = i === f1.detailRounds.length && run.phase !== 'result';
          roundedRect(ctx, rc.x, rc.y, rc.w, rc.h, 16);
          ctx.fillStyle = val !== undefined
            ? 'rgba(59, 232, 176, 0.22)'
            : isCur
              ? 'rgba(255, 36, 66, 0.25)'
              : 'rgba(255, 255, 255, 0.07)';
          ctx.fill();
          ctx.lineWidth = isCur ? 2 : 1.5;
          ctx.strokeStyle = val !== undefined ? '#3be8b0' : (isCur ? '#ff2442' : 'rgba(255,255,255,0.18)');
          ctx.stroke();

          const lbl = val !== undefined ? `${val}ms` : `R${i + 1}`;
          app.drawFittedText(ctx, lbl, rc.x + rc.w / 2, rc.y + rc.h / 2 + 1, rc.w - 8, rc.h - 10, {
            maxSize: 22,
            minSize: 17,
            weight: '700',
            color: val !== undefined ? '#3be8b0' : '#ffffff',
          });
        }
      } else {
        const band = app.centeredBand(layout.roundChips[0].y, layout.roundChips[0].y + 54, 16);
        drawPill(
          ctx,
          font,
          `反晃点连胜：${f1.fakeoutStreak} 场（纪录 ${f1.archive.fakeoutBestStreak || 0} 场）`,
          band.cx,
          layout.roundChips[0].y + 27,
          44,
          '#ffc107'
        );
      }

      drawF1Gantry(ctx, layout.gantryCx, layout.gantryY, layout.gantryW, run);

      const pn = layout.panelRect;
      const accent = run.phase === 'go'
        ? '#2ef2a4'
        : run.phase === 'jump'
          ? '#ff9500'
          : (run.lastResult ? run.lastResult.accent : (f1.detailMode === 'fakeout' ? '#ffc107' : '#ff2442'));

      roundedRect(ctx, pn.x, pn.y, pn.w, pn.h, 30);
      ctx.fillStyle = run.phase === 'go' ? 'rgba(46, 242, 164, 0.16)' : 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = hexToRgba(accent, 0.7);
      ctx.stroke();

      if (run.phase === 'counting' || run.phase === 'armed') {
        const title = run.fakeoutFlash > 0
          ? '黄灯假闪！千万别点！'
          : (run.phase === 'armed' ? '五灯全亮！随时熄灭...' : `信号灯亮起中 (${run.litCount}/5)`);
        const sub = f1.detailMode === 'fakeout'
          ? '小心顶部黄灯晃点 · 只有红灯全灭才算 GO'
          : '盯紧下排五盏红灯 · 熄灭瞬间立刻点击';
        app.drawFittedText(ctx, title, pn.x + pn.w / 2, pn.y + 92, pn.w - 44, 56, {
          maxSize: 38,
          minSize: 26,
          weight: '800',
          color: run.fakeoutFlash > 0 ? '#ffc107' : '#ffffff',
        });
        app.drawFittedText(ctx, sub, pn.x + pn.w / 2, pn.y + 166, pn.w - 44, 44, {
          maxSize: 25,
          minSize: 20,
          weight: '600',
          color: 'rgba(255,255,255,0.78)',
        });
        drawButton(ctx, font, '红灯亮着 · 忍住别点', layout.btnMain, '#3a3f54', false, true);
      } else if (run.phase === 'go') {
        app.drawFittedText(ctx, '灭灯！立刻起跑！', pn.x + pn.w / 2, pn.y + 92, pn.w - 40, 68, {
          maxSize: 52,
          minSize: 36,
          weight: '900',
          color: '#2ef2a4',
        });
        app.drawFittedText(ctx, 'GO! GO! GO!', pn.x + pn.w / 2, pn.y + 170, pn.w - 40, 44, {
          maxSize: 32,
          minSize: 24,
          weight: '800',
          color: '#ffffff',
        });
        drawButton(ctx, font, '立刻点！', layout.btnMain, '#10b981', false, false);
      } else if (run.phase === 'jump') {
        app.drawFittedText(ctx, '抢跑犯规！', pn.x + pn.w / 2, pn.y + 84, pn.w - 40, 62, {
          maxSize: 48,
          minSize: 34,
          weight: '900',
          color: '#ff9500',
        });
        app.drawFittedText(ctx, run.jumpReason, pn.x + pn.w / 2, pn.y + 162, pn.w - 44, 46, {
          maxSize: 26,
          minSize: 21,
          weight: '600',
          color: 'rgba(255,255,255,0.9)',
        });
        drawButton(ctx, font, '重新发车再试本轮', layout.btnMain, '#ff9500', pressedKey === 'main', false);
      } else if (run.lastResult) {
        const r = run.lastResult;
        app.drawFittedText(ctx, `${r.ms} ms`, pn.x + pn.w / 2, pn.y + 72, pn.w - 40, 74, {
          maxSize: 64,
          minSize: 44,
          weight: '900',
          color: r.accent,
        });
        app.drawFittedText(ctx, `${r.tier} · 神经年龄 ${r.neuralAge} 岁`, pn.x + pn.w / 2, pn.y + 142, pn.w - 40, 44, {
          maxSize: 29,
          minSize: 22,
          weight: '800',
          color: '#ffffff',
        });
        app.drawFittedText(ctx, r.comment, pn.x + pn.w / 2, pn.y + 196, pn.w - 44, 42, {
          maxSize: 23,
          minSize: 19,
          weight: '500',
          color: 'rgba(255,255,255,0.84)',
        });

        const nextLabel = f1.detailMode === 'qualifying'
          ? (f1.detailRounds.length >= TOTAL_ROUNDS ? '生成 F1 车手认证证书 →' : `下一轮发车 (${f1.detailRounds.length + 1}/${TOTAL_ROUNDS}) →`)
          : '继续挑战反晃点连胜 →';
        drawButton(ctx, font, nextLabel, layout.btnMain, r.accent, pressedKey === 'main', false);
      }
    },
  };

  function drawModeTab(ctx, font, label, rect, accent, active) {
    roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 24);
    ctx.fillStyle = active ? hexToRgba(accent, 0.30) : 'rgba(255,255,255,0.075)';
    ctx.fill();
    ctx.lineWidth = active ? 2.5 : 1.5;
    ctx.strokeStyle = active ? accent : 'rgba(255,255,255,0.20)';
    ctx.stroke();

    app.drawFittedText(ctx, label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1, rect.w - 20, rect.h - 14, {
      maxSize: 26,
      minSize: 20,
      weight: active ? '800' : '600',
      color: active ? '#ffffff' : 'rgba(255,255,255,0.72)',
    });
  }

  function renderCertificate(ctx, font, sum) {
    const c = layout.certRect;
    const g = sum.grade;

    roundedRect(ctx, c.x, c.y, c.w, c.h, 34);
    ctx.fillStyle = 'rgba(255,255,255,0.085)';
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = hexToRgba(g.accent, 0.78);
    ctx.stroke();

    drawPill(ctx, font, 'F1 排位赛 5 轮认证', c.x + c.w / 2, c.y + 46, 42, g.accent);

    app.drawFittedText(ctx, `${sum.avg} ms`, c.x + c.w / 2, c.y + 128, c.w - 40, 80, {
      maxSize: 70,
      minSize: 48,
      weight: '900',
      color: g.accent,
    });
    app.drawFittedText(ctx, `${g.tier} · 神经年龄 ${g.neuralAge} 岁`, c.x + c.w / 2, c.y + 202, c.w - 40, 48, {
      maxSize: 34,
      minSize: 24,
      weight: '800',
      color: '#ffffff',
    });

    const lines = [
      `5 轮平均反应：${sum.avg} ms（击败 ${g.beatPct}% 玩家）`,
      `本场最快单发：${sum.best} ms`,
      `5 轮明细：${sum.rounds.join(' / ')} ms`,
      `历史最佳纪录：${f1.archive.bestMs} ms`,
    ];
    for (let i = 0; i < lines.length; i++) {
      app.drawFittedText(ctx, lines[i], c.x + c.w / 2, c.y + 278 + i * 54, c.w - 50, 42, {
        maxSize: 26,
        minSize: 20,
        weight: '600',
        color: 'rgba(242,246,255,0.9)',
      });
    }

    app.drawFittedText(ctx, g.comment, c.x + c.w / 2, c.y + c.h - 48, c.w - 52, 54, {
      maxSize: 25,
      minSize: 20,
      weight: '700',
      color: g.accent,
    });

    drawButton(ctx, font, '再跑一场 5 轮排位赛', layout.btnCertReplay, g.accent, pressedKey === 'replay', false);
  }
}
