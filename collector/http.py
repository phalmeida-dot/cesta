"""Cliente HTTP com pausa, retentativa e user-agent identificado.

Não acessa a página HTML /busca/, proibida no robots.txt das lojas VTEX.
"""

from __future__ import annotations

import re
import time
import urllib.parse

import requests

UA = "CestaManaus/1.0 (comparador pessoal de precos de supermercado; Manaus-AM)"


def assert_api(url: str) -> None:
    path = urllib.parse.urlparse(url).path or ""
    if re.search(r"/busca(?:/|$)", path, re.IGNORECASE):
        raise RuntimeError(
            "A página HTML /busca/ está proibida no robots.txt. Use só a API."
        )


class Cliente:
    def __init__(self, pausa: float = 0.3, tentativas: int = 4, timeout: float = 45):
        self.pausa = pausa
        self.tentativas = tentativas
        self.timeout = timeout
        self.sessao = requests.Session()
        self.sessao.headers.update(
            {
                "User-Agent": UA,
                "Accept": "application/json",
                "Accept-Language": "pt-BR,pt;q=0.9",
            }
        )
        self._ultimo = 0.0
        self.requisicoes = 0

    def _esperar(self) -> None:
        falta = self.pausa - (time.monotonic() - self._ultimo)
        if falta > 0:
            time.sleep(falta)

    def request(self, method: str, url: str, **kwargs) -> requests.Response:
        assert_api(url)
        kwargs.setdefault("timeout", self.timeout)
        ultimo_erro: Exception | None = None
        resposta: requests.Response | None = None
        for tentativa in range(self.tentativas):
            self._esperar()
            try:
                resposta = self.sessao.request(method, url, **kwargs)
                self._ultimo = time.monotonic()
                self.requisicoes += 1
                if resposta.status_code in {429, 500, 502, 503, 504}:
                    time.sleep(self._backoff(resposta, tentativa))
                    continue
                return resposta
            except requests.RequestException as erro:
                ultimo_erro = erro
                self._ultimo = time.monotonic()
                time.sleep(self._backoff(None, tentativa))
        if resposta is not None and resposta.status_code in {429, 500, 502, 503, 504}:
            return resposta
        if ultimo_erro:
            raise ultimo_erro
        assert resposta is not None
        return resposta

    @staticmethod
    def _backoff(resposta: requests.Response | None, tentativa: int) -> float:
        if resposta is not None:
            retry = resposta.headers.get("Retry-After")
            if retry and retry.isdigit():
                return min(int(retry), 20)
        return min(12.0, 1.5 * (2**tentativa))

    def get(self, url: str, **kwargs) -> requests.Response:
        return self.request("GET", url, **kwargs)

    def post(self, url: str, **kwargs) -> requests.Response:
        return self.request("POST", url, **kwargs)
