"""Extrator local Gemma 4 com visão. Chamada serial, cache por hash, descarte de baixa confiança.

Lê URL e modelo de motor.json. No Zeroum o caminho padrão é
C:/Users/phalm/.openclaw/scripts/motor.json. Sem motor, não inventa oferta.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import urllib.request
from pathlib import Path

CONFIANCA_MINIMA = 0.72
PROMPT = (
    "Leia o encarte e devolva SOMENTE um JSON {\"ofertas\":[{\"produto\":\"...\",\"preco_reais\":0.00,"
    "\"condicoes\":\"\",\"confianca\":0.0}]}. preco_reais é o preço à vista em reais. "
    "Não invente item nem preço. Se não tiver certeza, omita o item ou use confianca abaixo de 0.72. "
    "Ignore parcela, 'a partir de' e preço cortado ilegível."
)


def caminhos_motor() -> list[Path]:
    env = os.environ.get("CESTA_MOTOR_JSON")
    saida = []
    if env:
        saida.append(Path(env))
    saida.extend(
        [
            Path(r"C:/Users/phalm/.openclaw/scripts/motor.json"),
            Path.home() / ".openclaw" / "scripts" / "motor.json",
            Path("motor.json"),
        ]
    )
    return saida


def ler_motor(caminho: Path | None = None) -> dict | None:
    candidatos = [caminho] if caminho else caminhos_motor()
    for p in candidatos:
        if p and p.exists():
            try:
                doc = json.loads(p.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if isinstance(doc, dict):
                return doc
    return None


def _url_modelo(motor: dict) -> tuple[str, str]:
    url = str(motor.get("url") or motor.get("base_url") or motor.get("endpoint") or "").rstrip("/")
    modelo = str(motor.get("modelo") or motor.get("model") or motor.get("modelo_visao") or "")
    if url and not url.endswith("/chat/completions"):
        if url.endswith("/v1"):
            url = url + "/chat/completions"
        elif "/inference/v1" in url and not url.endswith("/chat/completions"):
            url = url.rstrip("/") + "/chat/completions"
    return url, modelo


def hash_bytes(conteudo: bytes) -> str:
    return hashlib.sha256(conteudo).hexdigest()


class ExtratorGemma:
    def __init__(self, cache_dir: Path | str, motor: dict | None = None):
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.motor = motor if motor is not None else ler_motor()
        self._ocupado = False

    def disponivel(self) -> bool:
        return False  # Cesta não usa mais Gemma 4
        if not self.motor:
            return False
        url, modelo = _url_modelo(self.motor)
        return bool(url and modelo)

    def _cache(self, chave: str) -> Path:
        return self.cache_dir / f"{chave}.json"

    def extrair_imagem(self, conteudo: bytes, mime: str = "image/jpeg") -> list[dict]:
        chave = hash_bytes(conteudo)
        guardado = self._cache(chave)
        if guardado.exists():
            try:
                return json.loads(guardado.read_text(encoding="utf-8")).get("ofertas") or []
            except (OSError, ValueError):
                pass
        if not self.disponivel():
            return []
        if self._ocupado:
            raise RuntimeError("Gemma ocupado: chamada deve ser serial")
        self._ocupado = True
        try:
            ofertas = self._chamar(conteudo, mime)
        finally:
            self._ocupado = False
        guardado.write_text(json.dumps({"ofertas": ofertas}, ensure_ascii=False), encoding="utf-8")
        return ofertas

    def _chamar(self, conteudo: bytes, mime: str) -> list[dict]:
        raise RuntimeError('Leitura pelo Gemma desativada para o Cesta')
        url, modelo = _url_modelo(self.motor or {})
        b64 = base64.b64encode(conteudo).decode("ascii")
        corpo = {
            "model": modelo,
            "temperature": 0,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": PROMPT},
                        {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
                    ],
                }
            ],
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(corpo).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=180) as resp:
            doc = json.loads(resp.read().decode("utf-8"))
        texto = (((doc.get("choices") or [{}])[0].get("message") or {}).get("content")) or ""
        return filtrar_resposta(texto)


def filtrar_resposta(texto: str) -> list[dict]:
    bruto = texto.strip()
    m = re.search(r"\{.*\}", bruto, re.S)
    if not m:
        return []
    try:
        doc = json.loads(m.group(0))
    except ValueError:
        return []
    saida = []
    for item in doc.get("ofertas") or []:
        try:
            conf = float(item.get("confianca") or 0)
        except (TypeError, ValueError):
            continue
        if conf < CONFIANCA_MINIMA:
            continue
        nome = re.sub(r"\s+", " ", str(item.get("produto") or "")).strip()
        preco = item.get("preco_centavos")
        if preco is None and item.get("preco_reais") is not None:
            try:
                preco = int(round(float(str(item.get("preco_reais")).replace(",", ".")) * 100))
            except (TypeError, ValueError):
                continue
        try:
            preco = int(preco)
        except (TypeError, ValueError):
            continue
        if len(nome) < 3 or preco <= 0:
            continue
        saida.append(
            {
                "produto": nome[:180],
                "preco": preco,
                "condicoes": str(item.get("condicoes") or "")[:240],
                "confianca": conf,
            }
        )
    return saida


def imagem_da_pagina_pdf(conteudo: bytes, pagina: int = 0) -> bytes:
    try:
        import pymupdf as fitz
    except ImportError:
        import fitz
    doc = fitz.open(stream=conteudo, filetype="pdf")
    try:
        pix = doc[pagina].get_pixmap(matrix=fitz.Matrix(1.6, 1.6), alpha=False)
        return pix.tobytes("jpeg")
    finally:
        doc.close()
