// Режим 1 «Классика»: газ повторными нажатиями пробела + коробка передач.
// Нужно проходить контрольные арки в тот же момент, что и автопилот.
// Результат — сумма разниц времени (меньше — лучше).
const ClassicMode = (() => {
  const GEAR_MAX_KMH = [40, 65, 90, 115, 145];   // предел скорости каждой из 5 передач
  const KMH = 0.72;                               // 1 px/с = 0.72 км/ч
  const RPM_IDLE = 900, RPM_REDLINE = 7000;
  const RPM_LOW_ZONE = 2800, RPM_HIGH_ZONE = 5200; // границы зон тахометра
  const TAP_WINDOW = 1.2;                         // за какое время считаем частоту нажатий, с
  const TAP_POWER = 85;                           // скорость (px/с) за каждое «нажатие в секунду»
  // Автопилот: параметры бывшего «сложного» уровня.
  const RIVAL = { minSpeed: 62, maxSpeed: 142, changeMin: 0.9, changeMax: 2.5, strongChange: 0.46 };
  const LANE_MIN = -58, LANE_MAX = -12;           // где можно двигать машину игрока (полоса слева)
  const RIVAL_L = 35;                             // автопилот едет по правой полосе
  const GRACE = 10;                               // сколько секунд даётся игроку после финиша соперника

  const gearLimit = g => GEAR_MAX_KMH[g - 1] / KMH;                       // предел скорости передачи в px/с
  const rpmFor = (speed, gear) => Math.round(RPM_IDLE + Util.clamp(speed / gearLimit(gear), 0, 1) * (RPM_REDLINE - RPM_IDLE));
  const zoneFor = rpm => rpm < RPM_LOW_ZONE ? 'low' : rpm > RPM_HIGH_ZONE ? 'high' : 'middle';

  function create(ui) {
    const length = Util.random(4200, 4700);
    const track = Track.generate(length);
    const gateCount = Util.randomInt(6, 8);
    const gates = [];                                    // расстояния до арок; последняя «арка» — финиш
    for (let i = 1; i <= gateCount; i++) gates.push(length * i / (gateCount + 1));
    gates.push(length);
    const last = gates.length - 1;

    const player = { s: 0, l: -35, speed: 0, gear: 1 };
    const rival = { s: 0, speed: 0, target: 0, accel: 0, nextChange: 0 };
    rival.target = Util.random(RIVAL.minSpeed, RIVAL.maxSpeed);
    rival.speed = rival.target;
    rival.accel = Util.random(44, 62);
    rival.nextChange = Util.random(RIVAL.changeMin, RIVAL.changeMax);

    const playerTimes = gates.map(() => null);           // когда игрок прошёл каждую арку
    const rivalTimes = gates.map(() => null);            // когда соперник прошёл каждую арку
    const reported = gates.map(() => false);             // для этой арки уже показана разница
    let totalDelta = 0;                                  // сумма разниц по уже сравнённым аркам
    let taps = [];                                       // моменты нажатий пробела
    let clock = 0;

    ui.set('gateValue', '0 / ' + gateCount);
    ui.set('lastDelta', 'Последняя арка: —');
    ui.set('totalErrorValue', '0.00 с');
    ui.set('spaceRateValue', '0');

    // ---------- коробка передач ----------
    function shift(dir) {
      const next = player.gear + dir;
      if (next < 1 || next > GEAR_MAX_KMH.length) {
        ui.flash(dir > 0 ? 'Уже включена высшая передача' : 'Уже включена первая передача');
        return;
      }
      const zone = zoneFor(rpmFor(player.speed, player.gear));
      if (zone === 'low' && dir > 0) { ui.flash('Обороты слишком низкие · сначала понизь передачу ↓'); return; }
      if (zone === 'high' && dir < 0) { ui.flash('Обороты высокие · понижать нельзя, нажми ↑'); return; }
      if (dir < 0 && rpmFor(player.speed, next) >= RPM_REDLINE) { ui.flash('Слишком высокие обороты для понижения передачи'); return; }
      player.gear = next;
      ui.flash((dir > 0 ? 'Передача повышена · ' : 'Передача понижена · ') + next, true);
    }

    function onKey(e) {
      if (e.repeat) return;                              // удержание пробела не считается нажатиями
      if (e.code === 'Space') taps.push(clock);
      else if (e.code === 'ArrowUp') shift(1);
      else if (e.code === 'ArrowDown') shift(-1);
    }

    // ---------- обновление ----------
    // Время, когда машина пересекла арку внутри кадра (по линейной интерполяции).
    function crossTime(prevS, s, gate, t, dt) { return (t - dt) + dt * (gate - prevS) / (s - prevS); }

    function stepRival(dt, t) {
      if (t >= rival.nextChange) {
        const mid = (RIVAL.minSpeed + RIVAL.maxSpeed) / 2;
        if (Math.random() < RIVAL.strongChange) {         // резкий манёвр: скорость из противоположной половины диапазона
          rival.target = rival.speed < mid ? Util.random(mid + 5, RIVAL.maxSpeed) : Util.random(RIVAL.minSpeed, mid - 5);
        } else {
          rival.target = Util.random(RIVAL.minSpeed, RIVAL.maxSpeed);
        }
        rival.accel = Util.random(44, 68);
        rival.nextChange = t + Util.random(RIVAL.changeMin, RIVAL.changeMax);
      }
      const diff = rival.target - rival.speed;
      rival.speed += Util.clamp(diff, -rival.accel * dt, rival.accel * dt);
    }

    function update(dt, t) {
      clock = t;
      // --- игрок: частота нажатий задаёт тягу, передача ограничивает скорость ---
      taps = taps.filter(x => t - x <= TAP_WINDOW);
      const tapsPerSecond = taps.length / TAP_WINDOW;
      const limit = gearLimit(player.gear);
      const targetSpeed = Math.min(limit, tapsPerSecond * TAP_POWER);
      const diff = targetSpeed - player.speed;
      const accel = diff >= 0 ? 92 : 34;                  // разгоняемся быстрее, чем тормозим накатом
      player.speed = Util.clamp(player.speed + Util.clamp(diff, -accel * dt, accel * dt), 0, limit);
      const prevPlayerS = player.s;
      player.s += player.speed * dt;

      // --- соперник ---
      stepRival(dt, t);
      const prevRivalS = rival.s;
      rival.s = Math.min(length, rival.s + rival.speed * dt);

      // --- арки ---
      gates.forEach((g, i) => {
        if (playerTimes[i] === null && player.s >= g) playerTimes[i] = crossTime(prevPlayerS, player.s, g, t, dt);
        if (rivalTimes[i] === null && rival.s >= g) rivalTimes[i] = crossTime(prevRivalS, rival.s, g, t, dt);
        if (!reported[i] && playerTimes[i] !== null && rivalTimes[i] !== null) {
          reported[i] = true;
          const delta = Math.abs(playerTimes[i] - rivalTimes[i]);
          totalDelta += delta;
          ui.set('lastDelta', 'Последняя арка: ' + Util.seconds(delta));
          ui.toast((i === last ? 'ФИНИШ' : 'АРКА ' + String(i + 1).padStart(2, '0')) + ' · Δ ' + delta.toFixed(2) + ' СЕК');
        }
      });

      // --- табло ---
      const passed = playerTimes.slice(0, gateCount).filter(x => x !== null).length;
      ui.set('gateValue', passed + ' / ' + gateCount);
      ui.set('totalErrorValue', totalDelta.toFixed(2) + ' с');
      ui.set('spaceRateValue', String(Math.round(tapsPerSecond * 10) / 10));
      ui.set('speedValue', String(Math.round(player.speed * KMH)));
      updateGearHud();

      // --- конец заезда ---
      if (playerTimes[last] !== null) { ui.finish('player'); return; }
      if (rivalTimes[last] !== null && t >= rivalTimes[last] + GRACE) ui.finish('rival');
    }

    function updateGearHud() {
      const rpm = rpmFor(player.speed, player.gear);
      const zone = zoneFor(rpm);
      ui.set('rpmValue', rpm.toLocaleString('ru-RU'));
      ui.attr('tachNeedle', 'transform', 'rotate(' + (-90 + (rpm - RPM_IDLE) / (RPM_REDLINE - RPM_IDLE) * 180) + ' 80 78)');
      ui.set('gearValue', String(player.gear));
      ui.set('gearLimitValue', 'до ' + GEAR_MAX_KMH[player.gear - 1] + ' км/ч');
      ui.disable('gearUpBtn', zone === 'low' || player.gear >= GEAR_MAX_KMH.length);
      ui.disable('gearDownBtn', zone === 'high' || player.gear <= 1);
      ui.cls('rpmValue', 'rpm-high', rpm >= RPM_HIGH_ZONE);
      ui.cls('rpmValue', 'rpm-red', rpm >= 6600);
      if (!ui.flashing()) {
        ui.set('shiftMessage',
          zone === 'low' ? (player.gear > 1 ? 'Низкие обороты · понизь передачу ↓' : 'Низкие обороты · продолжай разгон')
          : zone === 'middle' ? 'Рабочий диапазон · можно ↑ или ↓'
          : (player.gear < GEAR_MAX_KMH.length ? 'Высокие обороты · повысь передачу ↑' : 'Высокие обороты · высшая передача'));
      }
    }
    updateGearHud();

    // ---------- рисование ----------
    function camS() { return player.s + Util.clamp((rival.s - player.s) * 0.4, -60, 150); }

    function draw(ctx, w, h) {
      const cs = camS();
      Render.begin(ctx, w, h, track, cs);
      Render.road(ctx, track, cs);
      Render.startLine(ctx, track);
      gates.forEach((g, i) => {
        if (g < cs - 300 || g > cs + 900) return;
        if (i === last) Render.finishLine(ctx, track, g); else Render.gate(ctx, track, g, i + 1);
      });
      const r = Render.car(ctx, track, rival.s, RIVAL_L, '#d7e1df', false);
      Render.label(r.x, r.y, 'AUTOPILOT', '#dce4e0', 44);
      const p = Render.car(ctx, track, player.s, player.l, '#ff9417', true);
      Render.label(p.x, p.y, ui.playerName, '#ffb04a', 44);
      Render.end(ctx);
    }

    // ---------- итог ----------
    function result(reason, elapsed) {
      const rows = [];
      let total = 0;
      for (let i = 0; i < gates.length; i++) {
        const p = playerTimes[i];
        let r = rivalTimes[i];
        let delta = 0, status = '';
        if (p !== null && r === null) {                     // соперник ещё не доехал — оцениваем по его скорости
          r = elapsed + Math.max(0, gates[i] - rival.s) / Math.max(40, rival.speed);
          status = 'оценка';
        }
        if (p !== null && r !== null) delta = Math.abs(p - r);
        else if (p === null && r !== null) { delta = Math.max(0, elapsed - r); status = 'пропуск'; }  // штраф за опоздание
        else status = 'не пройдена';
        total += delta;
        rows.push({ label: i === last ? 'Финиш' : 'Арка ' + (i + 1), delta, status });
      }
      const passed = playerTimes.slice(0, gateCount).filter(x => x !== null).length;
      return {
        value: total, time: elapsed, reason,
        stats: { gateCount, passed, missed: gateCount - passed, finishReached: playerTimes[last] !== null, rows }
      };
    }

    return {
      track, length, usesMouse: true,
      update, draw, result, onKey, shift,
      playerWorld: () => Track.toWorld(track, player.s, player.l),
      dragBy(dx) { player.l = Util.clamp(player.l + dx, LANE_MIN, LANE_MAX); },
      onPause() { taps = []; }
    };
  }

  return { create };
})();
