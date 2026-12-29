"""Assaí Atacadista em Manaus: encartes publicados no site oficial.

Fonte pública: https://www.assai.com.br/sites/default/files/static/ofertas_assai.json
(a mesma que a página https://www.assai.com.br/ofertas usa). As ofertas são imagens.
Só entram encartes vigentes que valem para as lojas de Manaus.

O resultado vai para data/assai.json, separado do catálogo: preço de encarte tem
validade e não se mistura com preço de site. O app Meu Assaí exige cadastro/CPF
para ofertas personalizadas; aqui entram só os preços "NO APP MEU ASSAÍ"
impressos nos encartes públicos.
"""

from __future__ import annotations

import json
import re
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from collector.normalizar import extrair_medida

FUSO = timezone(timedelta(hours=-4))
URL_JSON = "https://www.assai.com.br/sites/default/files/static/ofertas_assai.json"
URL_SITE = "https://www.assai.com.br"
URL_OFERTAS = "https://www.assai.com.br/ofertas"
CABECALHOS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
    ),
    "Accept": "application/json, text/javascript, image/*, */*; q=0.01",
    "Accept-Language": "pt-BR,pt;q=0.9",
    "Referer": URL_OFERTAS,
}
PAUSA_ROBOTS = 10.0  # robots.txt do Assaí pede Crawl-delay: 10
TEMPO_MAXIMO_S = 420
LOJAS_MANAUS = {
    "210": "Assaí Manaus Torquato",
    "146": "Assaí Manaus II",
    "122": "Assaí Manaus Grande Circular",
    "220": "Assaí Manaus Bola da Suframa",
}
CIDADE_MANAUS = 130

NOTA_APP = (
    "O app Meu Assaí exige cadastro (e CPF para os descontos do clube) para mostrar ofertas "
    "personalizadas. O Cesta mostra apenas os preços \"No app Meu Assaí\" impressos nos encartes "
    "públicos do site, com o selo de preço do app."
)


def _data(texto) -> date | None:
    try:
        return datetime.strptime(str(texto).strip(), "%d/%m/%Y").date()
    except (TypeError, ValueError):
        return None


def lojas_manaus(doc: dict) -> dict[str, str]:
    saida = {}
    for loja in doc.get("lojas") or []:
        nome = str(loja.get("name") or "")
        if loja.get("city_id") == CIDADE_MANAUS or "manaus" in nome.lower():
            saida[str(loja.get("loja_id"))] = nome
    return saida or dict(LOJAS_MANAUS)


def encartes_vigentes(doc: dict, hoje: date) -> list[dict]:
    """Encartes vigentes hoje que valem para lojas de Manaus."""
    manaus = lojas_manaus(doc)
    saida = []
    for oferta in doc.get("ofertas") or []:
        inicio, fim = _data(oferta.get("start_date")), _data(oferta.get("end_date"))
        if not inicio or not fim or not (inicio <= hoje <= fim):
            continue
        imagens = [i.get("url") for i in oferta.get("images") or [] if i.get("url")]
        if not imagens:
            continue
        if oferta.get("lojas"):
            ids = sorted({str(l.get("loja_id")) for l in oferta["lojas"]} & set(manaus))
            if not ids:
                continue
            lojas = [manaus[i] for i in ids]
        else:
            titulo = f"{oferta.get('title') or ''} {oferta.get('custom_text') or ''}".lower()
            if "manaus" not in titulo:
                continue
            lojas = sorted(manaus.values())
        urls = [u if u.startswith("http") else URL_SITE + u for u in imagens]
        saida.append(
            {
                "id": str(oferta.get("id_oferta") or oferta.get("id") or oferta.get("nid") or ""),
                "origem": oferta.get("origem") or "",
                "titulo": oferta.get("title") or oferta.get("custom_text") or "",
                "valido_de": inicio.isoformat(),
                "valido_ate": fim.isoformat(),
                "lojas": lojas,
                "imagens": urls,
            }
        )
    return saida


_PACOTE = re.compile(r"\b(PACOTE|PACOYE|PACK|CAIXETA|CAIXA|EMBALAGEM|FARDO|BANDEJA)\s*(?:COM\s*)?(\d{1,3})\s*(?:UNIDADES|UNID|UN)\b")


def limpar_nome(bruto: str) -> str:
    texto = re.sub(r"\s+", " ", bruto or "").strip()
    texto = texto.replace("P0UCH", "POUCH").replace("S0OML", "500ML")
    # OCR troca 0 por O dentro de números: "4OOG" -> "400G", "3O UNIDADES" -> "30 UNIDADES"
    texto = re.sub(r"(?<=\d)O(?=\d|\s*(?:G|KG|ML|L|UN)\b)", "0", texto)
    texto = re.sub(r"(?<=\d)O(?=O)", "0", texto)
    texto = re.sub(r"(?<=\sO)(?=\d)", "0", texto)
    texto = re.sub(r"\bS(?=\d{2}(?:ML|G)\b)", "5", texto)
    palavras = texto.split(" ")
    while len(palavras) > 2 and palavras[0] == palavras[1]:
        palavras.pop(0)  # logo repetido lido duas vezes
    if len(palavras) > 2 and len(palavras[0]) >= 4 and palavras[1].startswith(palavras[0]):
        palavras.pop(0)  # "PERNIL PERNILSUINO" vira "PERNILSUINO"
    return " ".join(palavras)


