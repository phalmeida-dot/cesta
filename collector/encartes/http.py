"""HTTP com a biblioteca padrão: funciona no Windows e no Linux, sem requests."""

from __future__ import annotations

import json
import ssl
import time
import urllib.error
import urllib.request
from typing import Any

UA = "CestaManaus/1.0 (comparador pessoal de precos de supermercado; Manaus-AM)"


class ErroHTTP(RuntimeError):
    def __init__(self, codigo: int, motivo: str = ""):
        self.codigo = codigo
        self.motivo = motivo
        super().__init__(motivo or f"HTTP {codigo}")


def motivo_http(codigo: int, corpo: bytes | str = "") -> str:
    texto = corpo.decode("utf-8", "replace") if isinstance(corpo, (bytes, bytearray)) else str(corpo or "")
    if codigo == 403 and "block access from your country" in texto.lower():
        return "HTTP 403 CloudFront (bloqueio geográfico)"
    if codigo == 403:
        return "HTTP 403"
    return f"HTTP {codigo}"


def get(url: str, *, timeout: float = 45, tentativas: int = 2, cabecalhos: dict | None = None, pausa: float = 1.5) -> tuple[int, bytes, str]:
    """GET limitado. Não disfarça o cliente para contornar bloqueio."""
    headers = {"User-Agent": UA, "Accept": "*/*", "Accept-Language": "pt-BR,pt;q=0.9"}
    if cabecalhos:
        headers.update(cabecalhos)
    ultimo: Exception | None = None
    for i in range(max(1, tentativas)):
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=ssl.create_default_context()) as resp:
                corpo = resp.read()
                return int(resp.status), corpo, resp.headers.get_content_type() or ""
        except urllib.error.HTTPError as erro:
            corpo = erro.read() if erro.fp else b""
            if erro.code in {429, 500, 502, 503, 504} and i + 1 < tentativas:
                time.sleep(pausa * (i + 1))
                continue
            raise ErroHTTP(erro.code, motivo_http(erro.code, corpo)) from erro
        except (urllib.error.URLError, TimeoutError, ssl.SSLError) as erro:
            ultimo = erro
            if i + 1 < tentativas:
                time.sleep(pausa * (i + 1))
                continue
            raise RuntimeError("sem conexão") from erro
    raise RuntimeError(str(ultimo) if ultimo else "falha HTTP")


def get_json(url: str, **kwargs) -> Any:
    codigo, corpo, _ = get(url, **kwargs)
    if codigo != 200:
        raise ErroHTTP(codigo)
    return json.loads(corpo.decode("utf-8"))


def get_texto(url: str, **kwargs) -> str:
    _, corpo, _ = get(url, **kwargs)
    return corpo.decode("utf-8", "replace")
