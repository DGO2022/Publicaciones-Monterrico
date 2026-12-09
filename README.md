# Entrega de materiales — Monterrico

Página web para marcar a quién ya se le entregó su material (Escuela Sabática, revistas, etc.).

- Muestra **toda la lista** en letra grande, con los materiales de cada persona.
- Al tocar **ENTREGADO** la persona pasa a la pestaña **Entregados** (si fue sin querer: botón **DESHACER**).
- Buscador por nombre (sin importar tildes ni mayúsculas).
- Botón **A A** para cambiar el tamaño de la letra (grande / más grande / enorme).
- **Empezar de nuevo** (en la pestaña Entregados) deja todos como pendientes para la próxima entrega.
- Funciona sin internet una vez abierta, y se puede agregar a la pantalla de inicio del celular.

Lo marcado **se guarda en el mismo celular/navegador** donde se usa (no hay servidor). Conviene usar siempre el mismo dispositivo.

## Publicar en GitHub Pages

1. Crear el repositorio en GitHub y subir el contenido de esta carpeta.
2. En el repo: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`**.
3. La página queda en `https://<usuario>.github.io/<repositorio>/`. Abrir ese enlace en el celular y usar
   *Agregar a pantalla de inicio*.

> **Privacidad:** la lista de nombres queda dentro del sitio. El DNI y los montos **no** se incluyen
> (el PDF está en `.gitignore`). Si el repo es público, cualquiera con el enlace podría ver los nombres.

## Cargar una lista nueva

```bash
pip install pymupdf
python herramientas/pdf_a_datos.py NuevoResumen.pdf datos.js --id 2027-T2
```

El script revisa que cada persona y cada columna cuadren con los totales del PDF; si no cuadran, no escribe nada.
El `--id` distingue cada lista: lo marcado de una lista no se mezcla con otra.

## Probar en la PC

```bash
python -m http.server 8000
# abrir http://localhost:8000
```

## Archivos

| Archivo | Para qué |
|---|---|
| `index.html`, `estilos.css`, `app.js` | La página |
| `datos.js` | La lista de personas y materiales (generado desde el PDF) |
| `sw.js`, `manifest.webmanifest`, `icono*` | Uso sin internet e instalación en el celular |
| `herramientas/pdf_a_datos.py` | Convierte el PDF en `datos.js` |