def medida_do_nome(nome: str, unidade_preco: str | None):
    if unidade_preco == "kg":
        return 1.0, "kg"
    pacote = _PACOTE.search(nome)
    if pacote and int(pacote.group(2)) >= 2:
        return float(pacote.group(2)), "un"
    medida = extrair_medida(nome)
    if medida is None:
        return None, None
    return medida.quantidade, medida.unidade


def _baixar(sessao, url: str, timeout: float = 45):
    resposta = sessao.get(url, headers=CABECALHOS, timeout=timeout)
    if resposta.status_code != 200:
        raise ErroHTTP(resposta.status_code)
    return resposta


class ErroHTTP(RuntimeError):
    def __init__(self, codigo: int):
        super().__init__(f"HTTP {codigo}")
        self.codigo = codigo


def tipo_do_erro(erro: Exception) -> str:
    """Motivo curto para guardar no arquivo público: sem endereço, sem conteúdo."""
    if isinstance(erro, ErroHTTP):
        return f"HTTP {erro.codigo}"
    nome = type(erro).__name__
    if "Timeout" in nome:
        return "tempo esgotado"
    if "Connection" in nome or "SSL" in nome:
        return "sem conexão"
    if "Image" in nome:
        return "imagem ilegível"
    return f"erro na leitura ({nome})"


class Assai:
    id = "assai"

    def __init__(self, saida: Path | str = "data/assai.json", hoje: date | None = None, sessao=None):
        self.saida = Path(saida)
        self.hoje = hoje
        self.sessao = sessao

    def _sessao(self):
        if self.sessao is not None:
            return self.sessao
        import requests

        return requests.Session()

    def coletar(self) -> dict:
        from collector import assai_encarte as leitor

        inicio_t = time.monotonic()
        hoje = self.hoje or datetime.now(FUSO).date()
        sessao = self._sessao()
        resposta = _baixar(sessao, URL_JSON + "?v=" + str(int(time.time())))
        try:
            doc = resposta.json()
        except ValueError as erro:
            raise RuntimeError("O JSON de ofertas do Assaí não veio em JSON (bloqueio anti-robô?).") from erro
        if not isinstance(doc, dict) or not isinstance(doc.get("ofertas"), list):
            raise RuntimeError("Formato inesperado no JSON de ofertas do Assaí.")
        encartes = encartes_vigentes(doc, hoje)
        digitos = leitor.LeitorDigitos()
        ofertas = []
        descartes = {"preco_inseguro": 0, "nome_inseguro": 0, "ambiguo": 0, "paginas_com_erro": 0}
        erros: list[dict] = []
        paginas = 0
        ultimo_acesso = time.monotonic()
        for encarte in encartes:
            for numero, url in enumerate(encarte["imagens"], 1):
                if time.monotonic() - inicio_t > TEMPO_MAXIMO_S:
                    raise RuntimeError("Tempo máximo da leitura dos encartes do Assaí esgotado.")
                espera = PAUSA_ROBOTS - (time.monotonic() - ultimo_acesso)
                if espera > 0 and "cloudfront" not in url:
                    time.sleep(espera)
                try:
                    img = _baixar(sessao, url)
                    ultimo_acesso = time.monotonic()
                    im = leitor.abrir_imagem(img.content)
                    precos = leitor.achar_precos(im)
                    ocr = leitor.ocr_pagina(im)
                    descritos = leitor.descrever(im, precos, ocr)
                except leitor.LeitorIndisponivel:
                    raise
                except Exception as erro:  # página com problema não derruba as outras
                    descartes["paginas_com_erro"] += 1
                    erros.append({"encarte": encarte["id"], "pagina": numero, "tipo": tipo_do_erro(erro)})
                    print(f"  [assai] página {numero} do encarte {encarte['id']} ignorada: {tipo_do_erro(erro)}", flush=True)
                    continue
                paginas += 1
                for item in descritos:
                    centavos = digitos.ler_preco(item)
                    if centavos is None:
                        descartes["preco_inseguro"] += 1
                        continue
                    if item["ambiguo"]:
                        descartes["ambiguo"] += 1
                        continue
                    nome = limpar_nome(item["nome_bruto"])
                    if len(re.sub(r"[^A-Z]", "", nome.upper())) < 4 or item["conf_nome"] < leitor.CONF_NOME_MINIMA:
                        descartes["nome_inseguro"] += 1
                        continue
                    quantidade, unidade = medida_do_nome(nome, item["unidade"])
                    ofertas.append(
                        {
                            "nome": nome,
                            "preco": centavos,
                            "canal": "app" if item["app"] else "encarte",
                            "venda": "kg" if item["unidade"] == "kg" else "cada",
                            "quantidade": quantidade,
                            "unidade": unidade,
                            "encarte": encarte["id"],
                            "valido_de": encarte["valido_de"],
                            "valido_ate": encarte["valido_ate"],
                            "imagem": url,
                            "lojas": encarte["lojas"],
                        }
                    )
        return {
            "gerado_em": datetime.now(FUSO).replace(microsecond=0).isoformat(),
            "fonte": "Assaí Atacadista — encartes do site oficial",
            "url": URL_OFERTAS,
            "url_dados": URL_JSON,
            "lojas": [{"id": k, "nome": v} for k, v in sorted(lojas_manaus(doc).items())],
            "encartes": [{k: v for k, v in e.items()} for e in encartes],
            "paginas_lidas": paginas,
            "paginas_total": sum(len(e["imagens"]) for e in encartes),
            "descartes": descartes,
            "erros": erros,
            "nota_app": NOTA_APP,
            "ofertas": ofertas,
        }


