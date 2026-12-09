"""Varredura do catálogo público da VTEX, por categoria, com paginação de 50."""

from __future__ import annotations

from .http import Cliente
from .normalizar import extrair_medida, fold, limpar_nome, normalizar_ean

_INCLUIR = (
    "alimento", "bebida", "limpeza", "higiene", "roupa", "infantil", "pet",
    "horti", "carne", "frios", "mercearia", "padaria", "descart", "enoteca",
    "cafeteria", "suplemento", "congelad", "perfum",
)
_EXCLUIR = (
    "vestuario", "automot", "eletro", "papelaria", "jardin", "esporte",
    "utilidade", "bazar", "eletron", "drogaria", "destaque",
)


def raiz_inclusa(nome: str) -> bool:
    from .normalizar import fold

    texto = fold(nome)
    if any(parte in texto for parte in _EXCLUIR):
        return False
    return any(parte in texto for parte in _INCLUIR)


def _absoluto(url: str | None, host: str) -> str:
    if not url:
        return ""
    url = url.strip()
    if url.startswith("//"):
        url = "https:" + url
    elif url.startswith("/"):
        url = f"https://{host}{url}"
    if url.startswith("http://"):
        url = "https://" + url[len("http://") :]
    return url


def _nome_do_item(produto: dict, item: dict) -> str:
    """Prefere o nome do produto quando ele já traz a gramatura.

    O `nameComplete` da VTEX costuma repetir o nome e fica ilegível.
    """
    nome_produto = limpar_nome(produto.get("productName"))
    nome_item = limpar_nome(item.get("name"))
    completo = limpar_nome(item.get("nameComplete"))
    if nome_produto and extrair_medida(nome_produto):
        return nome_produto
    if nome_item and extrair_medida(nome_item):
        if nome_produto and fold(nome_item) not in fold(nome_produto) and fold(nome_produto) not in fold(nome_item):
            return limpar_nome(f"{nome_produto} {nome_item}")
        return nome_item if len(nome_item) >= len(nome_produto) else nome_produto
    if completo and extrair_medida(completo):
        return completo
    return nome_produto or nome_item or completo


def mapear_produto(produto: dict, host: str) -> list[dict]:
    link = produto.get("link") or ""
    if not link and produto.get("linkText"):
        link = f"https://{host}/{produto['linkText']}/p"
    link = _absoluto(link, host)
    marca = limpar_nome(produto.get("brand"))
    saida = []
    for item in produto.get("items") or []:
        nome = _nome_do_item(produto, item)
        if not nome:
            continue
        imagens = item.get("images") or []
        imagem = _absoluto(imagens[0].get("imageUrl") if imagens else "", host)
        sellers = item.get("sellers") or []
        if not sellers:
            continue
        oferta = (sellers[0] or {}).get("commertialOffer") or {}
        try:
            preco = float(oferta.get("Price") or 0)
        except (TypeError, ValueError):
            preco = 0.0
        try:
            lista = float(oferta.get("ListPrice") or 0)
        except (TypeError, ValueError):
            lista = 0.0
        if lista < preco:
            lista = preco
        disponivel = preco > 0 and oferta.get("IsAvailable") is not False
        medida = extrair_medida(nome, item.get("measurementUnit"), item.get("unitMultiplier"))
        saida.append(
            {
                "sku": str(item.get("itemId") or ""),
                "ean": normalizar_ean(item.get("ean")),
                "nome": nome,
                "marca": marca,
                "preco": preco,
                "lista": lista or preco,
                "disponivel": disponivel,
                "url": link,
                "imagem": imagem,
                "quantidade": medida.quantidade if medida else None,
                "unidade": medida.unidade if medida else None,
            }
        )
    return saida


def _total(cabecalho: str | None, fallback: int) -> int:
    if not cabecalho or "/" not in cabecalho:
        return fallback
    try:
        return int(cabecalho.rsplit("/", 1)[-1])
    except ValueError:
        return fallback


