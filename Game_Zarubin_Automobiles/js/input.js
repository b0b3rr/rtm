// Клавиатура: запоминаем, какие клавиши зажаты прямо сейчас.
// Режим «Гонка» читает Input.down каждый кадр, режим «Классика» ловит отдельные нажатия.
const Input = {
  down: new Set(),
  clear() { Input.down.clear(); }
};

if (typeof addEventListener === 'function') {
  addEventListener('keydown', e => Input.down.add(e.code));
  addEventListener('keyup', e => Input.down.delete(e.code));
  // Если окно потеряло фокус, браузер не пришлёт keyup — сбрасываем всё сами.
  addEventListener('blur', Input.clear);
}
