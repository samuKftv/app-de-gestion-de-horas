// Si la app no llega a arrancar (por ejemplo, un ordenador con un navegador del sistema muy antiguo),
// en vez de quedarse la ventana en negro se explica qué ha pasado.
(function () {
  // Lo poco que usan las librerías y que no tienen los Mac con un Safari antiguo
  if (!Object.hasOwn) Object.hasOwn = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  [Array.prototype, String.prototype].forEach(function (p) {
    if (!p.at) Object.defineProperty(p, 'at', { configurable: true, writable: true, value: function (i) { i = Math.trunc(i) || 0; if (i < 0) i += this.length; return i < 0 || i >= this.length ? undefined : this[i]; } });
  });
  var primero = '';
  function anotar(m) { if (!primero && m) primero = String(m); }
  window.addEventListener('error', function (e) { anotar(e && (e.message || (e.error && e.error.message))); mostrar(); });
  window.addEventListener('unhandledrejection', function (e) { anotar(e && e.reason && (e.reason.message || e.reason)); });
  function mostrar() {
    var app = document.getElementById('app');
    if (!app || app.childNodes.length) return;
    app.innerHTML = '';
    var d = document.createElement('div');
    d.setAttribute('style', 'max-width:560px;margin:15vh auto;padding:24px;font:15px/1.5 system-ui,sans-serif;color:#e8ebf2;background:#1b2130;border-radius:14px');
    var h = document.createElement('b');
    h.textContent = 'La app no ha podido arrancar en este ordenador.';
    var p = document.createElement('p');
    p.textContent = 'Haz una captura de esta ventana y envíala para arreglarlo.' + (navigator.userAgent ? ' Sistema: ' + navigator.userAgent : '');
    var e = document.createElement('pre');
    e.setAttribute('style', 'white-space:pre-wrap;font-size:13px;opacity:.85');
    e.textContent = primero || 'Sin mensaje de error.';
    d.appendChild(h); d.appendChild(p); d.appendChild(e);
    app.appendChild(d);
  }
  setTimeout(mostrar, 8000);
})();