def _pagina(cliente: Cliente, host: str, caminho: str, inicio: int, fim: int) -> tuple[list, int]:
    url = f"https://{host}/api/catalog_system/pub/products/search"
    resposta = cliente.get(url, params={"fq": f"C:{caminho}", "_from": inicio, "_to": fim})
    if resposta.status_code not in {200, 206}:
        raise RuntimeError(f"HTTP {resposta.status_code} em {caminho} ({inicio}-{fim})")
    dados = resposta.json()
    if not isinstance(dados, list):
        raise RuntimeError(f"resposta inesperada em {caminho}: {str(dados)[:160]}")
    total = _total(resposta.headers.get("resources"), len(dados))
    return dados, total


def _absorver(produtos, host, acc, vistos, max_itens) -> bool:
    for produto in produtos:
        for item in mapear_produto(produto, host):
            if not item["disponivel"] or not item["sku"]:
                continue
            if item["sku"] in vistos:
                continue
            vistos.add(item["sku"])
            acc.append(item)
            if max_itens and len(acc) >= max_itens:
                return True
    return False


def _varrer(cliente: Cliente, host: str, no: dict, caminho: str, acc: list, vistos: set, max_itens: int) -> None:
    if max_itens and len(acc) >= max_itens:
        return
    filhos = no.get("children") or []
    try:
        primeira, total = _pagina(cliente, host, caminho, 0, 49)
    except Exception as erro:
        print(f"  erro em {caminho}: {erro}", flush=True)
        for filho in filhos:
            _varrer(cliente, host, filho, f"{caminho}/{filho['id']}", acc, vistos, max_itens)
        return
    if total > 2500 and filhos:
        print(f"  {no.get('name')} ({total}) dividido em {len(filhos)} subcategorias", flush=True)
        for filho in filhos:
            _varrer(cliente, host, filho, f"{caminho}/{filho['id']}", acc, vistos, max_itens)
        return
    if _absorver(primeira, host, acc, vistos, max_itens):
        return
    limite = min(total, 2500)
    inicio = 50
    while inicio < limite:
        if max_itens and len(acc) >= max_itens:
            return
        fim = min(inicio + 49, limite - 1)
        try:
            pagina, _ = _pagina(cliente, host, caminho, inicio, fim)
        except Exception as erro:
            print(f"  erro na página {inicio} de {caminho}: {erro}", flush=True)
            inicio += 50
            continue
        if not pagina:
            break
        if _absorver(pagina, host, acc, vistos, max_itens):
            return
        if inicio % 500 == 0:
            print(f"  {no.get('name')}: {inicio}/{limite}", flush=True)
        inicio += 50
    if total > 2500 and not filhos:
        print(f"  aviso: {no.get('name')} truncado em 2500 de {total}", flush=True)


def arvore(cliente: Cliente, host: str) -> list:
    url = f"https://{host}/api/catalog_system/pub/category/tree/3"
    resposta = cliente.get(url)
    if resposta.status_code not in {200, 206}:
        raise RuntimeError(f"árvore de categorias HTTP {resposta.status_code}")
    dados = resposta.json()
    if not isinstance(dados, list):
        raise RuntimeError("árvore de categorias inválida")
    return dados


def varrer_catalogo(cliente: Cliente, host: str, *, max_itens: int = 0) -> list[dict]:
    raizes = [no for no in arvore(cliente, host) if raiz_inclusa(no.get("name") or "")]
    print(f"  {host}: {len(raizes)} departamentos", flush=True)
    acc: list[dict] = []
    vistos: set[str] = set()
    for raiz in raizes:
        if max_itens and len(acc) >= max_itens:
            break
        antes = len(acc)
        print(f"  departamento {raiz.get('name')}", flush=True)
        try:
            _varrer(cliente, host, raiz, str(raiz["id"]), acc, vistos, max_itens)
        except Exception as erro:
            print(f"  departamento {raiz.get('name')} interrompido: {erro}", flush=True)
        print(f"    +{len(acc) - antes} (total {len(acc)})", flush=True)
    return acc
