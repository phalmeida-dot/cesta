"""Leitura dos encartes do Assaí (imagens) com trava rígida de confiança.

O site do Assaí publica as ofertas de Manaus como imagens (encartes). Este módulo:
1. acha cada preço pela vírgula e pelos dígitos vermelhos;
2. lê cada dígito por comparação com modelos conferidos visualmente;
3. só aceita o preço quando TODOS os dígitos batem com folga (senão descarta);
4. junta o nome impresso acima do preço (OCR) e marca preço do app Meu Assaí.

Dependências de imagem (numpy, opencv, pillow, rapidocr) são opcionais: se faltarem,
o coletor registra a falha e mantém a última coleta boa.
"""

from __future__ import annotations

import io
import re
import unicodedata
from pathlib import Path

MODELOS = Path(__file__).resolve().parent / "dados" / "assai_digitos.npz"

# Travas de leitura do dígito (distância média quadrática ao modelo mais próximo).
DIST_MAXIMA = 0.040
MARGEM_MINIMA = 0.018
CONF_NOME_MINIMA = 0.70


class LeitorIndisponivel(RuntimeError):
    pass


def _libs():
    try:
        import cv2  # noqa: F401
        import numpy as np  # noqa: F401
        from PIL import Image  # noqa: F401
    except ImportError as erro:  # pragma: no cover - depende do ambiente
        raise LeitorIndisponivel(f"Biblioteca de imagem ausente: {erro}") from erro
    import cv2
    import numpy as np
    from PIL import Image

    return cv2, np, Image


def fold(texto: str) -> str:
    n = unicodedata.normalize("NFKD", texto or "")
    return "".join(c for c in n if not unicodedata.combining(c)).upper()


def mascara_vermelha(im):
    _, np, _ = _libs()
    rgb = np.asarray(im.convert("RGB")).astype(int)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    return ((r > 150) & (g < 110) & (b < 110) & (r - g > 80)).astype(np.uint8)


def componentes(m):
    cv2, _, _ = _libs()
    n, _, stats, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    return [tuple(int(v) for v in stats[i][:4]) for i in range(1, n)]


def _vetor(g, corpo_h, lado=32):
    cv2, np, _ = _libs()
    h, w = g.shape
    s = 24.0 / max(corpo_h, 1)
    nw, nh = max(1, int(round(w * s))), max(1, int(round(h * s)))
    r = cv2.resize(g, (nw, nh), interpolation=cv2.INTER_AREA)
    out = np.zeros((lado + 8, lado), np.float32)
    nh2, nw2 = min(nh, lado + 8), min(nw, lado)
    ox = (lado - nw2) // 2
    out[:nh2, ox : ox + nw2] = r[:nh2, :nw2]
    return out


