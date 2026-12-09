"""Cadastro dos mercados. Preço só entra se uma fonte coletou. O resto fica sem número."""

AVISO = "Os preços vêm do site de cada mercado e podem diferir da loja física."

MERCADOS = [
    {
        "id": "nova_era",
        "fonte": "nova_era",
        "nome": "Super Nova Era",
        "grupo": "Nova Era",
        "site": "https://www.supernovaera.com.br",
        "coberto": True,
        "nota": (
            "O grupo Nova Era comprou o Atack em dezembro de 2024 e incorporou a bandeira. "
            "Os preços do Atack entram por esta loja."
        ),
    },
    {
        "id": "patio_gourmet",
        "fonte": "patio_gourmet",
        "nome": "Pátio Gourmet",
        "grupo": "Nova Era",
        "site": "https://www.patiogourmet.com.br",
        "coberto": True,
        "nota": "Mesmo grupo da Nova Era, em bandeira premium, com catálogo VTEX próprio.",
    },
    {
        "id": "atacadao_japiim",
        "fonte": "atacadao",
        "nome": "Atacadão Japiim",
        "grupo": "Atacadão",
        "loja": "Manaus Japiim",
        "seller": "atacadaobr286",
        "site": "https://www.atacadao.com.br",
        "coberto": True,
        "nota": "Preço da loja de Japiim (seller atacadaobr286), simulado no checkout com o CEP 69090-002.",
    },
    {
        "id": "atacadao_cidade_nova",
        "fonte": "atacadao",
        "nome": "Atacadão Cidade Nova",
        "grupo": "Atacadão",
        "loja": "Manaus Cidade Nova",
        "seller": "atacadaobr149",
        "site": "https://www.atacadao.com.br",
        "coberto": True,
        "nota": "Preço da loja Cidade Nova (seller atacadaobr149), simulado no checkout com o CEP 69090-002.",
    },
    {
        "id": "veneza",
        "fonte": "veneza",
        "nome": "Super Veneza",
        "grupo": "Veneza",
        "site": "https://superveneza.com",
        "coberto": True,
        "nota": (
            "Loja virtual WooCommerce, sem EAN. Itens a R$ 0, sem estoque e promoções sazonais "
            "vencidas (ovo de Páscoa fora da época, por exemplo) não entram. "
            "O casamento com os outros mercados usa o nome e a gramatura."
        ),
    },
]

BUSCA_PRECO = "https://buscapreco.sefaz.am.gov.br/"

# Estrutura pronta e desligada. Não há preço desta fonte no catálogo.
FONTES_DESLIGADAS = [
    {
        "id": "ofertas_manaus",
        "nome": "Ofertas de encarte",
        "ligada": False,
        "motivo": (
            "O módulo existe e está desligado. Os termos do Ofertas Manaus proíbem copiar e "
            "exibir o material sem autorização, então nada dessa fonte é coletado nem publicado. "
            "Quando houver autorização, a oferta entra com validade, separada do preço de catálogo."
        ),
    },
]

# Sem API de preço testada. Não inventar valor para estes mercados.
SEM_COLETA = [
    {
        "id": "carrefour",
        "nome": "Carrefour",
        "motivo": "A API de catálogo respondeu 403 (Cloudflare) e a sessão do Mercado Carrefour respondeu 503. Nenhum preço de Manaus foi confirmado.",
    },
    {
        "id": "assai",
        "nome": "Assaí",
        "motivo": "O site é institucional e não expõe catálogo com preço. Houve sinal de proteção anti-bot. O aplicativo do Assaí não foi testado.",
    },
    {
        "id": "db",
        "nome": "DB Supermercados",
        "motivo": "O site institucional não publica encarte nem preço. O delivery é pelo WhatsApp.",
    },
    {
        "id": "coema",
        "nome": "Coema",
        "motivo": "As ofertas aparecem só como imagem no Instagram e no Facebook. Não há catálogo estruturado.",
    },
    {
        "id": "baratao",
        "nome": "Baratão da Carne",
        "motivo": "O site institucional não tem catálogo com preço.",
    },
    {
        "id": "ifood",
        "nome": "iFood Mercado",
        "motivo": "Não testado. Há proteção anti-bot e os termos restringem coleta automatizada.",
    },
]