def _vigente(doc: dict | None, hoje: date) -> bool:
    if not doc or not doc.get("ofertas"):
        return False
    return any((_data_iso(o.get("valido_ate")) or hoje) >= hoje for o in doc["ofertas"])


def _data_iso(texto) -> date | None:
    try:
        return date.fromisoformat(str(texto))
    except (TypeError, ValueError):
        return None


def _motivo(erro: Exception) -> str:
    """RuntimeError é frase nossa; o resto (requests, OCR) pode citar endereço e vira só o tipo."""
    return re.sub(r"https?://\S+", "", str(erro))[:300] if type(erro) in {RuntimeError, ErroHTTP} else tipo_do_erro(erro)


def atualizar(caminho: Path | str = "data/assai.json", hoje: date | None = None, coletor: Assai | None = None) -> dict:
    """Atualiza data/assai.json. Em falha, mantém a última coleta ainda vigente."""
    caminho = Path(caminho)
    hoje = hoje or datetime.now(FUSO).date()
    anterior = None
    if caminho.exists():
        try:
            anterior = json.loads(caminho.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            anterior = None
    coletor = coletor or Assai(caminho, hoje)
    try:
        novo = coletor.coletar()
        if not novo["ofertas"] and novo["encartes"] and _vigente(anterior, hoje):
            raise RuntimeError("Nenhum preço seguro foi lido nos encartes vigentes.")
        erros_pagina = int((novo.get("descartes") or {}).get("paginas_com_erro") or 0)
        if (
            erros_pagina > 0
            and anterior
            and _vigente(anterior, hoje)
            and len(anterior.get("ofertas") or []) > len(novo.get("ofertas") or [])
        ):
            # Leitura parcial (ex.: HTTP 403 em páginas do encarte): não troca uma
            # coleta anterior ainda vigente e mais completa por uma menor.
            mantido = dict(anterior)
            mantido["status"] = "parcial"
            mantido["mantido"] = True
            mantido["erro"] = (
                f"Coleta parcial: {erros_pagina} página(s) de encarte com erro e "
                f"{len(novo.get('ofertas') or [])} ofertas lidas; mantida a coleta anterior com "
                f"{len(anterior.get('ofertas') or [])} ofertas."
            )
            print(f"  [assai] {mantido['erro']}", flush=True)
            caminho.write_text(json.dumps(mantido, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            return mantido
        novo["status"] = "parcial" if erros_pagina else "ok"
        novo["mantido"] = False
        novo["erro"] = None
        if erros_pagina:
            lidas = int(novo.get("paginas_lidas") or 0)
            novo["aviso"] = f"{lidas} de {novo.get('paginas_total') or lidas + erros_pagina} páginas do encarte lidas."
            tipos = sorted({e["tipo"] for e in novo.get("erros") or []})
            if tipos:
                novo["aviso"] += " Motivo: " + ", ".join(tipos) + "."
        caminho.write_text(json.dumps(novo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        return novo
    except Exception as erro:  # nunca derruba o restante da coleta
        print(f"  [assai] falha: {erro}", flush=True)
        if anterior and _vigente(anterior, hoje):
            mantido = dict(anterior)
            mantido["status"] = "falhou"
            mantido["mantido"] = True
            mantido["erro"] = _motivo(erro)
            caminho.write_text(json.dumps(mantido, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            return mantido
        vazio = {
            "gerado_em": None,
            "fonte": "Assaí Atacadista — encartes do site oficial",
            "url": URL_OFERTAS,
            "status": "falhou",
            "mantido": False,
            "erro": _motivo(erro),
            "nota_app": NOTA_APP,
            "encartes": [],
            "ofertas": [],
        }
        caminho.write_text(json.dumps(vazio, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        return vazio
