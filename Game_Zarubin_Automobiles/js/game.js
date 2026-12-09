// Контроллер заезда (страница game.html): отсчёт, игровой цикл, пауза, ограничение по времени,
// ввод мышью и сохранение результата. Правила самих режимов лежат в classic.js, race.js, obstacles.js.
(() => {
  'use strict';
  const $ = Util.$;

  const user = Store.currentUser();
  if (!user) { location.replace('index.html'); return; }

  const params = new URLSearchParams(location.search);
  const modeId = MODE_ORDER.includes(params.get('mode')) ? params.get('mode') : 'classic';
  const info = MODES_INFO[modeId];
  const factories = { classic: ClassicMode, race: RaceMode, obstacles: ObstaclesMode };

  // Фаза заезда: 'countdown' -> 'running' <-> 'paused' -> 'done'
  let phase = 'countdown';
  let elapsed = 0;            // игровое время (на паузе не растёт)
  let lastStamp = 0;
  let finishReason = null;    // когда не null — заезд пора завершать
  let rafId = 0;
  let toastTimer = null, flashTimer = null, countdownTimer = null;

  // ---------- интерфейс, который получает режим ----------
  const ui = {
    playerName: user.name.toUpperCase().slice(0, 12),
    set(id, text) { const el = $(id); if (el && el.textContent !== text) el.textContent = text; },
    attr(id, name, value) { const el = $(id); if (el) el.setAttribute(name, value); },
    cls(id, name, on) { const el = $(id); if (el) el.classList.toggle(name, on); },
    disable(id, value) { const el = $(id); if (el) el.disabled = value; },
    toast(text) {
      const el = $('checkpointToast');
      el.textContent = text;
      el.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
    },
    // Короткое сообщение под тахометром (подсказки по передачам).
    flash(text, good) {
      const el = $('shiftMessage');
      el.textContent = text;
      el.classList.toggle('good', !!good);
      el.classList.add('visible');
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { el.classList.remove('visible'); flashTimer = null; }, 1800);
    },
    flashing() { return $('shiftMessage').classList.contains('visible'); },
    finish(reason) { if (!finishReason) finishReason = reason; }
  };

  // ---------- подготовка страницы ----------
  document.title = 'Автомобили — ' + info.name;
  $('modeTag').textContent = 'УРОВЕНЬ ' + info.level + ' · ' + info.name.toUpperCase();
  $('playerTag').textContent = user.name;
  $('trackHint').textContent = info.hint;
  $('controlTip').textContent = info.hint;
  // Показываем только те элементы интерфейса, которые нужны текущему режиму.
  document.querySelectorAll('[data-modes]').forEach(el => {
    if (!el.dataset.modes.split(' ').includes(modeId)) el.classList.add('hidden');
  });
  if (modeId === 'obstacles') { $('legendRival').classList.add('hidden'); }

  const canvas = $('gameCanvas');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width; H = rect.height;
    canvas.width = Math.max(1, Math.floor(W * dpr));
    canvas.height = Math.max(1, Math.floor(H * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);

  const game = factories[modeId].create(ui);
  ui.set('timerValue', '00:00 / ' + Util.formatTime(info.timeLimit));

  // ---------- игровой цикл ----------
  function frame(stamp) {
    rafId = requestAnimationFrame(frame);
    if (!lastStamp) lastStamp = stamp;
    const dt = Math.min((stamp - lastStamp) / 1000, 0.05);   // ограничиваем dt, чтобы после «залипания» вкладки машины не прыгали
    lastStamp = stamp;

    if (phase === 'running') {
      elapsed += dt;
      game.update(dt, elapsed);
      if (!finishReason && elapsed >= info.timeLimit) finishReason = 'time';   // ограничение игры по времени
      ui.set('timerValue', Util.formatTime(elapsed) + ' / ' + Util.formatTime(info.timeLimit));
      $('timerBox').classList.toggle('warn', info.timeLimit - elapsed < 10);
      if (finishReason) { endRound(); return; }
    }
    game.draw(ctx, W, H);
  }

  function endRound() {
    phase = 'done';
    cancelAnimationFrame(rafId);
    const result = game.result(finishReason, elapsed);
    Store.saveResult(modeId, result);           // сохраняем в localStorage и сразу открываем страницу результата
    location.href = 'result.html';
  }

  // ---------- обратный отсчёт 3 → 2 → 1 → СТАРТ ----------
  function startCountdown() {
    const overlay = $('countdownOverlay');
    const number = $('countdownNumber');
    const steps = ['3', '2', '1', 'СТАРТ!'];
    let i = 0;
    overlay.classList.remove('hidden');
    number.textContent = steps[0];
    (function tick() {
      countdownTimer = setTimeout(() => {
        i++;
        if (i < steps.length) { number.textContent = steps[i]; tick(); return; }
        overlay.classList.add('hidden');
        phase = 'running';
      }, i === steps.length - 1 ? 500 : 750);
    })();
  }

  // ---------- пауза ----------
  function pause() {
    if (phase !== 'running') return;
    phase = 'paused';
    dragging = false; canvas.classList.remove('dragging');
    Input.clear();
    if (game.onPause) game.onPause();
    $('pauseOverlay').classList.remove('hidden');
  }
  function resume() {
    if (phase !== 'paused') return;
    phase = 'running';
    $('pauseOverlay').classList.add('hidden');
  }
  $('pauseBtn').addEventListener('click', pause);
  $('resumeBtn').addEventListener('click', resume);
  // Выход без сохранения: результат незавершённого заезда не записывается.
  $('quitBtn').addEventListener('click', () => { phase = 'done'; clearTimeout(countdownTimer); cancelAnimationFrame(rafId); location.href = 'menu.html'; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // ---------- клавиатура ----------
  document.addEventListener('keydown', e => {
    if (e.code === 'Escape') { phase === 'paused' ? resume() : pause(); return; }
    if (phase !== 'running') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();  // чтобы страница не прокручивалась
    if (game.onKey) game.onKey(e);
  });
  if ($('gearUpBtn')) {
    $('gearUpBtn').addEventListener('click', () => { if (phase === 'running') game.shift(1); });
    $('gearDownBtn').addEventListener('click', () => { if (phase === 'running') game.shift(-1); });
  }

  // ---------- мышь: перетаскивание автомобиля ----------
  let dragging = false, lastX = 0;
  canvas.addEventListener('pointerdown', e => {
    if (phase !== 'running' || !game.dragBy) return;
    const rect = canvas.getBoundingClientRect();
    const w = game.playerWorld();
    const p = Render.toScreen(w.x, w.y);                     // где машина сейчас на экране
    if (Math.abs(e.clientX - rect.left - p.x) < 50 && Math.abs(e.clientY - rect.top - p.y) < 65) {
      dragging = true;
      lastX = e.clientX;
      canvas.classList.add('dragging');
      canvas.setPointerCapture(e.pointerId);
      $('trackHint').classList.add('hidden');
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging || phase !== 'running') return;
    game.dragBy(e.clientX - lastX);
    lastX = e.clientX;
  });
  function release() { dragging = false; canvas.classList.remove('dragging'); }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);

  // Для режимов без мыши подсказку на трассе убираем после первого нажатия клавиши.
  document.addEventListener('keydown', () => { if (!game.dragBy) $('trackHint').classList.add('hidden'); }, { once: true });

  // ---------- старт ----------
  rafId = requestAnimationFrame(frame);
  startCountdown();
})();