def achar_precos(im):
    """Devolve lista de preços localizados: dígitos, caixa e vetores normalizados."""
    _, np, _ = _libs()
    m = mascara_vermelha(im)
    esc = im.width / 768
    cs = componentes(m)
    digs = [c for c in cs if 15 * esc <= c[3] <= 26 * esc and 3.5 * esc <= c[2] <= 16 * esc]
    virg = [c for c in cs if 3 * esc <= c[2] <= 6.5 * esc and 5 * esc <= c[3] <= 9.5 * esc]
    precos = []
    vistos = set()
    for v in virg:
        vx, vy, vw, vh, = v
        base = vy + vh
        direita = sorted(
            [d for d in digs if -1 * esc <= d[0] - (vx + vw) <= 7 * esc and abs(d[1] + d[3] - (base - 1 * esc)) <= 3 * esc],
            key=lambda d: d[0],
        )
        if not direita:
            continue
        d1 = direita[0]
        direita = [d1] + sorted(
            [d for d in digs if d != d1 and d[0] > d1[0] and abs(d[1] - d1[1]) <= 3 * esc], key=lambda d: d[0]
        )
        if len(direita) < 2:
            continue
        d2 = direita[1]
        # um terceiro dígito colado depois dos centavos indica leitura estranha
        seguintes = [d for d in direita[2:] if -1 * esc <= d[0] - (d2[0] + d2[2]) <= 4 * esc]
        esq = sorted(
            [d for d in digs if -1 * esc <= vx - (d[0] + d[2]) <= 8 * esc and abs(d[1] + d[3] - (d1[1] + d1[3])) <= 3 * esc],
            key=lambda d: -d[0],
        )
        if not esq:
            continue
        inteiros = [esq[0]]
        while len(inteiros) < 3:
            ult = inteiros[-1]
            ant = [
                d
                for d in digs
                if d not in inteiros
                and -1 * esc <= ult[0] - (d[0] + d[2]) <= 6 * esc
                and abs(d[1] - ult[1]) <= 3 * esc
                and abs(d[1] + d[3] - ult[1] - ult[3]) <= 3 * esc
            ]
            if not ant:
                break
            inteiros.append(max(ant, key=lambda d: d[0]))
        inteiros = inteiros[::-1]
        todos = inteiros + [d1, d2]
        x0 = min(c[0] for c in todos)
        x1 = max(c[0] + c[2] for c in todos)
        y0 = min(c[1] for c in todos)
        y1 = max(c[1] + c[3] for c in todos)
        chave = (x0, y0)
        if chave in vistos:
            continue
        vistos.add(chave)
        # dígitos grudados (ex.: "44" de 449,90) logo à esquerda: leitura incompleta, descarta
        colado = any(
            15 * esc <= c[3] <= 26 * esc
            and c[2] > 16 * esc
            and c[0] + c[2] <= x0 + 2 * esc
            and x0 - (c[0] + c[2]) < 12 * esc
            and abs(c[1] - y0) < 5 * esc
            for c in cs
        )
        topo = min(c[1] for c in todos)
        normais = [c[1] + c[3] for c in todos if c[3] <= 20 * esc]
        corpo = (float(np.median(normais)) if normais else float(np.median([c[1] + c[3] for c in todos]))) - topo
        vetores = []
        for c in todos:
            x, y, w, h = c
            g = m[y : y + h, x : x + w].astype(np.float32)
            if y > topo:
                g = np.vstack([np.zeros((y - topo, w), np.float32), g])
            vetores.append(_vetor(g, corpo))
        precos.append(
            {
                "inteiros": len(inteiros),
                "caixa": (x0, y0, x1, y1),
                "esc": esc,
                "vetores": vetores,
                "colado": colado,
                "extra_direita": bool(seguintes),
            }
        )
    precos.sort(key=lambda p: (p["caixa"][1], p["caixa"][0]))
    return precos


class LeitorDigitos:
    def __init__(self, caminho: Path = MODELOS):
        _, np, _ = _libs()
        dados = np.load(caminho)
        self.vetores = dados["vetores"].astype(np.float32)
        self.rotulos = [str(r) for r in dados["rotulos"]]

    def ler(self, vetor):
        """Devolve (dígito ou None, distância, margem)."""
        _, np, _ = _libs()
        dist = np.mean((self.vetores - vetor) ** 2, axis=(1, 2))
        por_rotulo: dict[str, float] = {}
        for d, r in zip(dist, self.rotulos):
            d = float(d)
            if r not in por_rotulo or d < por_rotulo[r]:
                por_rotulo[r] = d
        ordem = sorted(por_rotulo.items(), key=lambda kv: kv[1])
        melhor, d1 = ordem[0]
        margem = ordem[1][1] - d1 if len(ordem) > 1 else 1.0
        if d1 > DIST_MAXIMA or margem < MARGEM_MINIMA:
            return None, d1, margem
        return melhor, d1, margem

    def ler_preco(self, preco: dict):
        """Centavos do preço, ou None se algum dígito não for seguro."""
        if preco.get("colado") or preco.get("extra_direita"):
            return None
        digitos = []
        for v in preco["vetores"]:
            d, _, _ = self.ler(v)
            if d is None:
                return None
            digitos.append(d)
        texto = "".join(digitos)
        if not re.fullmatch(r"\d{3,5}", texto):
            return None
        valor = int(texto)
        if valor <= 0 or valor > 500000:
            return None
        return valor


_OCR = None


def ocr_pagina(im) -> list[dict]:
    global _OCR
    try:
        from rapidocr_onnxruntime import RapidOCR
    except ImportError as erro:  # pragma: no cover
        raise LeitorIndisponivel(f"OCR ausente: {erro}") from erro
    _, np, Image = _libs()
    if _OCR is None:
        _OCR = RapidOCR()
    fator = 3
    grande = im.convert("RGB").resize((im.width * fator, im.height * fator), Image.LANCZOS)
    resultado, _ = _OCR(np.asarray(grande))
    saida = []
    for box, texto, score in resultado or []:
        xs = [p[0] / fator for p in box]
        ys = [p[1] / fator for p in box]
        saida.append(
            {
                "t": str(texto).strip(),
                "s": float(score),
                "x0": min(xs),
                "x1": max(xs),
                "y0": min(ys),
                "y1": max(ys),
                "cx": (min(xs) + max(xs)) / 2,
                "cy": (min(ys) + max(ys)) / 2,
                "h": max(ys) - min(ys),
            }
        )
    return saida


