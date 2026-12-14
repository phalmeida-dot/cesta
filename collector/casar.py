"""Agrupa ofertas do mesmo produto pelo EAN e, sem EAN, por nome parecido."""

from __future__ import annotations

import hashlib
import re

from .normalizar import centavos, fold, normalizar_ean, quantidade_json

_STOP = {
    "de", "da", "do", "das", "dos", "e", "em", "a", "o", "os", "as", "com",
    "para", "por", "tipo", "pct", "pacote", "embalagem", "emb", "un",
    "unidade", "produto", "sabor", "sache", "garrafa", "lata", "rolo",
}
_MEDIDA = re.compile(
    r"\d+(?:[.,]\d+)?\s*[x×]\s*\d+(?:[.,]\d+)?\s*(?:kgs?|g|gr|gramas?|mls?|ml|litros?|lts?|lt|l|un|und)\b"
    r"|\d+(?:[.,]\d+)?\s*(?:kgs?|g|gr|gramas?|mls?|ml|litros?|lts?|lt|l|unidades?|und|unid|un|rolos?|latas?)\b",
    re.IGNORECASE,
)


def _tokens(nome: str, marca: str) -> tuple[str, ...]:
    texto = _MEDIDA.sub(" ", fold(nome))
    marca_toks = set(re.findall(r"[a-z0-9]+", fold(marca)))
    saida = []
    for token in re.findall(r"[a-z0-9]+", texto):
        if token in _STOP or token in marca_toks or token.isdigit() or len(token) <= 1:
            continue
        saida.append(token)
    return tuple(sorted(set(saida)))


def assinatura(item: dict) -> tuple:
    quantidade = item.get("quantidade")
    unidade = item.get("unidade")
    if not quantidade or not unidade:
        tamanho = (None, None)
    else:
        tamanho = (round(float(quantidade), 4), unidade)
    marca = fold(item.get("marca") or "")
    tokens = _tokens(item.get("nome") or "", item.get("marca") or "")
    if not tokens and not marca:
        tokens = (fold(item.get("nome") or ""),)
    return (marca, tamanho, tokens)


def _jaccard(a: set[str], b: set[str]) -> float:
    if not a and not b:
        return 1.0
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def _tokens_marca(*marcas: str) -> set[str]:
    achados = set()
    for marca in marcas:
        achados.update(re.findall(r"[a-z0-9]+", fold(marca or "")))
    return achados


def _nome_e_gramatura(tokens_a, tokens_b, *marcas: str) -> bool:
    """O nome menor cabe no maior, e o que sobra é só a marca conhecida."""
    esquerda, direita = set(tokens_a), set(tokens_b)
    if len(esquerda) < 2 or len(direita) < 2:
        return False
    if esquerda == direita:
        return True
    menor, maior = (esquerda, direita) if len(esquerda) <= len(direita) else (direita, esquerda)
    if not menor <= maior:
        return False
    extras = maior - menor
    return not extras or extras <= _tokens_marca(*marcas)


def _pontuar(item: dict, grupo: dict) -> float | None:
    si = assinatura(item)
    sg = grupo["sig"]
    if si == sg:
        return 1.0
    if si[1] != sg[1]:
        return None
    if si[0] and sg[0] and si[0] != sg[0]:
        return None
    if _nome_e_gramatura(si[2], sg[2], si[0], sg[0]):
        return 0.97
    if si[0] != sg[0] or not si[2] or not sg[2]:
        return None
    inter = set(si[2]) & set(sg[2])
    if len(inter) < 2:
        return None
    ja = _jaccard(set(si[2]), set(sg[2]))
    if ja < 0.74:
        return None
    return ja


def _escolher_grupo(item: dict, grupos: list[dict]) -> dict | None:
    pontuados = []
    for grupo in grupos:
        nota = _pontuar(item, grupo)
        if nota is not None:
            pontuados.append((nota, grupo))
    if not pontuados:
        return None
    pontuados.sort(key=lambda par: -par[0])
    if len(pontuados) > 1 and pontuados[0][0] < 1 and pontuados[0][0] - pontuados[1][0] < 0.08:
        return None
    return pontuados[0][1]


def _mais_comum(valores) -> str:
    contagem: dict[str, int] = {}
    for valor in valores:
        if not valor or not str(valor).strip():
            continue
        texto = str(valor).strip()
        contagem[texto] = contagem.get(texto, 0) + 1
    if not contagem:
        return ""
    return sorted(contagem, key=lambda v: (-contagem[v], v))[0]


def _escolher_nome(membros: list[dict]) -> str:
    nomes = [m["nome"].strip() for m in membros if m.get("nome") and m["nome"].strip()]
    if not nomes:
        return "Produto"
    nomes.sort(key=lambda nome: (-min(len(nome), 110), nome))
    return nomes[0][:140]


def _escolher_imagem(membros: list[dict]) -> str:
    urls = [m["imagem"] for m in membros if m.get("imagem")]
    https = [url for url in urls if str(url).startswith("https://")]
    if https:
        return https[0]
    return urls[0] if urls else ""


def _escolher_medida(membros: list[dict]):
    pares = []
    for membro in membros:
        quantidade = membro.get("quantidade")
        unidade = membro.get("unidade")
        if quantidade and unidade:
            pares.append((round(float(quantidade), 4), unidade))
    if not pares:
        return None, None
    contagem: dict[tuple, int] = {}
    for par in pares:
        contagem[par] = contagem.get(par, 0) + 1
    quantidade, unidade = sorted(contagem, key=lambda par: (-contagem[par], par[1], par[0]))[0]
    return quantidade, unidade


