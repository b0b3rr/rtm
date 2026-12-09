// Отрисовка: камера, дорога, машины, арки, препятствия.
//
// Камера привязана к дороге: она стоит в точке дороги с расстоянием camS и повёрнута так,
// чтобы дорога впереди всегда шла вверх экрана. Поэтому «влево/вправо» на экране — это
// всегда «влево/вправо по дороге», и мышь можно использовать напрямую.
const Render = (() => {
  const cam = { x: 0, y: 0, th: 0, ax: 0, ay: 0 };
  let labels = [];

  // Мировая точка -> точка на экране (поворот на -th вокруг камеры).
  function toScreen(x, y) {
    const dx = x - cam.x, dy = y - cam.y;
    const c = Math.cos(cam.th), s = Math.sin(cam.th);
    return { x: cam.ax + dx * c + dy * s, y: cam.ay - dx * s + dy * c };
  }

  // Начало кадра: фон, затем включаем камеру. Дальше рисуем в мировых координатах.
  function begin(ctx, w, h, track, camS) {
    const p = Track.at(track, camS);
    cam.x = p.x; cam.y = p.y; cam.th = p.th; cam.ax = w / 2; cam.ay = h * 0.68;
    labels = [];

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1f3025';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cam.ax, cam.ay);
    ctx.rotate(-cam.th);
    ctx.translate(-cam.x, -cam.y);
    grass(ctx, w, h);
  }

  // Конец кадра: выключаем камеру и пишем подписи (они должны быть неповёрнутыми).
  function end(ctx) {
    ctx.restore();
    ctx.font = 'bold 10px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    labels.forEach(l => {
      const p = toScreen(l.x, l.y);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, p.x, p.y + l.dy);
    });
  }

  function label(x, y, text, color, dy) { labels.push({ x, y, text, color, dy: dy || 0 }); }

  // Случайное, но всегда одинаковое число для клетки (i, j): трава не «мерцает».
  function hash(i, j) {
    let n = Math.imul(i, 374761393) + Math.imul(j, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  // Точки травы на земле — по ним видно, что мы едем и поворачиваем.
  function grass(ctx, w, h) {
    const cell = 70, r = Math.hypot(w, h) * 0.75;
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    const i0 = Math.floor((cam.x - r) / cell), i1 = Math.ceil((cam.x + r) / cell);
    const j0 = Math.floor((cam.y - r) / cell), j1 = Math.ceil((cam.y + r) / cell);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        ctx.fillRect(i * cell + hash(i, j) * cell, j * cell + hash(j, i) * cell, 3, 3);
      }
    }
  }

  // Дорога: широкая линия по центру трассы, поверх неё линии поуже.
  function road(ctx, track, camS) {
    const i0 = Math.max(0, Math.floor(Track.index(track, camS - 650)));
    const i1 = Math.min(track.n - 1, Math.ceil(Track.index(track, camS + 800)));
    const path = new Path2D();
    for (let i = i0; i <= i1; i++) {
      if (i === i0) path.moveTo(track.xs[i], track.ys[i]); else path.lineTo(track.xs[i], track.ys[i]);
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    const W = Track.ROAD_HALF * 2;
    ctx.strokeStyle = '#7a806d'; ctx.lineWidth = W + 18; ctx.stroke(path);   // обочина
    ctx.strokeStyle = '#d8d2b4'; ctx.lineWidth = W;      ctx.stroke(path);   // боковые линии
    ctx.strokeStyle = '#343b38'; ctx.lineWidth = W - 8;  ctx.stroke(path);   // асфальт
    ctx.strokeStyle = '#c9c4a8'; ctx.lineWidth = 2;
    ctx.setLineDash([18, 18]);
    ctx.lineDashOffset = ((i0 - Track.BACK) * Track.STEP) % 36;              // штрихи не «ползут» при прокрутке
    ctx.stroke(path);
    ctx.setLineDash([]);
  }

  // Любой объект рисуем в своей системе координат: центр в точке (s, l), «верх» — по ходу дороги.
  function inFrame(ctx, track, s, l, draw) {
    const p = Track.toWorld(track, s, l);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.th);
    draw();
    ctx.restore();
    return p;
  }

  function startLine(ctx, track) {
    inFrame(ctx, track, 0, 0, () => {
      ctx.fillStyle = '#e9e6d8';
      ctx.fillRect(-Track.ROAD_HALF, -3, Track.ROAD_HALF * 2, 6);
    });
  }

  // Финиш: шахматная полоса поперёк дороги.
  function finishLine(ctx, track, s) {
    const p = inFrame(ctx, track, s, 0, () => {
      const cells = 12, cw = (Track.ROAD_HALF * 2) / cells;
      for (let k = 0; k < cells; k++) {
        for (let row = 0; row < 2; row++) {
          ctx.fillStyle = (k + row) % 2 ? '#111' : '#f5f0d7';
          ctx.fillRect(-Track.ROAD_HALF + k * cw, -8 + row * 8, cw, 8);
        }
      }
    });
    label(p.x, p.y, 'FINISH', '#ffb04a', -16);
  }

  // Контрольная арка: перекладина над дорогой и две стойки.
  function gate(ctx, track, s, number) {
    const half = Track.ROAD_HALF + 10;
    const p = inFrame(ctx, track, s, 0, () => {
      ctx.strokeStyle = '#e5e5d7'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(-half, 0); ctx.lineTo(half, 0); ctx.stroke();
      ctx.strokeStyle = '#ff9417'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-half, 0); ctx.lineTo(half, 0); ctx.stroke();
      ctx.fillStyle = '#e5e5d7';
      [-half, half].forEach(x => { ctx.beginPath(); ctx.arc(x, 0, 6, 0, Math.PI * 2); ctx.fill(); });
    });
    label(p.x, p.y, String(number).padStart(2, '0'), '#f4f0e0', -14);
  }

  function car(ctx, track, s, l, color, isPlayer) {
    return inFrame(ctx, track, s, l, () => {
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.roundRect(-15, -27, 30, 54, 8); ctx.fill();
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.fillStyle = isPlayer ? '#63350d' : '#485251';                 // салон
      ctx.beginPath(); ctx.roundRect(-10, -15, 20, 23, 5); ctx.fill();
      ctx.fillStyle = isPlayer ? '#ffd08a' : '#dbe6e4';                 // лобовое стекло
      ctx.beginPath(); ctx.roundRect(-9, -21, 18, 8, 3); ctx.fill();
      ctx.fillStyle = '#161a19';                                        // колёса
      ctx.fillRect(-18, -17, 4, 11); ctx.fillRect(14, -17, 4, 11);
      ctx.fillRect(-18, 12, 4, 10); ctx.fillRect(14, 12, 4, 10);
      ctx.fillStyle = '#fff4d6'; ctx.fillRect(-10, -26, 6, 3); ctx.fillRect(4, -26, 6, 3);   // фары
      ctx.fillStyle = '#fa5144'; ctx.fillRect(-10, 23, 6, 3); ctx.fillRect(4, 23, 6, 3);     // стоп-сигналы
    });
  }

  function cone(ctx, track, s, l) {
    inFrame(ctx, track, s, l, () => {
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(2, 3, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f4f0e0'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
    });
  }

  function pothole(ctx, track, s, l) {
    inFrame(ctx, track, s, l, () => {
      ctx.fillStyle = '#5c635d'; ctx.beginPath(); ctx.ellipse(0, 0, 19, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0d100f'; ctx.beginPath(); ctx.ellipse(1, 1, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
    });
  }

  return { cam, toScreen, begin, end, label, road, startLine, finishLine, gate, car, cone, pothole };
})();
