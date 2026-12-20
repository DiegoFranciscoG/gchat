"""Convierte la salida de comandos en una captura PNG con aspecto de terminal.

Uso: comandos | python3 herramientas/captura_terminal.py "titulo de la ventana" salida.png
Las líneas que empiezan con "$ " se pintan como comandos.
"""
import sys

from PIL import Image, ImageDraw, ImageFont

FUENTE = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"


def main() -> None:
    titulo, destino = sys.argv[1], sys.argv[2]
    lineas = sys.stdin.read().rstrip("\n").split("\n")
    fuente = ImageFont.truetype(FUENTE, 15)
    alto_linea = 21
    ancho = max(int(fuente.getlength(linea)) for linea in lineas) + 48
    alto = alto_linea * len(lineas) + 70
    img = Image.new("RGB", (max(ancho, 760), alto), "#14211d")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, img.width, 34], fill="#1f3a32")
    for i, color in enumerate(["#ff5f57", "#febc2e", "#28c840"]):
        d.ellipse([16 + i * 22, 11, 28 + i * 22, 23], fill=color)
    d.text((96, 9), titulo, font=ImageFont.truetype(FUENTE, 13), fill="#a6c9bd")
    y = 48
    for linea in lineas:
        if linea.startswith("$ "):
            color = "#9fe0b4"
        elif "wa.me" in linea or "Total" in linea or '"title"' in linea:
            color = "#f2c66d"
        else:
            color = "#e3ece8"
        d.text((24, y), linea, font=fuente, fill=color)
        y += alto_linea
    img.save(destino, optimize=True)


if __name__ == "__main__":
    main()
