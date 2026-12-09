// Режим 3 «Препятствия»: машина едет сама, игрок двигает её мышью влево/вправо.
// Результат — очки: +10 за конус, +20 за выбоину, −15 за выезд за дорогу.
const ObstaclesMode = (() => {
  const KMH = 0.72;
  const POINTS = { cone: 10, pothole: 20 };
  const OFF_ROAD_PENALTY = 15;   // штраф очков за выезд
  const STUN = 1.0;              // сколько секунд машина стоит после столкновения
  const ACCEL = 70;              // разгон, px/с²
  const EDGE = Track.ROAD_HALF;                    // центр машины за краем дороги — выезд
  const SIZE = { cone: { rs: 10, rl: 10 }, pothole: { rs: 14, rl: 19 } };   // полуразмеры препятствий (вдоль и поперёк дороги)

  function create(ui) {
    const length = Util.random(5500, 6500);
    const track = Track.generate(length);
    const player = { s: 0, l: 0, speed: 0, stun: 0 };

    // Препятствия: на разных участках трассы и с разным смещением от центра дороги.
    const obstacles = [];
    for (let s = 500; s < length - 300; s += Util.random(130, 230)) {
      const type = Math.random() < 0.6 ? 'cone' : 'pothole';
      obstacles.push({ type, s, l: Util.random(-52, 52), rs: SIZE[type].rs, rl: SIZE[type].rl, state: 'new' });
    }

    let score = 0, collisions = 0, offRoads = 0, offCooldown = 0;
    const popups = [];           // всплывающие надписи «+10», «−15» ...

    ui.set('scoreValue', '0');

    // Скорость растёт по ходу трассы: чем дальше, тем быстрее.
    const maxSpeed = s => 150 + 70 * Math.min(1, s / length);

    function popup(text, color, s, l) { popups.push({ text, color, s, l, age: 0 }); }

    function update(dt) {
      // --- движение вперёд (автоматически) ---
      if (player.stun > 0) {
        player.stun = Math.max(0, player.stun - dt);
        player.speed = 0;
      } else {
        player.speed = Math.min(maxSpeed(player.s), player.speed + ACCEL * dt);
      }
      player.s += player.speed * dt;

      // --- столкновения и объезд ---
      for (const o of obstacles) {
        if (o.state !== 'new') continue;
        if (Math.abs(o.s - player.s) < Track.CAR_HL - 4 + o.rs && Math.abs(o.l - player.l) < Track.CAR_HW + o.rl - 2) {
          o.state = 'hit';
          collisions++;
          player.speed = 0;
          player.stun = STUN;
          popup('СТОЛКНОВЕНИЕ', '#ff7a6b', player.s, player.l);
        } else if (player.s - Track.CAR_HL > o.s + o.rs) {      // проехали мимо, не задев
          o.state = 'passed';
          score += POINTS[o.type];
          popup('+' + POINTS[o.type], '#9bd3a5', player.s, player.l);
        }
      }

      // --- выезд за дорогу: штраф один раз, машина возвращается на дорогу ---
      offCooldown = Math.max(0, offCooldown - dt);
      if (Math.abs(player.l) > EDGE && offCooldown === 0) {
        offRoads++;
        score = Math.max(0, score - OFF_ROAD_PENALTY);
        offCooldown = 1;                                          // пока он не истёк, повторно очки не списываются
        player.l = Math.sign(player.l) * (Track.ROAD_HALF - 25);
        popup('−' + OFF_ROAD_PENALTY, '#ff7a6b', player.s, player.l);
        ui.toast('ВЫЕЗД ЗА ДОРОГУ · −' + OFF_ROAD_PENALTY + ' ОЧКОВ');
      }

      popups.forEach(p => { p.age += dt; });
      while (popups.length && popups[0].age > 0.9) popups.shift();

      ui.set('scoreValue', String(score));
      ui.set('speedValue', String(Math.round(player.speed * KMH)));
      if (player.s >= length) ui.finish('finish');
    }

    function draw(ctx, w, h) {
      Render.begin(ctx, w, h, track, player.s);
      Render.road(ctx, track, player.s);
      Render.startLine(ctx, track);
      Render.finishLine(ctx, track, length);
      obstacles.forEach(o => {
        if (o.s < player.s - 250 || o.s > player.s + 800) return;
        if (o.type === 'cone') Render.cone(ctx, track, o.s, o.l); else Render.pothole(ctx, track, o.s, o.l);
      });
      const p = Render.car(ctx, track, player.s, player.l, player.stun > 0 ? '#c9633a' : '#ff9417', true);
      Render.label(p.x, p.y, ui.playerName, '#ffb04a', 44);
      popups.forEach(pp => {
        const w2 = Track.toWorld(track, pp.s, pp.l);
        Render.label(w2.x, w2.y, pp.text, pp.color, -40 - pp.age * 45);
      });
      Render.end(ctx);
    }

    function result(reason, elapsed) {
      const count = (type, state) => obstacles.filter(o => o.type === type && (!state || o.state === state)).length;
      return {
        value: score, time: elapsed, reason,
        stats: {
          conesPassed: count('cone', 'passed'), conesTotal: count('cone'),
          potholesPassed: count('pothole', 'passed'), potholesTotal: count('pothole'),
          collisions, offRoads
        }
      };
    }

    return {
      track, length, usesMouse: true,
      update, draw, result,
      playerWorld: () => Track.toWorld(track, player.s, player.l),
      dragBy(dx) { player.l = Util.clamp(player.l + dx, -(Track.ROAD_HALF + 14), Track.ROAD_HALF + 14); },
      onPause() {}
    };
  }

  return { create };
})();
