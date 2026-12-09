// Небольшие вспомогательные функции, общие для всех страниц.
const Util = {
  $(id) { return document.getElementById(id); },

  random(min, max) { return min + Math.random() * (max - min); },
  randomInt(min, max) { return Math.floor(min + Math.random() * (max - min + 1)); },
  clamp(v, min, max) { return Math.max(min, Math.min(max, v)); },

  // Имя игрока: убираем пробелы по краям и двойные пробелы внутри.
  cleanName(value) { return String(value).trim().replace(/\s+/g, ' '); },
  // Ключ профиля: имя без учёта регистра.
  nameKey(value) { return Util.cleanName(value).toLocaleLowerCase('ru'); },

  escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  // 75 секунд -> "01:15"
  formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  },

  seconds(v) { return v.toFixed(2) + ' с'; }
};
