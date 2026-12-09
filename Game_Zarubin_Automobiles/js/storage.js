// Профили игроков, рекорды и последний результат (localStorage, формат JSON).
//
// Структура хранилища:
// {
//   version: 2,
//   currentUser: "ключ профиля" | null,
//   users: { "ключ": { name, rounds, records: { classic, race, obstacles } } },
//   lastResult: { ... } | null      <- по нему страница результата показывает итог заезда
// }
const Store = (() => {
  const KEY = 'automobiles_game_v2';
  const OLD_KEY = 'automobiles_game_v1'; // прежняя версия: { users: { key: { name, best, bestDifficulty, rounds } } }
  const VERSION = 2;

  function emptyStore() { return { version: VERSION, currentUser: null, users: {}, lastResult: null }; }
  function numberOrNull(v) { return typeof v === 'number' && Number.isFinite(v) ? v : null; }

  // Приводим любую запись профиля к актуальному виду (защита от старых и битых данных).
  function normalizeUser(u) {
    if (!u || typeof u.name !== 'string' || !u.name) return null;
    const r = u.records && typeof u.records === 'object' ? u.records : {};
    return {
      name: u.name,
      rounds: Number.isFinite(u.rounds) ? u.rounds : 0,
      records: { classic: numberOrNull(r.classic), race: numberOrNull(r.race), obstacles: numberOrNull(r.obstacles) }
    };
  }

  // Перенос профилей из первой версии игры. Старый рекорд относился к уровню сложности;
  // «Классикой» стал только самый сложный уровень, поэтому переносим только его.
  function migrateOld() {
    const result = emptyStore();
    try {
      const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');
      if (!old || typeof old.users !== 'object') return result;
      Object.keys(old.users).forEach(k => {
        const o = old.users[k];
        if (!o || typeof o.name !== 'string') return;
        const user = normalizeUser({
          name: o.name,
          rounds: o.rounds,
          records: { classic: o.bestDifficulty === 'hard' ? o.best : null }
        });
        if (user) result.users[Util.nameKey(o.name)] = user;
      });
    } catch (_) { /* старых данных нет или они повреждены */ }
    return result;
  }

  function load() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (_) { return emptyStore(); }
    if (raw === null) return migrateOld();
    try {
      const parsed = JSON.parse(raw);
      const result = emptyStore();
      if (parsed && typeof parsed.users === 'object' && parsed.users) {
        Object.keys(parsed.users).forEach(k => {
          const user = normalizeUser(parsed.users[k]);
          if (user) result.users[k] = user;
        });
      }
      if (typeof parsed.currentUser === 'string' && result.users[parsed.currentUser]) result.currentUser = parsed.currentUser;
      if (parsed.lastResult && typeof parsed.lastResult === 'object') result.lastResult = parsed.lastResult;
      return result;
    } catch (_) { return emptyStore(); }
  }

  let data = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (_) { /* хранилище недоступно */ } }

  // ---- вход и регистрация ----
  function currentUser() { return data.currentUser ? data.users[data.currentUser] : null; }

  function register(rawName) {
    const name = Util.cleanName(rawName);
    if (!name) return { ok: false, error: 'Введи имя для нового профиля.' };
    if (name.length < 2) return { ok: false, error: 'Имя должно содержать не менее двух символов.' };
    if (name.length > 18) return { ok: false, error: 'Максимальная длина имени — 18 символов.' };
    const key = Util.nameKey(name);
    if (data.users[key]) return { ok: false, error: 'Это имя уже занято. Попробуй войти.' };
    data.users[key] = { name, rounds: 0, records: { classic: null, race: null, obstacles: null } };
    data.currentUser = key;
    save();
    return { ok: true, user: data.users[key] };
  }

  function login(rawName) {
    const name = Util.cleanName(rawName);
    if (!name) return { ok: false, error: 'Введи имя пользователя.' };
    const key = Util.nameKey(name);
    if (!data.users[key]) return { ok: false, error: 'Такого профиля нет. Сначала зарегистрируйся.' };
    data.currentUser = key;
    save();
    return { ok: true, user: data.users[key] };
  }

  function logout() { data.currentUser = null; save(); }

  // ---- рекорды ----
  // classic: меньше — лучше; race и obstacles: больше — лучше.
  function isBetter(mode, a, b) { return mode === 'classic' ? a < b : a > b; }

  // В рекорд идут: любая погрешность; только опережение (> 0); только очки > 0.
  function canBeRecord(mode, value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return false;
    return mode === 'classic' ? true : value > 0;
  }

  // Сохраняет итог заезда и возвращает запись lastResult для страницы результата.
  function saveResult(mode, result) {
    const user = currentUser();
    const last = {
      mode,
      user: user ? user.name : '—',
      value: result.value,
      time: result.time,
      reason: result.reason,
      stats: result.stats,
      improved: false,
      best: null,
      finishedAt: Date.now()
    };
    if (user) {
      user.rounds += 1;
      if (canBeRecord(mode, result.value)) {
        const current = user.records[mode];
        if (current === null || isBetter(mode, result.value, current)) {
          user.records[mode] = result.value;
          last.improved = true;
        }
      }
      last.best = user.records[mode];
    }
    data.lastResult = last;
    save();
    return last;
  }

  function lastResult() { return data.lastResult; }

  // ---- рейтинг ----
  // До `limit` лучших игроков режима: один игрок — одна строка, при равенстве — по имени.
  function leaders(mode, limit = 5) {
    return Object.values(data.users)
      .filter(u => u.records[mode] !== null)
      .sort((a, b) => {
        const diff = mode === 'classic' ? a.records[mode] - b.records[mode] : b.records[mode] - a.records[mode];
        return diff || a.name.localeCompare(b.name, 'ru');
      })
      .slice(0, limit);
  }

  // Игра пройдена, если во всех трёх режимах есть рекорд.
  function allModesDone(user) { return !!user && MODE_ORDER.every(m => user.records[m] !== null); }

  return { currentUser, register, login, logout, saveResult, lastResult, leaders, allModesDone, isBetter, canBeRecord };
})();
