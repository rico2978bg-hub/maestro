import { test } from "node:test";
import assert from "node:assert/strict";
import { criarSimulacao, rodarMissao, aleatorio, MISSOES, TICKS_DIA } from "../motor.js";

const E = (roteamento, retentativa, antifraude) => ({ roteamento, retentativa, antifraude });
const SEMENTES = [1, 2, 3, 4, 5];
const todasSementes = (missao, est, f) => SEMENTES.every(s => f(rodarMissao(missao, est, s)));

test("mesma semente, mesma simulação", () => {
  const a = rodarMissao("estrada", E("inteligente", "nenhuma", "desligado"), 3).metricas;
  const b = rodarMissao("estrada", E("inteligente", "nenhuma", "desligado"), 3).metricas;
  assert.deepEqual(a, b);
  assert.notDeepEqual(aleatorio(1)(), aleatorio(2)());
});

test("um dia normal aprova perto de 84% dos clientes reais e quase não tem chargeback", () => {
  const sim = criarSimulacao({ semente: 4 });
  for (let i = 0; i < TICKS_DIA; i++) sim.passo();
  const m = sim.metricas();
  assert.ok(m.aprovacao > 0.8 && m.aprovacao < 0.88, `aprovação ${m.aprovacao}`);
  assert.ok(m.pedidos > 2000, `volume ${m.pedidos}`);
  assert.equal(m.multa, 0);
});

test("o dinheiro fecha: receita líquida = receita − taxas − chargebacks − tarifas − multa", () => {
  const m = rodarMissao("diad", E("barata", "nenhuma", "desligado"), 2).metricas;
  const esperado = m.receita - m.taxas - m.cbValor - m.cbTarifas - m.multa;
  assert.ok(Math.abs(m.liquida - esperado) < 1e-6);
  assert.ok(m.taxas > 0.02 * m.receita && m.taxas < 0.035 * m.receita);
});

test("roteamento inteligente percebe a queda e tira o Mastercard da Adq-B", () => {
  const sim = criarSimulacao({ semente: 5, missao: "estrada", estrategias: E("inteligente", "nenhuma", "desligado") });
  while (!sim.terminou) sim.passo();
  assert.notEqual(sim.rotaAtual("mastercard"), "B");
  assert.ok(sim.aprovacaoPar("B", "mastercard") < 0.6);
  assert.ok(sim.log.some(l => l.tipo === "rota" && l.texto.includes("Mastercard")));
});

test("rota fixa na adquirente mais barata sofre na queda; roteamento inteligente segura", () => {
  assert.ok(todasSementes("estrada", E("barata", "nenhuma", "desligado"), r => r.metricas.aprovacao < 0.7));
  assert.ok(todasSementes("estrada", E("inteligente", "nenhuma", "desligado"), r => r.metricas.aprovacao > 0.8));
});

test("retentativa de saldo insuficiente funciona esperando 24h e não na hora", () => {
  const naHora = rodarMissao("saldo", E("barata", "na-hora", "desligado"), 1).metricas;
  const inteligente = rodarMissao("saldo", E("barata", "inteligente", "desligado"), 1).metricas;
  assert.ok(inteligente.valorRecuperado > 2 * naHora.valorRecuperado);
  assert.equal(inteligente.retentativasInuteis, 0);
  assert.ok(naHora.retentativasInuteis > 50);
});

test("antifraude rígido barra o ataque mas também cliente bom; velocity não", () => {
  const rigido = rodarMissao("ataque", E("barata", "nenhuma", "rigido"), 1).metricas;
  const velocity = rodarMissao("ataque", E("barata", "nenhuma", "velocity"), 1).metricas;
  const desligado = rodarMissao("ataque", E("barata", "nenhuma", "desligado"), 1).metricas;
  assert.ok(rigido.bonsBloqueados > 0.02);
  assert.ok(velocity.fraudesBarradas > 0.95 && velocity.bonsBloqueados < 0.005);
  assert.ok(desligado.taxaCb > 0.01, "sem antifraude o chargeback passa de 1%");
});

test("cada missão: a estratégia certa ganha 3 estrelas, a ingênua ganha 0", () => {
  const certa = {
    estrada: E("inteligente", "inteligente", "desligado"),
    saldo: E("barata", "inteligente", "desligado"),
    ataque: E("barata", "nenhuma", "velocity"),
    diad: E("inteligente", "inteligente", "velocity"),
  };
  for (const M of MISSOES) {
    assert.ok(todasSementes(M.id, certa[M.id], r => r.resultado.estrelas === 3), `${M.id}: certa`);
    assert.ok(todasSementes(M.id, E("barata", "nenhuma", "desligado"), r => r.resultado.estrelas === 0), `${M.id}: ingênua`);
  }
});

test("atalho não vale: rígido no Dia D fica no máximo com 1 estrela", () => {
  assert.ok(todasSementes("diad", E("inteligente", "inteligente", "rigido"), r => r.resultado.estrelas <= 1));
});

test("missão termina na duração e para de gerar transações", () => {
  const sim = criarSimulacao({ semente: 1, missao: "estrada" });
  while (!sim.terminou) sim.passo();
  assert.equal(sim.tick, TICKS_DIA);
  assert.deepEqual(sim.passo(), []);
});
