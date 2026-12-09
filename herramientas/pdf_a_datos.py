"""Convierte el PDF "Detalle de suscripciones por persona" en datos.js.

Uso:
    pip install pymupdf
    python herramientas/pdf_a_datos.py ResumenSuscripciones.pdf datos.js --id 2027

- Solo se guardan nombre y materiales. NO se guardan DNI ni montos.
- Valida que cada persona cuadre con su CANTIDAD y cada columna con la fila
  TOTALES del PDF. Si algo no cuadra, termina con error y no escribe nada.
"""
import argparse
import json
import sys

import pymupdf

# Orden de las columnas del PDF (de izquierda a derecha).
# Si el PDF cambia de columnas, hay que actualizar esta lista.
COLUMNAS = [
    "GEB MAESTRO",
    "GEB MAEST ANILLADO",
    "GEB MAEST LET GRANDE",
    "GEB MAEST ED BOLSILLO",  # en el PDF sale cortado como "BOLSILL"
    "GEB ALUMNO",
    "GEB MAEST INGLES",
    "GEB JOVEN",
    "GEB JUVENILES",
    "GEB INTERMEDIARIOS",
    "GEB PRIMARIOS",
    "GEB INFANTES",
    "GEB PRINCIPIANTES",
    "GEB BEBES",
    "MAT TELA ADULTO",
    "MAT FLEX ADULTO",
    "MAT JOVENES",
    "MAT ADOLESCENTES",
    "MAT NIÑOS",
    "MAT PEQUEÑO",
    "MAT DAMAS",
    "REV. MIS AMIGOS",
    "REV. CONEXION",
    "COMENT. LECCION E.S.",
    "CDT KIDS",
    "CDT A.",
    "CDP 8",
]


def fallar(msg):
    sys.exit(f"ERROR: {msg}")


def leer_pdf(ruta):
    doc = pymupdf.open(ruta)

    # Los centros de columna salen de la fila TOTALES de la última página.
    palabras = doc[len(doc) - 1].get_text("words")
    ancla = [w for w in palabras if w[4] == "TOTALES"]
    if not ancla:
        fallar("no encontré la fila TOTALES en la última página")
    y_tot = (ancla[0][1] + ancla[0][3]) / 2
    celdas_tot = sorted(
        (w for w in palabras if abs((w[1] + w[3]) / 2 - y_tot) < 3 and 380 < w[0] < 685),
        key=lambda w: w[0],
    )
    if len(celdas_tot) != len(COLUMNAS):
        fallar(f"el PDF trae {len(celdas_tot)} totales y COLUMNAS tiene {len(COLUMNAS)}")
    totales = [int(w[4]) for w in celdas_tot]
    centros = [(w[0] + w[2]) / 2 for w in celdas_tot]
    ancho = centros[1] - centros[0]
    x_ini, x_fin = centros[0] - ancho / 2, centros[-1] + ancho / 2

    personas = []
    for pagina in doc:
        palabras = pagina.get_text("words")
        # Cada fila empieza con su número (columna Nº, a la izquierda).
        filas = [
            w for w in palabras
            if w[0] < 50 and w[2] < 55 and w[4].isdigit() and len(w[4]) <= 3 and 60 < w[1] < 560
        ]
        for f in filas:
            y = (f[1] + f[3]) / 2
            fila = [w for w in palabras if abs((w[1] + w[3]) / 2 - y) < 3.5]
            nombre = " ".join(
                w[4]
                for w in sorted(fila, key=lambda w: w[0])
                if w[0] > 80 and w[2] < x_ini - 1 and not (w[4].isdigit() and len(w[4]) >= 8)
            )
            cantidades = {}
            for c in fila:
                xc = (c[0] + c[2]) / 2
                if c[4].isdigit() and x_ini - 1 <= xc <= x_fin + 1:
                    k = min(range(len(centros)), key=lambda i: abs(centros[i] - xc))
                    cantidades[k] = cantidades.get(k, 0) + int(c[4])
            derecha = sorted(
                (w for w in fila if (w[0] + w[2]) / 2 > x_fin + 2), key=lambda w: w[0]
            )
            cantidad_pdf = int(derecha[0][4]) if derecha else None
            personas.append((int(f[4]), nombre, cantidades, cantidad_pdf))

    personas.sort(key=lambda p: p[0])
    if [p[0] for p in personas] != list(range(1, len(personas) + 1)):
        fallar("la numeración de filas no es 1..N continua (¿se perdió alguna fila?)")

    sumas = [0] * len(COLUMNAS)
    for n, nombre, cant, cant_pdf in personas:
        if not nombre:
            fallar(f"fila {n} sin nombre")
        if sum(cant.values()) != cant_pdf:
            fallar(f"fila {n} ({nombre}): suma {sum(cant.values())} pero el PDF dice {cant_pdf}")
        for k, v in cant.items():
            sumas[k] += v
    if sumas != totales:
        dif = [(COLUMNAS[i], sumas[i], totales[i]) for i in range(len(COLUMNAS)) if sumas[i] != totales[i]]
        fallar(f"las columnas no cuadran con TOTALES: {dif}")

    return [
        {
            "id": n,
            "nombre": nombre,
            "items": [[COLUMNAS[k], v] for k, v in sorted(cant.items())],
        }
        for n, nombre, cant, _ in personas
    ]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pdf")
    ap.add_argument("salida", help="archivo a escribir, normalmente datos.js")
    ap.add_argument("--id", required=True, help="identificador de la lista, p. ej. 2027 o 2027-T2")
    ap.add_argument("--titulo", default=None)
    args = ap.parse_args()

    personas = leer_pdf(args.pdf)
    titulo = args.titulo or f"Entrega de materiales {args.id}"
    filas = ",\n".join("  " + json.dumps(p, ensure_ascii=False) for p in personas)
    texto = "// Generado con herramientas/pdf_a_datos.py. No editar a mano.\n"
    texto += "window.LISTA = {\n"
    texto += f" id: {json.dumps(args.id)},\n titulo: {json.dumps(titulo, ensure_ascii=False)},\n"
    texto += f" materiales: {json.dumps(COLUMNAS, ensure_ascii=False)},\n"
    texto += f" personas: [\n{filas}\n ]\n}};\n"
    with open(args.salida, "w", encoding="utf-8", newline="\n") as f:
        f.write(texto)
    total = sum(v for p in personas for _, v in p["items"])
    print(f"OK: {len(personas)} personas, {total} materiales -> {args.salida}")


if __name__ == "__main__":
    main()