def _id_semelhante(marca: str, quantidade, unidade, tokens: tuple[str, ...]) -> str:
    base = "|".join(
        [
            fold(marca),
            "" if quantidade is None else f"{float(quantidade):.4f}",
            unidade or "",
            " ".join(tokens),
        ]
    )
    return "sim:" + hashlib.sha1(base.encode()).hexdigest()[:16]


def _novo_grupo(item: dict, ean: str | None) -> dict:
    return {"ean": ean, "sig": assinatura(item), "membros": [item], "sufixo": ""}


def _chave_tamanho(item):
    quantidade = item.get("quantidade")
    unidade = item.get("unidade")
    if not quantidade or unidade not in {"kg", "l", "un"}:
        return None
    return (round(float(quantidade), 3), unidade)


def _separar_embalagens(grupo: dict) -> list[dict]:
    """O mesmo EAN em caixa e em unidade vira produtos diferentes."""
    por: dict = {}
    sem = []
    for membro in grupo["membros"]:
        chave = _chave_tamanho(membro)
        if chave is None:
            sem.append(membro)
        else:
            por.setdefault(chave, []).append(membro)
    if len(por) <= 1:
        return [grupo]
    tamanhos = sorted(por)
    if len({unidade for _, unidade in tamanhos}) == 1:
        menor, maior = tamanhos[0][0], tamanhos[-1][0]
        if menor > 0 and maior / menor < 1.8:
            return [grupo]
    saida = []
    for chave, membros in por.items():
        novo = _novo_grupo(membros[0], grupo["ean"])
        novo["membros"] = list(membros)
        novo["sufixo"] = f"{chave[0]:g}{chave[1]}"
        saida.append(novo)
    if sem and saida:
        saida[0]["membros"].extend(sem)
    return saida or [grupo]


def _finalizar(grupo: dict) -> dict | None:
    membros = grupo["membros"]
    por_mercado: dict[str, dict] = {}
    for membro in membros:
        if not membro.get("disponivel"):
            continue
        try:
            preco = float(membro.get("preco") or 0)
        except (TypeError, ValueError):
            continue
        if preco <= 0:
            continue
        mercado = membro["mercado"]
        atual = por_mercado.get(mercado)
        if atual is None or preco < float(atual.get("preco") or 0):
            por_mercado[mercado] = membro
    if not por_mercado:
        return None

    ofertas = []
    for membro in sorted(por_mercado.values(), key=lambda m: (centavos(m["preco"]), m["mercado"])):
        preco_c = centavos(membro["preco"])
        lista_c = centavos(membro.get("lista") if membro.get("lista") not in (None, "") else membro["preco"])
        if lista_c < preco_c:
            lista_c = preco_c
        oferta = {
            "mercado": membro["mercado"],
            "fonte": membro["fonte"],
            "preco": preco_c,
            "url": membro.get("url") or "",
        }
        if lista_c > preco_c:
            oferta["lista"] = lista_c
        ofertas.append(oferta)

    ean = grupo["ean"]
    quantidade, unidade = _escolher_medida(membros)
    marca = _mais_comum(m.get("marca") for m in membros)
    if ean:
        ident = f"ean:{ean}"
        if grupo.get("sufixo"):
            ident = f"{ident}:{grupo['sufixo']}"
    else:
        ident = _id_semelhante(marca, quantidade, unidade, grupo["sig"][2])
    produto = {
        "id": ident,
        "nome": _escolher_nome(membros),
        "ofertas": ofertas,
    }
    if marca:
        produto["marca"] = marca
    if ean:
        produto["ean"] = ean
    imagem = _escolher_imagem(membros)
    if imagem:
        produto["imagem"] = imagem
    if quantidade and unidade:
        produto["quantidade"] = quantidade_json(quantidade)
        produto["unidade"] = unidade
    return produto


def agrupar(itens: list[dict]) -> list[dict]:
    """Casa pelo EAN. Sem EAN, junta só o que tem marca, tamanho e nome compatíveis."""
    vivos = []
    for item in itens:
        if not item.get("disponivel"):
            continue
        try:
            if float(item.get("preco") or 0) <= 0:
                continue
        except (TypeError, ValueError):
            continue
        copia = dict(item)
        copia["ean"] = normalizar_ean(item.get("ean"))
        vivos.append(copia)

    grupos: list[dict] = []
    por_ean: dict[str, dict] = {}
    sem_ean = []
    for item in vivos:
        ean = item.get("ean")
        if ean:
            grupo = por_ean.get(ean)
            if grupo is None:
                grupo = _novo_grupo(item, ean)
                por_ean[ean] = grupo
                grupos.append(grupo)
            else:
                grupo["membros"].append(item)
        else:
            sem_ean.append(item)

    sem_ean.sort(key=lambda item: ((item.get("nome") or ""), item.get("mercado") or "", item.get("sku") or ""))
    for item in sem_ean:
        destino = _escolher_grupo(item, grupos)
        if destino is None:
            grupos.append(_novo_grupo(item, None))
        else:
            destino["membros"].append(item)

    produtos = []
    for grupo in grupos:
        for parte in _separar_embalagens(grupo):
            produto = _finalizar(parte)
            if produto:
                produtos.append(produto)
    produtos.sort(key=lambda produto: produto["id"])
    return produtos
