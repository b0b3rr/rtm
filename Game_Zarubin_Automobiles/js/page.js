// Общее для страниц меню, правил, результата и рейтинга.
const Page = {
  LEADERS_LIMIT: 5,   // сколько лучших игроков показывается в каждой таблице

  // Страница доступна только после ввода имени.
  requireUser() {
    const user = Store.currentUser();
    if (!user) { location.replace('index.html'); return null; }
    const name = Util.$('headerPlayer');
    if (name) name.textContent = user.name;
    const out = Util.$('logoutBtn');
    if (out) out.addEventListener('click', () => { Store.logout(); location.href = 'index.html'; });
    return user;
  },

  // Короткий рейтинг режима (для меню).
  miniLeaders(el, mode, currentName) {
    const list = Store.leaders(mode, Page.LEADERS_LIMIT);
    if (!list.length) { el.innerHTML = '<p class="muted small">Пока нет результатов. Стань первым!</p>'; return; }
    el.innerHTML = list.map((u, i) =>
      '<div class="mini-row' + (u.name === currentName ? ' me' : '') + '"><span>' + String(i + 1).padStart(2, '0') + ' · ' +
      Util.escapeHTML(u.name) + '</span><b>' + MODES_INFO[mode].format(u.records[mode]) + '</b></div>').join('');
  },

  // Полная таблица режима (для страницы рейтинга).
  leadersTable(mode, currentName) {
    const list = Store.leaders(mode, Page.LEADERS_LIMIT);
    const rows = list.length
      ? list.map((u, i) => '<tr' + (u.name === currentName ? ' class="me"' : '') + '><td>' + String(i + 1).padStart(2, '0') + '</td><td>' +
          Util.escapeHTML(u.name) + '</td><td><b>' + MODES_INFO[mode].format(u.records[mode]) + '</b></td></tr>').join('')
      : '<tr><td colspan="3" class="empty">Результатов пока нет</td></tr>';
    return '<table class="leaderboard"><thead><tr><th>МЕСТО</th><th>ИГРОК</th><th>' +
      MODES_INFO[mode].recordName.toUpperCase() + '</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
};
