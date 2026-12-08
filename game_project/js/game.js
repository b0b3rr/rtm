(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const screens = ['authScreen', 'menuScreen', 'rulesScreen', 'ratingScreen', 'playScreen', 'resultScreen'];
  const STORAGE_KEY = 'automobiles_game_v1';
  const GEAR_MAX_KMH = [40, 65, 90, 115, 145];
  const RPM_IDLE = 900;
  const RPM_REDLINE = 7000;
  // Рабочие зоны тахометра определяют допустимое направление переключения.
  const RPM_LOW_ZONE = 2800;
  const RPM_HIGH_ZONE = 5200;
  const DIFFICULTIES = {
    easy: { label: 'ЛЁГКАЯ', gates: [4, 5], minSpeed: 80, maxSpeed: 92, changeMin: 8, changeMax: 12, variation: 7 },
    // На среднем уровне автопилот чаще выбирает новые целевые скорости в широком диапазоне.
    medium: { label: 'СРЕДНЯЯ', gates: [5, 6], minSpeed: 68, maxSpeed: 126, changeMin: 2.4, changeMax: 4.8, variation: 25 },
    // На сложном уровне изменения происходят чаще, диапазон шире, а разгоны и замедления резче.
    hard: { label: 'СЛОЖНАЯ', gates: [6, 8], minSpeed: 62, maxSpeed: 142, changeMin: 0.9, changeMax: 2.5, variation: 42 }
  };
  const state = {
    user: null, difficulty: 'easy', running: false, paused: false, lastFrame: 0,
    elapsed: 0, playerProgress: 0, rivalProgress: 0, playerSpeed: 0, gear: 1, engineRpm: RPM_IDLE,
    dragging: false, lastPointerX: 0, playerLaneOffset: -49, spaceTapTimes: [], track: null, gates: [], playerGateTimes: [], rivalGateTimes: [],
    finishPlayerTime: null, finishRivalTime: null, rivalNextChange: 0, rivalTargetSpeed: 105, rivalSpeed: 105, rivalAcceleration: 24,
    toastTimer: null, shiftTimer: null, raf: 0, countdownTimer: null, roundResult: null, cameraY: 0, canvasWidth: 0, canvasHeight: 0,
    ctx: null, dragMoved: false
  };

  function loadStore() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      if (!parsed || typeof parsed !== 'object') return { users: {}, lastUser: null };
      if (!parsed.users || typeof parsed.users !== 'object') parsed.users = {};
      return parsed;
    } catch (_) { return { users: {}, lastUser: null }; }
  }
  let store = loadStore();
  function saveStore() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (_) {} }
  function cleanName(value) { return value.trim().replace(/\s+/g, ' '); }
  function normalName(value) { return cleanName(value).toLocaleLowerCase('ru'); }
  function showScreen(id) { screens.forEach(s => $(s).classList.toggle('hidden', s !== id)); window.scrollTo({ top: 0, behavior: 'instant' }); }
  function setAuthMessage(text, good = false) { $('authMessage').textContent = text; $('authMessage').style.color = good ? '#9bd3a5' : '#ffb36b'; }
  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }
  function formatError(seconds) { return `${Math.max(0, seconds).toFixed(2)} с`; }
  function currentUserRecord() { return state.user ? store.users[normalName(state.user)] : null; }

  function enterUser(name) {
    state.user = name;
    store.lastUser = name;
    saveStore();
    updateMenu();
    showScreen('menuScreen');
  }
  $('loginBtn').addEventListener('click', () => {
    const name = cleanName($('usernameInput').value);
    if (!name) return setAuthMessage('Введи имя пользователя.');
    const record = store.users[normalName(name)];
    if (!record) return setAuthMessage('Такого профиля нет. Сначала зарегистрируйся.');
    enterUser(record.name);
  });
  $('registerBtn').addEventListener('click', () => {
    const name = cleanName($('usernameInput').value);
    if (!name) return setAuthMessage('Введи имя для нового профиля.');
    if (name.length < 2) return setAuthMessage('Имя должно содержать не менее двух символов.');
    if (name.length > 18) return setAuthMessage('Максимальная длина имени — 18 символов.');
    if (store.users[normalName(name)]) return setAuthMessage('Это имя уже занято. Попробуй войти.');
    store.users[normalName(name)] = { name, best: null, bestDifficulty: null, rounds: 0 };
    saveStore();
    enterUser(name);
  });
  $('usernameInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('loginBtn').click(); });
  $('logoutBtn').addEventListener('click', () => { state.user = null; $('usernameInput').value = ''; setAuthMessage(''); showScreen('authScreen'); });

  function getLeaders() {
    return Object.values(store.users).filter(u => Number.isFinite(u.best)).sort((a, b) => a.best - b.best || a.name.localeCompare(b.name, 'ru')).slice(0, 5);
  }
  function updateMenu() {
    $('menuPlayerName').textContent = state.user || '—';
    const user = currentUserRecord();
    $('personalBest').textContent = user && Number.isFinite(user.best) ? user.best.toFixed(2) + ' с' : '—';
    const leaders = getLeaders();
    $('menuTopList').innerHTML = leaders.length ? leaders.map((u, i) => `<div class="mini-row"><span>${String(i + 1).padStart(2, '0')} · ${escapeHTML(u.name)}</span><b>${u.best.toFixed(2)} с</b></div>`).join('') : '<p class="muted" style="font-size:11px">Пока нет результатов. Стань первым!</p>';
  }
  function escapeHTML(str) { return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function updateLeaderboard() {
    const leaders = getLeaders();
    $('leaderboardBody').innerHTML = leaders.length ? leaders.map((u, i) => `<tr><td>${String(i + 1).padStart(2, '0')}</td><td>${escapeHTML(u.name)}</td><td>${u.bestDifficulty ? DIFFICULTIES[u.bestDifficulty].label : '—'}</td><td><b>${u.best.toFixed(2)} с</b></td></tr>`).join('') : '<tr><td colspan="4" style="text-align:center;color:#8b9494;padding:30px">Рейтинг пока пуст. Сыграй первый раунд!</td></tr>';
  }
  $('rulesBtn').addEventListener('click', () => showScreen('rulesScreen'));
  $('ratingBtn').addEventListener('click', () => { updateLeaderboard(); showScreen('ratingScreen'); });
  document.querySelectorAll('.back-menu').forEach(b => b.addEventListener('click', () => { updateMenu(); showScreen('menuScreen'); }));

  function random(min, max) { return min + Math.random() * (max - min); }
  function randomInt(min, max) { return Math.floor(random(min, max + 1)); }
  function createTrack(difficulty) {
    const cfg = DIFFICULTIES[difficulty];
    const gateCount = randomInt(cfg.gates[0], cfg.gates[1]);
    const length = random(4200, 4700);
    const points = [];
    const step = 75;
    let x = 0;
    let drift = 0;
    const lateralLimit = Math.min(145, Math.max(35, window.innerWidth * 0.16));
    for (let y = -100; y <= length + 150; y += step) {
      drift = Math.max(-1, Math.min(1, drift + random(-0.45, 0.45)));
      x += drift * random(9, 17);
      x = Math.max(-lateralLimit, Math.min(lateralLimit, x));
      if (Math.random() < 0.17) drift *= -0.5;
      points.push({ x, y });
    }
    const gatePositions = [];
    for (let i = 1; i <= gateCount; i++) gatePositions.push(length * i / (gateCount + 1));
    return { points, length, gatePositions, gateCount };
  }
  function centerAt(progress) {
    const pts = state.track.points;
    const y = Math.max(pts[0].y, Math.min(pts[pts.length - 1].y, progress));
    let i = Math.floor((y - pts[0].y) / 75);
    i = Math.max(0, Math.min(pts.length - 2, i));
    const a = pts[i], b = pts[i + 1];
    const t = Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y)));
    const smooth = t * t * (3 - 2 * t);
    const x = a.x + (b.x - a.x) * smooth;
    const dx = (b.x - a.x) / (b.y - a.y);
    return { x, y, angle: Math.atan2(dx, 1) };
  }

  function resizeCanvas() {
    const canvas = $('gameCanvas');
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.canvasWidth = rect.width; state.canvasHeight = rect.height;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    state.ctx = canvas.getContext('2d');
    state.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawGame();
  }
  function worldToScreen(point) { return { x: state.canvasWidth / 2 + point.x, y: point.y - state.cameraY }; }
  function drawRoadPath(ctx, camera) {
    const pts = state.track.points;
    const visible = pts.filter(p => p.y > camera - 130 && p.y < camera + state.canvasHeight + 130);
    if (visible.length < 2) return;
    const path = new Path2D();
    visible.forEach((p, i) => { const s = worldToScreen(p); if (i === 0) path.moveTo(s.x, s.y); else path.lineTo(s.x, s.y); });
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#71806f'; ctx.lineWidth = 210; ctx.stroke(path);
    ctx.strokeStyle = '#343b38'; ctx.lineWidth = 198; ctx.stroke(path);
    ctx.strokeStyle = '#222927'; ctx.lineWidth = 3; ctx.stroke(path);
    // Outer shoulder texture and road edges
    ctx.strokeStyle = '#a0a18a'; ctx.lineWidth = 5; ctx.stroke(path);
    ctx.strokeStyle = '#343b38'; ctx.lineWidth = 198; ctx.stroke(path);
    ctx.strokeStyle = '#c9c4a8'; ctx.lineWidth = 2; ctx.setLineDash([18, 18]);
    const lanePath = new Path2D();
    visible.forEach((p, i) => { const s = worldToScreen(p); if (i === 0) lanePath.moveTo(s.x, s.y); else lanePath.lineTo(s.x, s.y); });
    ctx.stroke(lanePath); ctx.setLineDash([]);
    // road side edge lines
    [-1, 1].forEach(side => {
      const edge = new Path2D();
      visible.forEach((p, i) => { const s = worldToScreen(p); const q = { x: s.x + side * 96, y: s.y }; if (i === 0) edge.moveTo(q.x, q.y); else edge.lineTo(q.x, q.y); });
      ctx.strokeStyle = '#d1c9a9'; ctx.lineWidth = 3; ctx.stroke(edge);
    });
  }
  function drawGate(ctx, progress, index, isFinish = false) {
    const p = centerAt(progress); const s = worldToScreen(p); const w = 188;
    if (s.y < -50 || s.y > state.canvasHeight + 50) return;
    ctx.save();
    ctx.translate(s.x, s.y); ctx.rotate(-p.angle);
    ctx.strokeStyle = isFinish ? '#f5f0d7' : '#e5e5d7'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-w/2, 0); ctx.lineTo(-w/2, -17); ctx.quadraticCurveTo(-w/2, -30, -w/2+14, -30); ctx.lineTo(w/2-14, -30); ctx.quadraticCurveTo(w/2, -30, w/2, -17); ctx.lineTo(w/2, 0); ctx.stroke();
    ctx.strokeStyle = isFinish ? '#ff9417' : '#a9b5ad'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-w/2, -1); ctx.lineTo(w/2, -1); ctx.stroke();
    ctx.fillStyle = '#0c1110'; ctx.font = 'bold 10px Segoe UI'; ctx.textAlign = 'center'; ctx.fillText(isFinish ? 'FINISH' : String(index + 1).padStart(2, '0'), 0, -39);
    ctx.restore();
  }
  function drawCar(ctx, progress, lane, color, label, player = false) {
    const p = centerAt(progress); const s = worldToScreen(p); const laneOffset = player ? state.playerLaneOffset : lane * 49;
    ctx.save(); ctx.translate(s.x + laneOffset, s.y); ctx.rotate(-p.angle);
    ctx.shadowColor = '#0009'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 5;
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(-15, -27, 30, 54, 8); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.fillStyle = player ? '#63350d' : '#485251'; ctx.beginPath(); ctx.roundRect(-10, -15, 20, 23, 5); ctx.fill();
    ctx.fillStyle = player ? '#ffd08a' : '#dbe6e4'; ctx.beginPath(); ctx.roundRect(-9, -21, 18, 8, 3); ctx.fill();
    ctx.fillStyle = '#161a19'; ctx.fillRect(-18, -17, 4, 11); ctx.fillRect(14, -17, 4, 11); ctx.fillRect(-18, 12, 4, 10); ctx.fillRect(14, 12, 4, 10);
    ctx.fillStyle = '#fff4d6'; ctx.fillRect(-10, -26, 6, 3); ctx.fillRect(4, -26, 6, 3);
    ctx.fillStyle = '#fa5144'; ctx.fillRect(-10, 23, 6, 3); ctx.fillRect(4, 23, 6, 3);
    ctx.restore();
    ctx.save(); ctx.font = 'bold 9px Segoe UI'; ctx.textAlign = 'center'; ctx.fillStyle = player ? '#ffb04a' : '#dce4e0'; ctx.fillText(label, s.x + laneOffset, s.y + 43); ctx.restore();
  }
  function drawGame() {
    const ctx = state.ctx; if (!ctx || !state.track) return;
    const w = state.canvasWidth, h = state.canvasHeight;
    ctx.clearRect(0, 0, w, h);
    const bg = ctx.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#24362a'); bg.addColorStop(1, '#17251d'); ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // grass flecks
    ctx.fillStyle = '#ffffff08';
    for (let i = 0; i < 80; i++) { const x = (i * 97) % w; const y = (i * 131 + (state.cameraY * .25)) % h; ctx.fillRect(x, y, 2, 2); }
    drawRoadPath(ctx, state.cameraY);
    state.track.gatePositions.forEach((p, i) => drawGate(ctx, p, i));
    drawGate(ctx, state.track.length, state.track.gateCount, true);
    // start marker
    drawGate(ctx, 0, -1, false);
    drawCar(ctx, state.rivalProgress, 1, '#d7e1df', 'AUTOPILOT');
    drawCar(ctx, state.playerProgress, -1, '#ff9417', state.user ? state.user.toUpperCase().slice(0, 12) : 'YOU', true);
  }

  function beginRound() {
    state.difficulty = document.querySelector('input[name="difficulty"]:checked').value;
    state.track = createTrack(state.difficulty);
    state.gates = [...state.track.gatePositions, state.track.length];
    state.playerGateTimes = Array(state.gates.length).fill(null);
    state.rivalGateTimes = Array(state.gates.length).fill(null);
    state.elapsed = 0; state.playerProgress = 0; state.rivalProgress = 0; state.playerSpeed = 0; state.gear = 1; state.engineRpm = RPM_IDLE;
    state.dragging = false; state.playerLaneOffset = -49; state.spaceTapTimes = []; state.finishPlayerTime = null; state.finishRivalTime = null;
    const cfg = DIFFICULTIES[state.difficulty];
    state.rivalTargetSpeed = random(cfg.minSpeed, cfg.maxSpeed);
    state.rivalSpeed = state.rivalTargetSpeed;
    state.rivalAcceleration = state.difficulty === 'easy' ? 16 : state.difficulty === 'medium' ? random(30, 43) : random(42, 62);
    state.rivalNextChange = random(cfg.changeMin, cfg.changeMax);
    state.paused = false; state.running = false; state.lastFrame = 0; state.roundResult = null; state.rivalDeadline = null; state._toastDone = [];
    clearTimeout(state.countdownTimer);
    $('lastDelta').textContent = 'Последняя арка: —'; $('totalErrorValue').textContent = '0.00 с'; $('gateValue').textContent = `0 / ${state.track.gateCount}`;
    $('spaceRateValue').textContent = '0';
    updateTransmissionHud();
    $('shiftMessage').textContent = 'Низкие обороты: ↓ · рабочие: ↑ / ↓ · высокие: ↑';
    $('speedValue').textContent = '0'; $('timerValue').textContent = '00:00'; $('trackHint').classList.remove('hidden');
    $('pauseOverlay').classList.add('hidden'); $('pauseBtn').disabled = false;
    showScreen('playScreen');
    requestAnimationFrame(() => { resizeCanvas(); state.cameraY = -state.canvasHeight * .72; drawGame(); startCountdown(); });
  }

  function startCountdown() {
    const overlay = $('countdownOverlay');
    const number = $('countdownNumber');
    let count = 3;
    overlay.classList.remove('hidden');
    number.textContent = String(count);
    const tick = () => {
      count -= 1;
      if (count > 0) { number.textContent = String(count); state.countdownTimer = setTimeout(tick, 750); }
      else {
        number.textContent = 'GO!';
        state.countdownTimer = setTimeout(() => {
          overlay.classList.add('hidden');
          state.running = true; state.lastFrame = 0;
          state.raf = requestAnimationFrame(loop);
        }, 500);
      }
    };
    state.countdownTimer = setTimeout(tick, 750);
  }

  $('startGameBtn').addEventListener('click', beginRound);
  $('againBtn').addEventListener('click', beginRound);
  $('resultMenuBtn').addEventListener('click', () => { updateMenu(); showScreen('menuScreen'); });

  function loop(timestamp) {
    if (!state.running) return;
    if (!state.lastFrame) state.lastFrame = timestamp;
    const dt = Math.min((timestamp - state.lastFrame) / 1000, 0.05);
    state.lastFrame = timestamp;
    if (!state.paused) updateGame(dt);
    drawGame();
    state.raf = requestAnimationFrame(loop);
  }
  function updateGame(dt) {
    state.elapsed += dt;
    const cfg = DIFFICULTIES[state.difficulty];
    // Частота нажатий пробела задаёт тягу, а передача ограничивает скорость.
    const tapWindow = 1.2;
    state.spaceTapTimes = state.spaceTapTimes.filter(t => state.elapsed - t <= tapWindow);
    const tapsPerSecond = state.spaceTapTimes.length / tapWindow;
    const gearLimit = gearLimitInternal(state.gear);
    const targetPlayerSpeed = Math.min(gearLimit, tapsPerSecond * 85);
    const speedDiff = targetPlayerSpeed - state.playerSpeed;
    const playerAcceleration = speedDiff >= 0 ? 92 : 34;
    state.playerSpeed += Math.sign(speedDiff) * Math.min(Math.abs(speedDiff), playerAcceleration * dt);
    state.playerSpeed = Math.max(0, Math.min(gearLimit, state.playerSpeed));
    state.engineRpm = calculateRpm();
    $('spaceRateValue').textContent = String(Math.round(tapsPerSecond * 10) / 10);
    updateTransmissionHud();
    state.playerProgress += state.playerSpeed * dt;

    if (state.elapsed >= state.rivalNextChange) {
      if (state.difficulty === 'easy') {
        // На лёгком уровне скорость меняется плавно и в небольших пределах.
        state.rivalTargetSpeed = Math.max(cfg.minSpeed, Math.min(cfg.maxSpeed,
          state.rivalTargetSpeed + random(-cfg.variation, cfg.variation)));
        state.rivalAcceleration = 16;
      } else {
        // Средний и сложный уровни получают новую цель из широкого диапазона,
        // а не просто немного отклоняются от предыдущей скорости.
        const midpoint = (cfg.minSpeed + cfg.maxSpeed) / 2;
        const strongChangeChance = state.difficulty === 'medium' ? 0.28 : 0.46;
        if (Math.random() < strongChangeChance) {
          // Резкий манёвр по темпу: автопилот выбирает скорость из противоположной
          // половины диапазона относительно текущей скорости.
          const movingUp = state.rivalSpeed < midpoint;
          state.rivalTargetSpeed = movingUp
            ? random(midpoint + 5, cfg.maxSpeed)
            : random(cfg.minSpeed, midpoint - 5);
        } else {
          state.rivalTargetSpeed = random(cfg.minSpeed, cfg.maxSpeed);
        }
        state.rivalAcceleration = state.difficulty === 'medium' ? random(30, 46) : random(44, 68);
      }
      state.rivalNextChange = state.elapsed + random(cfg.changeMin, cfg.changeMax);
    }
    const rivalDiff = state.rivalTargetSpeed - state.rivalSpeed;
    state.rivalSpeed += Math.sign(rivalDiff) * Math.min(Math.abs(rivalDiff), state.rivalAcceleration * dt);
    state.rivalProgress += state.rivalSpeed * dt;
    state.rivalProgress = Math.min(state.track.length, state.rivalProgress);
    state.playerProgress = Math.min(state.track.length, state.playerProgress);

    recordGateCrossings('player'); recordGateCrossings('rival');
    if (state.playerProgress >= state.track.length && state.finishPlayerTime === null) {
      state.finishPlayerTime = state.elapsed;
      finishRound('player'); return;
    }
    if (state.rivalProgress >= state.track.length && state.finishRivalTime === null) {
      state.finishRivalTime = state.elapsed;
      state.rivalProgress = state.track.length;
      // Player gets a ten-second window after rival finish.
      if (state.finishPlayerTime === null) state.rivalDeadline = state.elapsed + 10;
    }
    if (state.finishRivalTime !== null && state.finishPlayerTime === null && state.elapsed >= state.rivalDeadline) {
      finishRound('rival'); return;
    }
    // 60 seconds is a target duration, not a hard timeout.
    state.cameraY = Math.max(-state.canvasHeight * .72, (state.playerProgress + state.rivalProgress) / 2 - state.canvasHeight * .58);
    updateHud();
  }
  function recordGateCrossings(which) {
    const progress = which === 'player' ? state.playerProgress : state.rivalProgress;
    const times = which === 'player' ? state.playerGateTimes : state.rivalGateTimes;
    for (let i = 0; i < state.gates.length; i++) {
      if (times[i] === null && progress >= state.gates[i]) {
        times[i] = state.elapsed;
        if (which === 'player' && i < state.track.gateCount) {
          const rivalTime = state.rivalGateTimes[i];
          if (rivalTime !== null) showCheckpointToast(i, Math.abs(times[i] - rivalTime));
          $('gateValue').textContent = `${i + 1} / ${state.track.gateCount}`;
          $('lastDelta').textContent = `Последняя арка: ${rivalTime === null ? 'ожидаем соперника' : formatError(Math.abs(times[i] - rivalTime))}`;
        }
      }
    }
    // If player crossed first, update the corresponding delta once rival crosses later.
    if (which === 'rival') {
      for (let i = 0; i < state.track.gateCount; i++) {
        if (state.rivalGateTimes[i] !== null && state.playerGateTimes[i] !== null && !state._toastDone?.[i]) {
          if (!state._toastDone) state._toastDone = [];
          state._toastDone[i] = true;
          showCheckpointToast(i, Math.abs(state.playerGateTimes[i] - state.rivalGateTimes[i]));
          $('lastDelta').textContent = `Последняя арка: ${formatError(Math.abs(state.playerGateTimes[i] - state.rivalGateTimes[i]))}`;
        }
      }
    }
  }
  function showCheckpointToast(index, delta) {
    const toast = $('checkpointToast');
    toast.textContent = `АРКА ${String(index + 1).padStart(2, '0')} · Δ ${delta.toFixed(2)} СЕК`;
    toast.classList.add('show'); clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove('show'), 1900);
  }
  function gearLimitKmh(gear) { return GEAR_MAX_KMH[gear - 1]; }
  function gearLimitInternal(gear) { return gearLimitKmh(gear) / 0.72; }
  function calculateRpmFor(speed, gear) {
    const ratio = Math.max(0, Math.min(1, speed / gearLimitInternal(gear)));
    return Math.round(RPM_IDLE + ratio * (RPM_REDLINE - RPM_IDLE));
  }
  function calculateRpm() {
    return calculateRpmFor(state.playerSpeed, state.gear);
  }
  function getRpmZone(rpm = state.engineRpm) {
    if (rpm < RPM_LOW_ZONE) return 'low';
    if (rpm > RPM_HIGH_ZONE) return 'high';
    return 'middle';
  }
  function updateTransmissionHud() {
    state.engineRpm = calculateRpm();
    $('rpmValue').textContent = state.engineRpm.toLocaleString('ru-RU');
    const angle = -90 + ((state.engineRpm - RPM_IDLE) / (RPM_REDLINE - RPM_IDLE)) * 180;
    $('tachNeedle').setAttribute('transform', `rotate(${angle} 80 78)`);
    $('gearValue').textContent = String(state.gear);
    $('gearLimitValue').textContent = `до ${gearLimitKmh(state.gear)} км/ч`;

    const zone = getRpmZone();
    const canShiftUp = zone !== 'low' && state.gear < GEAR_MAX_KMH.length;
    const canShiftDown = zone !== 'high' && state.gear > 1;
    $('gearUpBtn').disabled = !canShiftUp;
    $('gearDownBtn').disabled = !canShiftDown;
    $('gearUpBtn').title = zone === 'low'
      ? 'Обороты слишком низкие: сначала понизь передачу'
      : 'Повысить передачу (↑)';
    $('gearDownBtn').title = zone === 'high'
      ? 'Обороты высокие: сначала повысь передачу'
      : 'Понизить передачу (↓)';

    const face = $('rpmValue');
    face.classList.toggle('rpm-high', state.engineRpm >= RPM_HIGH_ZONE);
    face.classList.toggle('rpm-red', state.engineRpm >= 6600);

    const message = $('shiftMessage');
    if (!message.classList.contains('visible')) {
      if (zone === 'low') {
        message.textContent = state.gear > 1
          ? 'Низкие обороты · понизь передачу ↓'
          : 'Низкие обороты · продолжай разгон';
      } else if (zone === 'middle') {
        message.textContent = 'Рабочий диапазон · можно ↑ или ↓';
      } else {
        message.textContent = state.gear < GEAR_MAX_KMH.length
          ? 'Высокие обороты · повысь передачу ↑'
          : 'Высокие обороты · высшая передача';
      }
    }
  }
  function showShiftMessage(message, good = false) {
    const el = $('shiftMessage');
    el.textContent = message;
    el.classList.toggle('good', good);
    el.classList.add('visible');
    clearTimeout(state.shiftTimer);
    state.shiftTimer = setTimeout(() => el.classList.remove('visible'), 1800);
  }
  function shiftGear(direction) {
    if (!state.running || state.paused) return;
    const nextGear = state.gear + direction;
    if (nextGear < 1 || nextGear > GEAR_MAX_KMH.length) {
      showShiftMessage(direction > 0 ? 'Уже включена высшая передача' : 'Уже включена первая передача');
      return;
    }

    const zone = getRpmZone(calculateRpm());
    // В левой зоне тахометра разрешено только понижение передачи.
    if (zone === 'low' && direction > 0) {
      showShiftMessage('Обороты слишком низкие · сначала понизь передачу ↓');
      return;
    }
    // В правой зоне тахометра разрешено только повышение передачи.
    if (zone === 'high' && direction < 0) {
      showShiftMessage('Обороты высокие · понижай передачу нельзя, нажми ↑');
      return;
    }
    // Не допускаем перекрут двигателя при понижении.
    if (direction < 0 && calculateRpmFor(state.playerSpeed, nextGear) >= RPM_REDLINE) {
      showShiftMessage('Слишком высокие обороты для понижения передачи');
      return;
    }

    state.gear = nextGear;
    showShiftMessage(
      direction > 0 ? `Передача повышена · ${state.gear}` : `Передача понижена · ${state.gear}`,
      true
    );
    updateTransmissionHud();
  }

  function updateHud() {
    $('timerValue').textContent = formatTime(state.elapsed);
    $('speedValue').textContent = String(Math.round(state.playerSpeed * 0.72));
    const matched = state.playerGateTimes.slice(0, state.track.gateCount).filter(v => v !== null).length;
    $('gateValue').textContent = `${matched} / ${state.track.gateCount}`;
    let partial = 0;
    for (let i = 0; i < state.track.gateCount; i++) {
      const a = state.playerGateTimes[i], b = state.rivalGateTimes[i];
      if (a !== null && b !== null) partial += Math.abs(a - b);
    }
    $('totalErrorValue').textContent = partial.toFixed(2) + ' с';
  }

  function finalizeScore(reason) {
    const finishIndex = state.gates.length - 1;
    if (state.finishPlayerTime !== null) state.playerGateTimes[finishIndex] = state.finishPlayerTime;
    if (state.finishRivalTime !== null) state.rivalGateTimes[finishIndex] = state.finishRivalTime;
    else if (state.finishPlayerTime !== null) {
      state.rivalGateTimes[finishIndex] = state.elapsed + Math.max(0, state.track.length - state.rivalProgress) / Math.max(40, state.rivalSpeed);
    }
    const rows = [];
    let total = 0, passed = 0, missed = 0;
    for (let i = 0; i < state.gates.length; i++) {
      const playerTime = state.playerGateTimes[i];
      const rivalTime = state.rivalGateTimes[i];
      let delta = 0, status = 'Сопоставлено';
      if (playerTime !== null && rivalTime !== null) {
        delta = Math.abs(playerTime - rivalTime); passed++;
      } else if (playerTime === null && rivalTime !== null) {
        delta = Math.max(0, state.elapsed - rivalTime); missed++; status = 'Пропуск';
      } else if (playerTime !== null && rivalTime === null) {
        // Estimate the opponent's crossing time for a checkpoint still ahead when the player wins.
        const predictedRivalTime = state.elapsed + Math.max(0, state.gates[i] - state.rivalProgress) / Math.max(40, state.rivalSpeed);
        delta = Math.abs(playerTime - predictedRivalTime); status = 'Оценка соперника'; passed++;
      } else {
        status = 'Не пройдена'; missed++;
      }
      total += delta;
      rows.push({ label: i === finishIndex ? 'Финиш' : `Арка ${i + 1}`, delta, status });
    }
    return { total, passed: Math.min(passed, state.track.gateCount), missed: Math.max(0, missed - (state.playerGateTimes[finishIndex] === null ? 1 : 0)), rows, reason };
  }
  function finishRound(reason) {
    if (!state.running) return;
    state.running = false; state.paused = false; cancelAnimationFrame(state.raf);
    state.dragging = false; $('gameCanvas').classList.remove('dragging');
    const result = finalizeScore(reason);
    state.roundResult = result;
    const user = currentUserRecord();
    if (user) {
      user.rounds = (user.rounds || 0) + 1;
      const improved = !Number.isFinite(user.best) || result.total < user.best;
      if (improved) { user.best = result.total; user.bestDifficulty = state.difficulty; }
      saveStore();
      $('recordNotice').textContent = improved ? '✦ Новый личный рекорд!' : `Личный рекорд: ${user.best.toFixed(2)} с`;
    }
    $('resultDifficulty').textContent = DIFFICULTIES[state.difficulty].label;
    $('resultTitle').textContent = result.total < 3 ? 'Почти идеальный заезд.' : result.total < 7 ? 'Отличная точность.' : 'Заезд завершён.';
    $('resultSubtitle').textContent = reason === 'player' ? 'Ты первым пересёк финиш. Время тоже учтено в результате.' : 'Соперник финишировал раньше, время на завершение заезда истекло.';
    $('resultScore').innerHTML = `${result.total.toFixed(2)} <small>с</small>`;
    $('resultPassed').textContent = `${result.passed} / ${state.track.gateCount}`;
    $('resultMissed').textContent = String(result.missed);
    $('resultTime').textContent = formatTime(state.elapsed);
    $('resultFinish').textContent = reason === 'player' ? 'Игрок' : 'Автопилот';
    $('checkpointBreakdown').innerHTML = result.rows.map(r => `<span class="breakdown-item">${r.label}: <b>${r.delta.toFixed(2)} с</b></span>`).join('');
    updateMenu(); showScreen('resultScreen');
  }

  function pauseGame() {
    if (!state.running || state.paused) return;
    state.paused = true; state.dragging = false; state.spaceTapTimes = [];
    $('gameCanvas').classList.remove('dragging'); $('pauseOverlay').classList.remove('hidden');
  }
  function resumeGame() {
    if (!state.running || !state.paused) return;
    state.paused = false; state.lastFrame = 0; $('pauseOverlay').classList.add('hidden');
  }
  $('pauseBtn').addEventListener('click', pauseGame);
  $('resumeBtn').addEventListener('click', resumeGame);
  $('quitBtn').addEventListener('click', () => {
    state.running = false; state.paused = false; clearTimeout(state.countdownTimer); cancelAnimationFrame(state.raf);
    $('pauseOverlay').classList.add('hidden'); $('countdownOverlay').classList.add('hidden');
    updateMenu(); showScreen('menuScreen');
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.running) { state.paused ? resumeGame() : pauseGame(); return; }
    if (!state.running || state.paused) return;
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) state.spaceTapTimes.push(state.elapsed);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!e.repeat) shiftGear(1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!e.repeat) shiftGear(-1);
    }
  });
  $('gearUpBtn').addEventListener('click', () => shiftGear(1));
  $('gearDownBtn').addEventListener('click', () => shiftGear(-1));

  const canvas = $('gameCanvas');
  canvas.addEventListener('pointerdown', e => {
    if (!state.running || state.paused) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const car = centerAt(state.playerProgress); const screen = worldToScreen(car);
    const carX = screen.x + state.playerLaneOffset;
    if (Math.abs(x - carX) < 48 && Math.abs(y - screen.y) < 58) {
      state.dragging = true;
      state.lastPointerX = e.clientX;
      canvas.classList.add('dragging');
      canvas.setPointerCapture(e.pointerId);
      $('trackHint').classList.add('hidden');
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (!state.dragging || state.paused) return;
    const dx = e.clientX - state.lastPointerX;
    state.lastPointerX = e.clientX;
    // Мышь отвечает за положение машины внутри своей полосы, но не за скорость.
    state.playerLaneOffset = Math.max(-82, Math.min(-16, state.playerLaneOffset + dx));
  });
  function releasePointer() { state.dragging = false; canvas.classList.remove('dragging'); }
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('lostpointercapture', releasePointer);

  window.addEventListener('resize', () => { if (! $('playScreen').classList.contains('hidden')) resizeCanvas(); });
  // Restore the last profile when the page is opened again.
  if (store.lastUser && store.users[normalName(store.lastUser)]) {
    $('usernameInput').value = store.lastUser;
    enterUser(store.users[normalName(store.lastUser)].name);
  } else {
    showScreen('authScreen');
  }
})();

