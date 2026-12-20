import assert from "node:assert/strict";
import test from "node:test";

import { frescorDaFonte, horasDaNotaAgora, textoIdade } from "../js/frescor.js";

const agora = Date.parse("2026-12-20T12:00:00-04:00");

test("coleta recente fica ok e coleta mantida aponta a última boa", () => {
  assert.equal(frescorDaFonte({ status: "ok", coletado_em: "2026-12-20T07:00:00-04:00", mantido: false }, agora).nivel, "ok");
  assert.equal(frescorDaFonte({ status: "ok", coletado_em: "2026-12-19T06:00:00-04:00", mantido: false }, agora).nivel, "atrasado");
  assert.equal(frescorDaFonte({ status: "ok", coletado_em: "2026-12-17T07:00:00-04:00", mantido: false }, agora).nivel, "velho");
  const mantida = frescorDaFonte({ status: "falhou", coletado_em: "2026-12-18T07:00:00-04:00", mantido: true }, agora);
  assert.equal(mantida.nivel, "mantido");
  assert.equal(mantida.desatualizada, true);
});

test("idade da nota soma o tempo desde a consulta", () => {
  assert.equal(horasDaNotaAgora(10, "2026-12-20T02:00:00-04:00", agora), 20);
  assert.equal(textoIdade(10), "há 10 h");
  assert.equal(textoIdade(30), "há 1 dia");
  assert.equal(textoIdade(80), "há 3 dias");
});
