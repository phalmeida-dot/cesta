import test from "node:test";
import assert from "node:assert/strict";
import { linkMapsEndereco } from "../js/comum/sefaz.js";
import { temCoordenada, haversineKm, formatarDistancia } from "../js/comum/lojas.js";

test("resultado SEFAZ sem coordenada usa busca do Maps pelo endereço", () => {
  const r = { estabelecimento: "MERCADO EXEMPLO B", endereco: "RUA EXEMPLO, 20, BAIRRO", cep: "69000-000" };
  assert.equal(temCoordenada(r), false);
  assert.match(linkMapsEndereco(r), /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
  assert.match(decodeURIComponent(linkMapsEndereco(r)), /RUA EXEMPLO, 20/);
});

test("resultado SEFAZ com coordenada opcional permite distância", () => {
  const r = { lat: -3.1, lng: -60.02 };
  assert.equal(temCoordenada(r), true);
  const km = haversineKm({ lat: -3.1316, lng: -60.0233 }, r);
  assert.ok(km > 3 && km < 4, String(km));
  assert.equal(formatarDistancia(km), "3,5 km");
});
