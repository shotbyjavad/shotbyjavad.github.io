// Only for the "macOS style" look: the clock in the menu bar and the menu button on phones.
(function () {
  var clock = document.querySelector('.clock');
  var tick = function () {
    var d = new Date();
    clock.textContent = d.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' }) + '  ' + d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
    setTimeout(tick, 60000 - d % 60000);
  };
  tick();

  var burger = document.querySelector('.burger'), menu = document.querySelector('.top nav');
  var show = function (on) { menu.classList.toggle('open', on); burger.setAttribute('aria-expanded', on); };
  burger.onclick = function () { show(!menu.classList.contains('open')); };
  document.addEventListener('click', function (e) { if (!burger.contains(e.target)) show(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && menu.classList.contains('open')) { show(false); burger.focus(); }
  });
})();
