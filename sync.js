// Sincronización entre celulares con Firestore.
// Un único documento por lista: entregas/{codigo}_{idLista} = { e: { "<idPersona>": "<fecha ISO>" } }
// Funciona sin internet (guarda en el celular y envía al volver la señal).
(function () {
  'use strict';

  var cfg = window.FIREBASE_CONFIG;
  var disponible = !!(window.firebase && window.firebase.firestore && cfg);

  function conectar(docId, alCambiar, alError) {
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    var db = firebase.firestore();
    try { db.enablePersistence({ synchronizeTabs: true }).catch(function () {}); } catch (e) { /* sin caché local */ }
    var ref = db.collection('entregas').doc(docId);

    ref.onSnapshot({ includeMetadataChanges: true }, function (snap) {
      var datos = snap.exists && snap.data() && snap.data().e ? snap.data().e : {};
      alCambiar(datos, {
        existe: snap.exists,
        desdeCache: snap.metadata.fromCache,
        pendiente: snap.metadata.hasPendingWrites
      });
    }, function (err) { alError(err); });

    // Se usa update() por campo (no set con merge) porque así lo permiten las reglas.
    // Si el documento todavía no existe, se crea una sola vez.
    function escribir(id, valor) {
      var campo = {}; campo['e.' + id] = valor;
      return ref.update(campo).catch(function (err) {
        if (err && err.code === 'not-found') {
          var mapa = {};
          if (valor !== firebase.firestore.FieldValue.delete()) mapa[id] = valor;
          return ref.set({ e: mapa });
        }
        throw err;
      });
    }

    return {
      marcar: function (id, iso) { return escribir(id, iso); },
      devolver: function (id) {
        var campo = {}; campo['e.' + id] = firebase.firestore.FieldValue.delete();
        return ref.update(campo).catch(function (err) { if (!err || err.code !== 'not-found') throw err; });
      },
      reiniciar: function () { return ref.set({ e: {} }); },
      subir: function (mapa) { return ref.set({ e: mapa }); }
    };
  }

  window.Sync = { disponible: disponible, conectar: conectar };
})();
