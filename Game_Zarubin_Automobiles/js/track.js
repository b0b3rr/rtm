// Генерация трассы и геометрия дороги (общая для всех трёх режимов).
//
// Идея: дорога — это линия из точек, стоящих друг от друга на равном расстоянии STEP.
// Для каждой точки хранится: x, y (положение), th (угол направления) и curv (кривизна).
// Любой объект на дороге задаётся двумя числами:
//   s — расстояние от старта вдоль дороги (px),
//   l — смещение от центра дороги: 0 — центр, минус — влево, плюс — вправо.
// Из пары (s, l) всегда можно получить точку на экране, поэтому машины, арки и
// препятствия «едут по дороге» даже на поворотах.
const Track = (() => {
  const STEP = 8;          // расстояние между соседними точками дороги, px
  const BACK = 70;         // сколько точек дороги лежит ДО старта (чтобы за стартом не было пустоты)
  const TAIL = 100;        // сколько точек дороги достраиваем ПОСЛЕ финиша
  const ROAD_HALF = 75;    // половина ширины дороги, px
  const CAR_HL = 27;       // половина длины машины
  const CAR_HW = 15;       // половина ширины машины
  const MAX_ANGLE = 1.25;  // на сколько радиан дорога может отклониться от вертикали

  function generate(length) {
    const n = BACK + Math.ceil(length / STEP) + TAIL;
    const xs = new Float32Array(n), ys = new Float32Array(n);
    const th = new Float32Array(n), curv = new Float32Array(n);

    let x = 0, y = 0, theta = 0;
    let k = 0;                        // текущая кривизна (меняется плавно)
    let target = 0;                   // кривизна, к которой стремимся (0 — прямой участок)
    let left = BACK * STEP + 350;     // сколько px осталось до смены участка: сначала прямая

    for (let i = 0; i < n; i++) {
      xs[i] = x; ys[i] = y; th[i] = theta; curv[i] = k;

      // Дорога слишком сильно повернула — прерываем поворот.
      if (Math.abs(theta) > MAX_ANGLE && target !== 0) { target = 0; left = 0; }

      if (left <= 0) {
        if (target !== 0) {
          target = 0;                                   // после поворота идёт прямой участок
          left = Util.random(80, 260);
        } else {
          let dir = Math.random() < 0.5 ? -1 : 1;       // новый поворот: влево или вправо
          if (theta > 0.7) dir = -1; else if (theta < -0.7) dir = 1;  // уводим дорогу обратно к центру
          const c = Util.random(0.0045, 0.0075);        // резкость поворота (радиус 130–220 px)
          const angle = Util.random(0.5, 1.1);          // на сколько радиан повернёт дорога
          target = dir * c;
          left = angle / c;
        }
      }
      left -= STEP;
      k += (target - k) * 0.12;                         // кривизна растёт плавно => плавные переходы
      theta += k * STEP;
      x += Math.sin(theta) * STEP;
      y -= Math.cos(theta) * STEP;
    }
    return { length, n, xs, ys, th, curv };
  }

  // Номер точки (дробный) для расстояния s от старта.
  function index(track, s) { return Util.clamp(s / STEP + BACK, 0, track.n - 2); }

  // Точка дороги на расстоянии s: центр, угол, нормаль (направлена вправо) и кривизна.
  function at(track, s) {
    const f = index(track, s);
    const i = Math.floor(f), t = f - i;
    const th = track.th[i] + (track.th[i + 1] - track.th[i]) * t;
    return {
      x: track.xs[i] + (track.xs[i + 1] - track.xs[i]) * t,
      y: track.ys[i] + (track.ys[i + 1] - track.ys[i]) * t,
      th,
      nx: Math.cos(th),
      ny: Math.sin(th),
      curv: track.curv[i] + (track.curv[i + 1] - track.curv[i]) * t
    };
  }

  // Мировые координаты точки (s, l).
  function toWorld(track, s, l) {
    const p = at(track, s);
    return { x: p.x + p.nx * l, y: p.y + p.ny * l, th: p.th };
  }

  return { STEP, BACK, ROAD_HALF, CAR_HL, CAR_HW, generate, index, at, toWorld };
})();
