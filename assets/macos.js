// Only for the "macOS style" look: the clock in the menu bar and the round buttons of the window.
(function () {
  var html = document.documentElement, win = document.querySelector('.win'), clock = document.querySelector('.clock');
  var tick = function () {
    var d = new Date();
    clock.textContent = d.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' }) + '  ' + d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
    setTimeout(tick, 60000 - d % 60000);
  };
  tick();
  var small = win.querySelector('.l-y'), large = win.querySelector('.l-g');
  var fold = function (on) { win.classList.toggle('min', on); small.setAttribute('aria-expanded', !on); window.scrollTo(0, 0); };
  small.addEventListener('click', function (ev) { ev.stopPropagation(); fold(!win.classList.contains('min')); });
  win.querySelector('.tbar').addEventListener('click', function (ev) { if (win.classList.contains('min') && !ev.target.closest('.lights')) fold(false); });
  large.addEventListener('click', function () {
    if (win.classList.contains('min')) { fold(false); return; }
    var on = html.classList.toggle('zoom');
    large.setAttribute('aria-pressed', on);
    try { if (on) localStorage.setItem('zoom', '1'); else localStorage.removeItem('zoom'); } catch (e) {}
  });
  large.setAttribute('aria-pressed', html.classList.contains('zoom'));
})();
