// Only for the "macOS style" look: the clock in the menu bar.
(function () {
  var clock = document.querySelector('.clock');
  var tick = function () {
    var d = new Date();
    clock.textContent = d.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' }) + '  ' + d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
    setTimeout(tick, 60000 - d % 60000);
  };
  tick();
})();
