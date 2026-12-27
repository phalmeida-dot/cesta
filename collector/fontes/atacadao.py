"""Atacadão com sessão no CEP de Manaus e preço por loja via simulação."""

from __future__ import annotations

from collector.mesclar import Coleta
from collector.vtex import varrer_catalogo

from .base import Fonte

CEP = "69090002"
LOJAS = (
    ("atacadaobr286", "atacadao_japiim"),
    ("atacadaobr149", "atacadao_cidade_nova"),
)


class Atacadao(Fonte):
    id = "atacadao"
    host = "www.atacadao.com.br"

    def coletar(self, cliente, *, max_itens: int = 0) -> Coleta:
        self._abrir_sessao(cliente)
        self._conferir_regioes(cliente)
        varredura = varrer_catalogo(cliente, self.host, max_itens=max_itens)
        meta = {item["sku"]: item for item in varredura.itens if item.get("sku")}
        print(f"  {len(meta)} SKUs com preço na sessão de Manaus; simulando as duas lojas", flush=True)
        simulado, falhas, lotes, perdidos = self._simular(cliente, list(meta))
        itens = []
        for sku, por_seller in simulado.items():
            base = meta.get(sku)
            if not base:
                continue
            for seller, mercado in LOJAS:
                oferta = por_seller.get(seller)
                if not oferta:
                    continue
                item = dict(base)
                item["fonte"] = self.id
                item["mercado"] = mercado
                item["preco"] = oferta["preco"]
                item["lista"] = oferta["lista"]
                item["disponivel"] = True
                itens.append(item)
        avisos = [varredura.aviso] if varredura.aviso else []
        if perdidos:
            avisos.append(f"{perdidos} de {len(meta)} produtos sem resposta de preço por loja.")
        aviso = " ".join(avisos) or None
        if lotes and falhas / lotes > 0.5:
            return Coleta(
                self.id,
                "falhou",
                [],
                erro=f"{falhas} de {lotes} lotes de simulação falharam." if falhas else "A simulação de checkout falhou na maior parte dos lotes.",
            )
        status = "ok" if varredura.completa and not perdidos else "parcial"
        return Coleta(self.id, status, itens, aviso=aviso)

    def _abrir_sessao(self, cliente) -> None:
        url = f"https://{self.host}/api/sessions"
        corpo = {"public": {"country": {"value": "BRA"}, "postalCode": {"value": CEP}}}
        resposta = cliente.post(url, json=corpo, allow_redirects=False)
        if resposta.status_code in {301, 302, 307, 308}:
            destino = resposta.headers.get("Location") or ""
            if destino.startswith("/"):
                destino = f"https://{self.host}{destino}"
            resposta = cliente.post(destino, json=corpo, allow_redirects=True)
        if resposta.status_code not in {200, 201}:
            raise RuntimeError(f"sessão do Atacadão HTTP {resposta.status_code}")
        if "vtex_segment" not in cliente.sessao.cookies.keys():
            raise RuntimeError("a sessão do Atacadão não gravou o cookie vtex_segment")
        print("  sessão de Manaus aberta", flush=True)

    def _conferir_regioes(self, cliente) -> None:
        url = (
            f"https://{self.host}/api/checkout/pub/regions"
            f"?country=BRA&postalCode={CEP}"
        )
        resposta = cliente.get(url)
        if resposta.status_code not in {200, 206}:
            raise RuntimeError(f"regiões HTTP {resposta.status_code}")
        dados = resposta.json()
        blocos = dados if isinstance(dados, list) else [dados]
        nomes = {}
        for bloco in blocos:
            for seller in bloco.get("sellers") or []:
                nomes[seller.get("id")] = seller.get("name")
        faltam = [seller for seller, _ in LOJAS if seller not in nomes]
        if faltam:
            raise RuntimeError(
                "sellers de Manaus ausentes na região "
                f"{faltam}; a API devolveu {sorted(nomes)}"
            )
        print(
            "  lojas: " + ", ".join(f"{nomes[s]} ({s})" for s, _ in LOJAS),
            flush=True,
        )

    def _simular(self, cliente, skus: list[str]) -> tuple[dict, int, int, int]:
        resultado = {sku: {} for sku in skus}
        falhas = 0
        lotes = 0
        perdidos = 0
        tamanho = 12
        url = f"https://{self.host}/api/checkout/pub/orderForms/simulation?sc=1"
        for inicio in range(0, len(skus), tamanho):
            lote = skus[inicio : inicio + tamanho]
            lotes += 1
            perdidos_lote = self._simular_lote(cliente, url, lote, resultado)
            perdidos += perdidos_lote
            if perdidos_lote == len(lote):
                falhas += 1
            if lotes % 25 == 0:
                print(f"  simulação {lotes} lotes, falhas {falhas}", flush=True)
        return resultado, falhas, lotes, perdidos

    def _simular_lote(self, cliente, url: str, lote: list[str], resultado: dict) -> int:
        """Devolve quantos SKUs ficaram sem resposta do site."""
        itens = []
        for sku in lote:
            for seller, _mercado in LOJAS:
                itens.append({"id": sku, "quantity": 1, "seller": seller})
        try:
            resposta = cliente.post(url, json={"items": itens, "country": "BRA"})
        except Exception as erro:
            print(f"  lote de simulação falhou ({erro}); tentando de um em um", flush=True)
            return self._simular_um_a_um(cliente, url, lote, resultado)
        if resposta.status_code not in {200, 206}:
            print(f"  lote HTTP {resposta.status_code}; tentando de um em um", flush=True)
            return self._simular_um_a_um(cliente, url, lote, resultado)
        try:
            dados = resposta.json()
        except ValueError:
            return self._simular_um_a_um(cliente, url, lote, resultado)
        self._ler_itens(dados, resultado)
        return 0

    def _simular_um_a_um(self, cliente, url: str, lote: list[str], resultado: dict) -> int:
        perdidos = 0
        for sku in lote:
            itens = [{"id": sku, "quantity": 1, "seller": seller} for seller, _ in LOJAS]
            try:
                resposta = cliente.post(url, json={"items": itens, "country": "BRA"})
            except Exception:
                perdidos += 1
                continue
            if resposta.status_code not in {200, 206}:
                perdidos += 1
                continue
            try:
                self._ler_itens(resposta.json(), resultado)
            except ValueError:
                perdidos += 1
        return perdidos

    @staticmethod
    def _ler_itens(dados: dict, resultado: dict) -> None:
        for item in dados.get("items") or []:
            sku = str(item.get("id") or "")
            seller = item.get("seller")
            if sku not in resultado or not seller:
                continue
            preco = item.get("price")
            if item.get("availability") != "available" or preco is None or preco <= 0:
                continue
            lista = item.get("listPrice") or preco
            resultado[sku][seller] = {"preco": preco / 100, "lista": lista / 100}
