(function () {
  'use strict';

  var LISTA = window.LISTA;
  var lista = document.getElementById('lista');
  if (!LISTA || !LISTA.personas) {
    lista.innerHTML = '<p class="vacio">No se pudo cargar la lista (falta datos.js).</p>';
    return;
  }

  // ---------- Almacenamiento (en este dispositivo) ----------
  var CLAVE = 'entrega:' + LISTA.id;
  var CLAVE_TAM = 'entrega:tam';
  var memoria = {};
  var almacenOk = true;

  function leer(k) {
    try { return localStorage.getItem(k); } catch (e) { almacenOk = false; return memoria[k] || null; }
  }
  function escribir(k, v) {
    try { localStorage.setItem(k, v); } catch (e) { almacenOk = false; memoria[k] = v; }
  }

  var entregados = (function () {
    try {
      var o = JSON.parse(leer(CLAVE) || '{}');
      return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    } catch (e) { return {}; }
  })();
  function guardar() {
    escribir(CLAVE, JSON.stringify(entregados));
    document.getElementById('aviso-almacen').hidden = almacenOk;
  }

  // ---------- Datos ----------
  function normalizar(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
  LISTA.personas.forEach(function (p) {
    p.busqueda = normalizar(p.nombre);
    p.total = p.items.reduce(function (a, it) { return a + it[1]; }, 0);
  });
  var TOTAL_PERSONAS = LISTA.personas.length;
  var TOTAL_MATERIALES = LISTA.personas.reduce(function (a, p) { return a + p.total; }, 0);

  function categoria(nombre) {
    if (nombre.indexOf('MAT ') === 0) return 'c-mat';
    if (nombre.indexOf('REV') === 0) return 'c-rev';
    if (nombre.indexOf('COMENT') === 0) return 'c-coment';
    if (nombre.indexOf('CD') === 0) return 'c-cd';
    return 'c-geb';
  }

  // ---------- Estado de la pantalla ----------
  var pestana = 'pendientes';
  var consulta = '';
  var toastTimer = null;
  var ultimo = null; // id de la última persona marcada (para "deshacer")

  var $ = function (id) { return document.getElementById(id); };

  function el(tag, clase, texto) {
    var e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  function hora(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var hoy = new Date();
    var h = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === hoy.toDateString()) return 'hoy a las ' + h;
    return 'el ' + d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' }) + ' a las ' + h;
  }

  // ---------- Acciones ----------
  function marcar(p) {
    entregados[p.id] = new Date().toISOString();
    guardar();
    render();
    ultimo = p.id;
    mostrarToast(p.nombre + ' — entregado');
  }

  function devolver(p) {
    delete entregados[p.id];
    guardar();
    render();
  }

  function mostrarToast(texto) {
    $('toast-texto').textContent = texto;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(ocultarToast, 8000);
  }
  function ocultarToast() {
    $('toast').hidden = true;
    ultimo = null;
  }

  // ---------- Dibujo ----------
  function tarjeta(p, hecha) {
    var art = el('article', 'tarjeta' + (hecha ? ' hecha' : ''));
    art.appendChild(el('h2', 'nombre', p.nombre));

    var ul = el('ul', 'materiales');
    p.items.forEach(function (it) {
      var li = el('li', 'mat ' + categoria(it[0]));
      li.appendChild(el('span', 'cant' + (it[1] >= 10 ? ' cant-grande' : ''), String(it[1])));
      li.appendChild(el('span', 'mat-nombre', it[0]));
      ul.appendChild(li);
    });
    art.appendChild(ul);

    if (hecha) {
      art.appendChild(el('p', 'cuando', 'Entregado ' + hora(entregados[p.id])));
      var d = el('button', 'btn-devolver', 'Devolver a “Por entregar”');
      d.type = 'button';
      d.addEventListener('click', function () { devolver(p); });
      art.appendChild(d);
    } else {
      art.appendChild(el('p', 'total-mat', p.total + (p.total === 1 ? ' material en total' : ' materiales en total')));
      var b = el('button', 'btn-entregado', '✔  ENTREGADO');
      b.type = 'button';
      b.addEventListener('click', function () { marcar(p); });
      art.appendChild(b);
    }
    return art;
  }

  function coincide(p) {
    if (!consulta) return true;
    return consulta.split(/\s+/).every(function (t) { return p.busqueda.indexOf(t) !== -1; });
  }

  function render() {
    var hechos = LISTA.personas.filter(function (p) { return entregados[p.id]; });
    var pendientes = LISTA.personas.filter(function (p) { return !entregados[p.id]; });
    var matHechos = hechos.reduce(function (a, p) { return a + p.total; }, 0);

    $('titulo').textContent = LISTA.titulo;
    document.title = LISTA.titulo;
    $('n-pendientes').textContent = pendientes.length;
    $('n-entregados').textContent = hechos.length;
    $('barra').style.width = (hechos.length / TOTAL_PERSONAS * 100) + '%';
    $('resumen').textContent = hechos.length + ' de ' + TOTAL_PERSONAS + ' personas · ' +
      matHechos + ' de ' + TOTAL_MATERIALES + ' materiales';

    $('tab-pendientes').setAttribute('aria-selected', String(pestana === 'pendientes'));
    $('tab-entregados').setAttribute('aria-selected', String(pestana === 'entregados'));

    var verHechos = pestana === 'entregados';
    var base = verHechos ? hechos.sort(function (a, b) {
      return entregados[b.id] < entregados[a.id] ? -1 : 1; // los más recientes primero
    }) : pendientes;
    var mostrar = base.filter(coincide);

    var frag = document.createDocumentFragment();
    if (mostrar.length === 0) {
      var msg;
      if (consulta) msg = 'No encontré a nadie con ese nombre.';
      else if (verHechos) msg = 'Todavía no se ha entregado nada.';
      else msg = '¡Listo! Ya se entregó todo.';
      frag.appendChild(el('p', 'vacio' + (!consulta && !verHechos ? ' listo' : ''), msg));
    } else {
      mostrar.forEach(function (p) { frag.appendChild(tarjeta(p, verHechos)); });
    }
    lista.textContent = '';
    lista.appendChild(frag);

    $('zona-reiniciar').hidden = !(verHechos && hechos.length > 0 && !consulta);
    $('limpiar').hidden = !consulta;
  }

  // ---------- Eventos ----------
  function irA(nueva) {
    pestana = nueva;
    $('confirmar').hidden = true;
    render();
    window.scrollTo(0, 0);
  }
  $('tab-pendientes').addEventListener('click', function () { irA('pendientes'); });
  $('tab-entregados').addEventListener('click', function () { irA('entregados'); });

  $('buscar').addEventListener('input', function (e) {
    consulta = normalizar(e.target.value.trim());
    render();
  });
  $('limpiar').addEventListener('click', function () {
    $('buscar').value = '';
    consulta = '';
    render();
    $('buscar').focus();
  });

  $('toast-deshacer').addEventListener('click', function () {
    var p = LISTA.personas.filter(function (x) { return x.id === ultimo; })[0];
    if (p) devolver(p);
    ocultarToast();
  });

  $('btn-reiniciar').addEventListener('click', function () { $('confirmar').hidden = false; });
  $('no-reiniciar').addEventListener('click', function () { $('confirmar').hidden = true; });
  $('si-reiniciar').addEventListener('click', function () {
    entregados = {};
    guardar();
    $('confirmar').hidden = true;
    pestana = 'pendientes';
    render();
    window.scrollTo(0, 0);
  });

  // Tamaño de letra: 1 (grande), 2 (más grande), 3 (enorme)
  function aplicarTam(n) {
    document.documentElement.setAttribute('data-tam', String(n));
  }
  var tam = parseInt(leer(CLAVE_TAM), 10);
  if (!(tam >= 1 && tam <= 3)) tam = 1;
  aplicarTam(tam);
  $('btn-letra').addEventListener('click', function () {
    tam = tam % 3 + 1;
    escribir(CLAVE_TAM, String(tam));
    aplicarTam(tam);
  });

  guardar(); // también actualiza el aviso si el navegador no guarda
  render();

  // Para que abra sin internet (solo funciona en https o localhost)
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
