#!/usr/bin/env python3
"""Gera os ícones do PWA. Rode com o Pillow instalado: python scripts/gerar_icones.py"""

from pathlib import Path

from PIL import Image, ImageDraw

VERDE = (15, 122, 69, 255)
BRANCO = (255, 255, 255, 255)


def desenhar_cesta(draw, cx, cy, s, cor, peso):
    w = max(2, int(round(peso)))
    draw.arc(
        [cx - s * 0.26, cy - s * 0.48, cx + s * 0.26, cy - s * 0.02],
        start=206,
        end=334,
        fill=cor,
        width=w,
    )
    topo = cy - s * 0.02
    base = cy + s * 0.36
    esquerda = cx - s * 0.34
    direita = cx + s * 0.34
    recuo = s * 0.08
    draw.rounded_rectangle(
        [esquerda, topo - w * 0.15, direita, topo + w * 0.85],
        radius=w,
        fill=cor,
    )
    draw.line([(esquerda + w * 0.2, topo), (esquerda + recuo, base)], fill=cor, width=w)
    draw.line([(direita - w * 0.2, topo), (direita - recuo, base)], fill=cor, width=w)
    draw.line([(esquerda + recuo, base), (direita - recuo, base)], fill=cor, width=w)
    for i in (1, 2, 3):
        t = i / 4
        x1 = esquerda + (direita - esquerda) * t
        x2 = (esquerda + recuo) + ((direita - recuo) - (esquerda + recuo)) * t
        draw.line([(x1, topo + w * 0.4), (x2, base)], fill=cor, width=max(2, w - 1))


def icone(tamanho, raio, escala):
    imagem = Image.new("RGBA", (tamanho, tamanho), (0, 0, 0, 0))
    draw = ImageDraw.Draw(imagem)
    if raio <= 0:
        draw.rectangle([0, 0, tamanho, tamanho], fill=VERDE)
    else:
        draw.rounded_rectangle([0, 0, tamanho - 1, tamanho - 1], radius=raio, fill=VERDE)
    desenhar_cesta(
        draw,
        tamanho / 2,
        tamanho * 0.56,
        tamanho * escala,
        BRANCO,
        tamanho * (0.045 if tamanho > 48 else 0.07),
    )
    return imagem


def main():
    destino = Path(__file__).resolve().parents[1] / "icons"
    destino.mkdir(exist_ok=True)
    icone(512, 116, 0.58).save(destino / "icon-512.png")
    icone(192, 44, 0.58).save(destino / "icon-192.png")
    icone(180, 40, 0.58).save(destino / "apple-touch-icon.png")
    icone(32, 8, 0.62).save(destino / "favicon-32.png")
    icone(512, 0, 0.40).save(destino / "icon-maskable-512.png")


if __name__ == "__main__":
    main()
