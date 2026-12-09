// Режим 2 «Гонка»: управление стрелками, соперник-автопилот, финиш.
// Результат — на сколько секунд игрок опередил соперника (отрицательное значение — отставание).
const RaceMode = (() => {
  const KMH = 0.72;
  const MAX_SPEED = 220;     // максимум скорости, px/с
  const ACCEL = 90;          // разгон при ↑, px/с²
  const BRAKE = 260;         // торможение при ↓
  const COAST = 45;          // замедление по инерции, когда газ отпущен
  const STEER = 120;         // скорость смещения при ←/→, px/с (отпустил клавишу — машина остаётся где была)
  const DRIFT = 0.3;         // насколько сильно в повороте сносит наружу
  const PENALTY = 2;         // штраф за выезд с дороги, с
  const EDGE = Track.ROAD_HALF;       // центр машины за краем дороги — выезд
  const METERS = 0.2;        // 1 px = 0.2 м

  function create(ui) {
    const length = Util.random(6000, 7000);
    const track = Track.generate(length);
    const player = { s: 0, l: -28, speed: 0, penalty: 0 };
    const rival = { s: 0, l: 30, speed: 0, base: Util.random(180, 205), nextChange: 3, t: 0, finishTime: null };
    let playerTime = null;
    let offRoads = 0;

    ui.set('gapValue', '0 м');

    // Соперник: едет по своей полосе, в поворотах сбрасывает скорость, время от времени меняет темп.
    // Вызывается и во время заезда, и (скрытно) после финиша игрока — чтобы узнать настоящее время соперника.
    function stepRival(dt) {
      if (rival.finishTime !== null) return;
      rival.t += dt;
      if (rival.t >= rival.nextChange) {
        rival.base = Util.random(180, 208);
        rival.nextChange = rival.t + Util.random(3, 6);
      }
      const curveAhead = Math.abs(Track.at(track, rival.s + 70).curv);
      const target = rival.base * (1 - Math.min(0.32, curveAhead * 45));
      rival.speed += Util.clamp(target - rival.speed, -90 * dt, 70 * dt);
      const prev = rival.s;
      rival.s += rival.speed * dt;
      rival.l = 30 + 20 * Math.sin(rival.s / 300);       // лёгкое «покачивание», но всегда внутри дороги
      if (rival.s >= length) {
        rival.finishTime = (rival.t - dt) + dt * (length - prev) / (rival.s - prev);
        rival.s = length;
      }
    }

    function update(dt, t) {
      // --- игрок ---
      if (player.penalty > 0) {
        // Штраф: стоим, машину плавно возвращает на дорогу.
        player.penalty = Math.max(0, player.penalty - dt);
        player.speed = 0;
        const back = Util.clamp(player.l, -35, 35);
        player.l += Util.clamp(back - player.l, -80 * dt, 80 * dt);
      } else {
        const k = Input.down;
        if (k.has('ArrowUp')) player.speed += ACCEL * dt; else player.speed -= COAST * dt;
        if (k.has('ArrowDown')) player.speed -= BRAKE * dt;
        player.speed = Util.clamp(player.speed, 0, MAX_SPEED);
        const steer = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0);
        const drift = -Track.at(track, player.s).curv * player.speed * player.speed * DRIFT;   // снос наружу поворота
        player.l += (steer * STEER + drift) * dt;
        if (Math.abs(player.l) > EDGE) {
          offRoads++;
          player.penalty = PENALTY;
          player.speed = 0;
          ui.toast('ВЫЕЗД ЗА ДОРОГУ · ШТРАФ ' + PENALTY + ' С');
        }
      }
      const prevS = player.s;
      player.s += player.speed * dt;

      // --- соперник ---
      stepRival(dt);

      // --- табло ---
      const gap = Math.round((player.s - rival.s) * METERS);
      ui.set('speedValue', String(Math.round(player.speed * KMH)));
      ui.set('gapValue', gap === 0 ? 'рядом' : (gap > 0 ? 'впереди +' : 'позади −') + Math.abs(gap) + ' м');

      // --- финиш ---
      if (player.s >= length) {
        playerTime = (t - dt) + dt * (length - prevS) / (player.s - prevS);
        player.s = length;
        ui.finish('finish');
      }
    }

    function draw(ctx, w, h) {
      Render.begin(ctx, w, h, track, player.s);
      Render.road(ctx, track, player.s);
      Render.startLine(ctx, track);
      Render.finishLine(ctx, track, length);
      const r = Render.car(ctx, track, rival.s, rival.l, '#d7e1df', false);
      Render.label(r.x, r.y, 'AUTOPILOT', '#dce4e0', 44);
      const p = Render.car(ctx, track, player.s, player.l, '#ff9417', true);
      Render.label(p.x, p.y, player.penalty > 0 ? 'ШТРАФ ' + player.penalty.toFixed(1) + ' с' : ui.playerName,
        player.penalty > 0 ? '#ff7a6b' : '#ffb04a', 44);
      Render.end(ctx);
    }

    function result(reason, elapsed) {
      const stats = { playerTime: null, rivalTime: null, offRoads, penaltyTime: offRoads * PENALTY };
      if (reason !== 'finish') {            // время вышло, игрок не доехал — результат не засчитывается
        stats.rivalTime = rival.finishTime;
        return { value: null, time: elapsed, reason, stats };
      }
      // Игрок финишировал первым? Тогда доезжаем за соперника «за кадром» — его время должно быть настоящим.
      for (let i = 0; rival.finishTime === null && i < 4000; i++) stepRival(0.05);
      stats.playerTime = playerTime;
      stats.rivalTime = rival.finishTime;
      return { value: rival.finishTime - playerTime, time: playerTime, reason, stats };
    }

    return {
      track, length, usesMouse: false,
      update, draw, result,
      onPause() {}
    };
  }

  return { create };
})();
