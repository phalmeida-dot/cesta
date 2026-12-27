# Cupom NFC-e (guardado, sem uso)

Nada desta pasta é publicado nem carregado pelo app. A leitura do cupom depende de um intermediário
(`nfce-proxy.js`) que nunca foi implantado e o leitor ainda não foi conferido com um cupom real.

- `url_nota.js`: regra única do endereço aceito, usada pela tela e pelo proxy.
- `nfce.js`: leitura da página. Recusa nota sem data de emissão ou com soma diferente do total.
- `cupons.js`: guarda e associação aos produtos.
- `nfce-proxy.js`: proxy restrito, devolve só a nota lida em JSON.
- `tela_cupom.js`: trechos da antiga tela, como ponto de partida. Não roda sozinho.

Os testes ficam em `tests/nfce.test.mjs` e usam páginas de exemplo, com preços inventados só para o teste.