_LIXO = re.compile(r"^(RS|R\$|RSO|DE|POR|CADA|QUILO|OUILO|KG|UNIDADE|CADAUNIDADE)$")


def _tem_minuscula(texto: str) -> bool:
    letras = [c for c in texto if c.isalpha()]
    if not letras:
        return False
    return sum(1 for c in letras if c.islower()) / len(letras) > 0.3


def descrever(im, precos: list[dict], ocr: list[dict]) -> list[dict]:
    """Para cada preço, acha nome impresso, unidade (cada/kg), marca de app e ambiguidade."""
    esc = im.width / 768
    saida = []
    for p in precos:
        x0, y0, x1, y1 = p["caixa"]
        cx = (x0 + x1) / 2
        esq_lim, dir_lim = cx - 62 * esc, cx + 62 * esc
        for q in precos:
            if q is p:
                continue
            qx0, qy0, qx1, qy1 = q["caixa"]
            if qy1 < y0 - 90 * esc or qy0 > y1 + 5 * esc:
                continue
            qc = (qx0 + qx1) / 2
            if qc < cx:
                esq_lim = max(esq_lim, (qc + cx) / 2)
            elif qc > cx:
                dir_lim = min(dir_lim, (qc + cx) / 2)
        unidade = None
        for b in ocr:
            t = fold(b["t"]).replace(".", "").replace(" ", "")
            if b["y0"] >= y1 - 3 * esc and b["y0"] < y1 + 22 * esc and abs(b["cx"] - x1) < 40 * esc:
                if t in ("CADA", "CADAUNIDADE", "UNIDADE"):
                    unidade = "cada"
                elif t in ("QUILO", "OUILO", "KG", "QUILOKG"):
                    unidade = "kg"
        app = any(
            "APPMEUASSAI" in fold(b["t"]).replace(" ", "")
            and 0 <= b["y0"] - y1 < 30 * esc
            and abs(b["cx"] - cx) < 70 * esc
            for b in ocr
        )
        cand = []
        ambiguo = False
        for b in ocr:
            if b["y1"] > y0 - 4 * esc or b["y1"] < y0 - 75 * esc:
                continue
            if not (esq_lim <= b["cx"] <= dir_lim):
                continue
            t = fold(b["t"])
            if "TAMANHO" in t:
                ambiguo = True
            if _LIXO.match(t.replace(" ", "")) or re.fullmatch(r"[\d\s,./%-]+", t):
                continue
            if b["h"] > 14 * esc or b["h"] < 4 * esc:
                continue
            if _tem_minuscula(b["t"]):
                continue
            cand.append(b)
        acima = [
            q["caixa"][3]
            for q in precos
            if q is not p
            and esq_lim <= (q["caixa"][0] + q["caixa"][2]) / 2 <= dir_lim
            and q["caixa"][3] < y0 - 5 * esc
        ]
        if acima:
            lim = max(acima)
            cand = [b for b in cand if b["cy"] > lim + 8 * esc]
        cand.sort(key=lambda b: (b["cy"], b["x0"]))
        grupos: list[list[dict]] = []
        for b in cand:
            if grupos and abs(grupos[-1][0]["cy"] - b["cy"]) < 5 * esc:
                grupos[-1].append(b)
            else:
                grupos.append([b])
        nome = " ".join(" ".join(x["t"] for x in sorted(g, key=lambda b: b["x0"])) for g in grupos)
        nome = re.sub(r"\s+", " ", nome).strip()
        # confiança pela mediana: um logo pequeno mal lido não derruba um nome impresso legível
        notas = sorted(b["s"] for b in cand)
        conf = notas[len(notas) // 2] if notas else 0.0
        if "FRALDA" in fold(nome) or "ROUPAINTIMA" in fold(nome).replace(" ", ""):
            ambiguo = True
        saida.append({**p, "nome_bruto": nome, "unidade": unidade, "app": app, "conf_nome": round(conf, 3), "ambiguo": ambiguo})
    return saida


def abrir_imagem(conteudo: bytes):
    _, _, Image = _libs()
    im = Image.open(io.BytesIO(conteudo))
    im.load()
    return im.convert("RGB")
