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
  // Pide al navegador que no borre los datos si falta espacio.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  // ---------- Datos ----------
  function normalizar(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
  LISTA.personas.forEach(function (p) {
    p.busqueda = normalizar(p.nombre);
    p.inicial = p.busqueda.charAt(0).toUpperCase();
    p.total = p.items.reduce(function (a, it) { return a + it[1]; }, 0);
  });
  var TOTAL_PERSONAS = LISTA.personas.length;
  var TOTAL_MATERIALES = LISTA.personas.reduce(function (a, p) { return a + p.total; }, 0);
  var LETRAS = LISTA.personas.map(function (p) { return p.inicial; })
    .filter(function (l, i, a) { return a.indexOf(l) === i; }).sort();

  // Orden de los materiales: el de las columnas del PDF (si no viene, el de aparición).
  var ORDEN_MAT = (LISTA.materiales || []).slice();
  LISTA.personas.forEach(function (p) {
    p.items.forEach(function (it) { if (ORDEN_MAT.indexOf(it[0]) === -1) ORDEN_MAT.push(it[0]); });
  });

  function categoria(nombre) { return ''; } // todos los materiales se ven igual (sobrio)

  // ---------- Estado de la pantalla ----------
  var pestana = 'pendientes'; // 'pendientes' | 'entregados' | 'resumen'
  var consulta = '';
  var letra = '';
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
    var h = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === new Date().toDateString()) return 'hoy a las ' + h;
    return 'el ' + d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' }) + ' a las ' + h;
  }

  // ---------- Acciones ----------
  function marcar(p) {
    entregados[p.id] = new Date().toISOString();
    guardar();
    if (nube) enviar(nube.marcar(p.id, entregados[p.id]));
    if (consulta) { // listo para la siguiente persona
      consulta = '';
      $('buscar').value = '';
      $('buscar').blur();
    }
    render();
    ultimo = p.id;
    mostrarToast(p.nombre + ' — entregado', true);
  }

  function devolver(p) {
    delete entregados[p.id];
    guardar();
    if (nube) enviar(nube.devolver(p.id));
    render();
  }

  function mostrarToast(texto, conDeshacer) {
    $('toast-texto').textContent = texto;
    $('toast-deshacer').hidden = !conDeshacer;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(ocultarToast, conDeshacer ? 8000 : 3000);
  }
  function ocultarToast() {
    $('toast').hidden = true;
    ultimo = null;
  }

  function compartir(texto) {
    if (navigator.share) {
      navigator.share({ text: texto }).catch(function () {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto).then(
        function () { mostrarToast('Copiado. Ya puedes pegarlo en WhatsApp.', false); },
        function () { mostrarToast('No se pudo copiar.', false); }
      );
    } else {
      mostrarToast('Este navegador no permite compartir.', false);
    }
  }

  // ---------- Cálculos ----------
  function estado() {
    var hechos = LISTA.personas.filter(function (p) { return entregados[p.id]; });
    var pendientes = LISTA.personas.filter(function (p) { return !entregados[p.id]; });
    return {
      hechos: hechos,
      pendientes: pendientes,
      matHechos: hechos.reduce(function (a, p) { return a + p.total; }, 0)
    };
  }

  function porMaterial() {
    var t = {}, h = {};
    LISTA.personas.forEach(function (p) {
      p.items.forEach(function (it) {
        t[it[0]] = (t[it[0]] || 0) + it[1];
        if (entregados[p.id]) h[it[0]] = (h[it[0]] || 0) + it[1];
      });
    });
    return ORDEN_MAT.filter(function (m) { return t[m]; }).map(function (m) {
      return { nombre: m, total: t[m], hechos: h[m] || 0, faltan: t[m] - (h[m] || 0) };
    });
  }

  function fechaActual() {
    return new Date().toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
  }

  function textoResumen() {
    var e = estado();
    var l = [LISTA.titulo + ' — ' + fechaActual(),
      'Personas entregadas: ' + e.hechos.length + ' de ' + TOTAL_PERSONAS,
      'Materiales entregados: ' + e.matHechos + ' de ' + TOTAL_MATERIALES, '', 'Faltan por material:'];
    porMaterial().forEach(function (m) {
      if (m.faltan > 0) l.push('• ' + m.nombre + ': ' + m.faltan + ' (de ' + m.total + ')');
    });
    return l.join('\n');
  }

  function textoPendientes() {
    var e = estado();
    var l = [LISTA.titulo + ' — ' + fechaActual(), 'Faltan por entregar (' + e.pendientes.length + '):'];
    e.pendientes.forEach(function (p) { l.push('• ' + p.nombre); });
    return l.join('\n');
  }

  // ---------- Dibujo ----------
  // Nombre con lo buscado resaltado
  function nodoNombre(p) {
    var h = el('h2', 'nombre');
    if (!consulta || p.busqueda.length !== p.nombre.length) { h.textContent = p.nombre; return h; }
    var rangos = [];
    consulta.split(/\s+/).forEach(function (t) {
      if (!t) return;
      var i = p.busqueda.indexOf(t);
      while (i !== -1) { rangos.push([i, i + t.length]); i = p.busqueda.indexOf(t, i + t.length); }
    });
    rangos.sort(function (a, b) { return a[0] - b[0]; });
    var uni = [];
    rangos.forEach(function (r) {
      var u = uni[uni.length - 1];
      if (u && r[0] <= u[1]) u[1] = Math.max(u[1], r[1]); else uni.push([r[0], r[1]]);
    });
    var pos = 0;
    uni.forEach(function (r) {
      if (r[0] > pos) h.appendChild(document.createTextNode(p.nombre.slice(pos, r[0])));
      h.appendChild(el('mark', null, p.nombre.slice(r[0], r[1])));
      pos = r[1];
    });
    if (pos < p.nombre.length) h.appendChild(document.createTextNode(p.nombre.slice(pos)));
    return h;
  }

  function tarjeta(p, hecha) {
    if (hecha) return filaEntregada(p);
    var art = el('article', 'tarjeta');
    art.appendChild(nodoNombre(p));

    var ul = el('ul', 'materiales');
    p.items.forEach(function (it) {
      var li = el('li', 'mat');
      li.appendChild(el('span', 'cant' + (it[1] >= 10 ? ' cant-grande' : ''), String(it[1])));
      li.appendChild(el('span', 'mat-nombre', it[0]));
      ul.appendChild(li);
    });
    art.appendChild(ul);

    art.appendChild(el('p', 'total-mat', p.total + (p.total === 1 ? ' material en total' : ' materiales en total')));
    var b = el('button', 'btn-entregado', '✔  ENTREGADO');
    b.type = 'button';
    b.addEventListener('click', function () { marcar(p); });
    art.appendChild(b);
    return art;
  }

  // Persona ya atendida: fila compacta y discreta (no compite con las pendientes).
  function filaEntregada(p) {
    var fila = el('article', 'entregada');
    fila.appendChild(el('span', 'visto', '✓'));
    var cuerpo = el('div', 'entregada-datos');
    var nombre = nodoNombre(p);
    nombre.className = 'entregada-nombre';
    cuerpo.appendChild(nombre);
    cuerpo.appendChild(el('p', 'entregada-hora', 'Entregado ' + hora(entregados[p.id])));
    cuerpo.appendChild(el('p', 'entregada-items', p.items.map(function (it) {
      return it[1] + ' × ' + it[0];
    }).join('  ·  ')));
    fila.appendChild(cuerpo);
    var d = el('button', 'btn-deshacer', 'Deshacer');
    d.type = 'button';
    d.addEventListener('click', function () { devolver(p); });
    fila.appendChild(d);
    return fila;
  }

  function coincide(p) {
    if (!consulta) return true;
    return consulta.split(/\s+/).every(function (t) { return p.busqueda.indexOf(t) !== -1; });
  }

  function vistaResumen(frag) {
    var e = estado();
    frag.appendChild(el('p', 'hint', 'Cuánto material falta entregar. Úsalo para cuadrar lo que queda en la mesa.'));
    var cont = el('div', 'res-lista');
    porMaterial().forEach(function (m) {
      var fila = el('div', 'res-fila' + (m.faltan === 0 ? ' completo' : ''));
      fila.appendChild(el('div', 'res-nombre', m.nombre));
      var nums = el('div', 'res-nums');
      nums.appendChild(el('strong', 'res-faltan', m.faltan === 0 ? '✔ Completo' : 'Faltan ' + m.faltan));
      nums.appendChild(el('span', 'res-det', 'entregados ' + m.hechos + ' de ' + m.total));
      fila.appendChild(nums);
      cont.appendChild(fila);
    });
    frag.appendChild(cont);

    var c1 = el('button', 'btn-secundario', 'Compartir resumen (WhatsApp)');
    c1.type = 'button';
    c1.addEventListener('click', function () { compartir(textoResumen()); });
    var c2 = el('button', 'btn-secundario', 'Compartir quiénes faltan (' + e.pendientes.length + ')');
    c2.type = 'button';
    c2.addEventListener('click', function () { compartir(textoPendientes()); });
    frag.appendChild(c1);
    frag.appendChild(c2);
  }

  function render() {
    var e = estado();
    var hechos = e.hechos, pendientes = e.pendientes;

    $('titulo').textContent = LISTA.titulo;
    document.title = LISTA.titulo;
    $('n-pendientes').textContent = pendientes.length;
    $('n-entregados').textContent = hechos.length;
    $('barra').style.width = (hechos.length / TOTAL_PERSONAS * 100) + '%';
    $('resumen').textContent = hechos.length + ' de ' + TOTAL_PERSONAS + ' personas · ' +
      e.matHechos + ' de ' + TOTAL_MATERIALES + ' materiales';

    ['pendientes', 'entregados', 'resumen'].forEach(function (t) {
      $('tab-' + t).setAttribute('aria-selected', String(pestana === t));
    });

    var buscando = !!consulta;
    var enResumen = pestana === 'resumen' && !buscando;
    var verHechos = pestana === 'entregados';
    var frag = document.createDocumentFragment();

    if (enResumen) {
      vistaResumen(frag);
    } else {
      var mostrar, hint = '';
      if (buscando) {
        // Se busca en TODA la lista, para no entregar dos veces a la misma persona.
        var todos = LISTA.personas.filter(coincide);
        mostrar = todos.filter(function (p) { return !entregados[p.id]; })
          .concat(todos.filter(function (p) { return entregados[p.id]; })
            .sort(function (a, b) { return entregados[b.id] < entregados[a.id] ? -1 : 1; }));
        hint = mostrar.length + (mostrar.length === 1 ? ' resultado' : ' resultados') + ' en toda la lista';
      } else {
        var base = verHechos
          ? hechos.slice().sort(function (a, b) { return entregados[b.id] < entregados[a.id] ? -1 : 1; })
          : pendientes;
        mostrar = base.filter(function (p) { return !letra || p.inicial === letra; });
        if (letra) hint = 'Apellidos con la letra ' + letra + ': ' + mostrar.length;
      }

      if (hint) frag.appendChild(el('p', 'hint', hint));
      if (mostrar.length === 0) {
        var msg;
        if (buscando) msg = 'No encontré a nadie con ese nombre.';
        else if (letra) msg = verHechos ? 'Nadie con la letra ' + letra + ' ha recibido todavía.' : 'Ya no falta nadie con la letra ' + letra + '.';
        else if (verHechos) msg = 'Todavía no se ha entregado nada.';
        else msg = '¡Listo! Ya se entregó todo.';
        frag.appendChild(el('p', 'vacio' + (!buscando && !letra && !verHechos ? ' listo' : ''), msg));
      } else {
        mostrar.forEach(function (p) { frag.appendChild(tarjeta(p, !!entregados[p.id])); });
      }
    }
    lista.textContent = '';
    lista.appendChild(frag);

    $('letras').hidden = buscando || pestana === 'resumen';
    actualizarLetras();
    $('zona-reiniciar').hidden = !(verHechos && hechos.length > 0 && !buscando && !letra);
    $('limpiar').hidden = !consulta;
  }

  // ---------- Letras A–Z ----------
  function construirLetras() {
    var nav = $('letras');
    nav.textContent = '';
    ['' ].concat(LETRAS).forEach(function (l) {
      var b = el('button', 'chip' + (l ? '' : ' chip-todas'), l || 'Todas');
      b.type = 'button';
      b.dataset.letra = l;
      b.addEventListener('click', function () {
        letra = (letra === l) ? '' : l;
        render();
      });
      nav.appendChild(b);
    });
  }
  function actualizarLetras() {
    Array.prototype.forEach.call($('letras').children, function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.letra === letra));
    });
  }

  // ---------- Eventos ----------
  function irA(nueva) {
    pestana = nueva;
    letra = '';
    consulta = '';
    $('buscar').value = '';
    $('confirmar').hidden = true;
    render();
    window.scrollTo(0, 0);
  }
  $('tab-pendientes').addEventListener('click', function () { irA('pendientes'); });
  $('tab-entregados').addEventListener('click', function () { irA('entregados'); });
  $('tab-resumen').addEventListener('click', function () { irA('resumen'); });

  $('buscar').addEventListener('input', function (e) {
    consulta = normalizar(e.target.value.trim());
    render();
  });
  // Enter cierra el teclado para ver los resultados completos
  $('buscar').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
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
    if (nube) enviar(nube.reiniciar());
    $('confirmar').hidden = true;
    pestana = 'pendientes';
    render();
    window.scrollTo(0, 0);
  });

  // Tamaño de letra: 1 (normal), 2 (grande), 3 (enorme)
  function aplicarTam(n) { document.documentElement.setAttribute('data-tam', String(n)); }
  var tam = parseInt(leer(CLAVE_TAM), 10);
  if (!(tam >= 1 && tam <= 3)) tam = 1;
  aplicarTam(tam);
  $('btn-letra').addEventListener('click', function () {
    tam = tam % 3 + 1;
    escribir(CLAVE_TAM, String(tam));
    aplicarTam(tam);
  });

  // ---------- Sincronización entre celulares (opcional) ----------
  var CLAVE_CODIGO = 'entrega:codigo';
  var nube = null;

  function enviar(promesa) {
    if (promesa && promesa.catch) promesa.catch(function () {
      mostrarToast('No se pudo guardar en la nube. Revisa el código.', false);
    });
  }
  function estadoSync(clase, texto) {
    var e = $('estado-sync');
    e.hidden = !texto;
    e.className = 'estado-sync ' + clase;
    e.textContent = texto;
  }

  function codigoInicial() {
    var m = /[#&]c=([A-Za-z0-9_-]{8,})/.exec(location.hash);
    if (m) {
      escribir(CLAVE_CODIGO, m[1]);
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* nada */ }
      return m[1];
    }
    return leer(CLAVE_CODIGO);
  }

  function conectarNube(codigo) {
    if (!window.Sync || !window.Sync.disponible) { estadoSync('mal', 'Sincronización no disponible: solo en este celular'); return; }
    var primera = true;
    nube = window.Sync.conectar(codigo + '_' + LISTA.id, function (datos, meta) {
      if (primera && !meta.desdeCache && !meta.existe) {
        enviar(nube.subir(entregados)); // se crea el documento (con lo marcado antes de conectar, si hay)
        primera = false;
        return;
      }
      if (!meta.desdeCache) primera = false;
      entregados = datos;
      guardar();
      render();
      if (meta.pendiente) estadoSync('espera', 'Guardando…');
      else if (meta.desdeCache) estadoSync('espera', navigator.onLine ? 'Conectando…' : 'Sin conexión: se enviará al volver');
      else estadoSync('ok', 'Sincronizado con los otros celulares');
    }, function (err) {
      nube = null;
      var motivo = err && err.code ? ' [' + err.code + ']' : '';
      estadoSync('mal', (err && err.code === 'permission-denied' ? 'Código incorrecto o sin permiso' : 'No se pudo conectar') + motivo + ': solo en este celular');
      $('panel-codigo').hidden = false;
    });
    estadoSync('espera', 'Conectando…');
  }

  $('btn-codigo').addEventListener('click', function () {
    var c = $('codigo').value.trim();
    if (!/^[A-Za-z0-9_-]{8,}$/.test(c)) { mostrarToast('Código no válido (mínimo 8 letras o números).', false); return; }
    escribir(CLAVE_CODIGO, c);
    location.reload();
  });
  window.addEventListener('online', function () { if (nube) estadoSync('espera', 'Conectando…'); });
  window.addEventListener('offline', function () { if (nube) estadoSync('espera', 'Sin conexión: se enviará al volver'); });

  construirLetras();
  guardar(); // también actualiza el aviso si el navegador no guarda
  render();
  var codigo = codigoInicial();
  if (codigo) conectarNube(codigo); else $('panel-codigo').hidden = false;

  // Para que abra sin internet (solo funciona en https o localhost)
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
