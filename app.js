// Interface do Maestro: liga o motor (motor.js) ao pátio, às alavancas e às métricas.
import { criarSimulacao, MISSOES, ADQUIRENTES, BANDEIRAS, LIMITE_CHARGEBACK, TICKS_DIA } from "./motor.js";

const $ = s => document.querySelector(s);
const pct = (x, d = 1) => (x * 100).toFixed(d).replace(".", ",") + "%";
const brl = x => x.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const inteiro = x => Math.round(x).toLocaleString("pt-BR");
const reduzido = matchMedia("(prefers-reduced-motion: reduce)");
const COR = { tinta: "#151515", tinta2: "#3b3a37", placa: "#e8e5df", placa2: "#dbd8d1", divisa: "#8f8b83", sinal: "#ff5b1a", ok: "#1b6a37", ruim: "#a3241b" };
const PADRAO = { roteamento: "barata", retentativa: "nenhuma", antifraude: "desligado" };
const NOME_ANTIFRAUDE = { desligado: "desligado", rigido: "rígido", velocity: "velocity" };

let sim, missaoId = null, rodando = true, ticksPorSeg = 8, acumulado = 0, particulas = [], fimMostrado = false;
const contagem = { aprovada: 0, recusada: 0, bloqueada: 0 };

// ---------- Estrelas salvas (só conveniência; a página funciona sem) ----------
const estrelasSalvas = (() => { try { return JSON.parse(localStorage.getItem("maestro-estrelas")) || {}; } catch { return {}; } })();
function salvarEstrelas(id, n) {
  if ((estrelasSalvas[id] || 0) >= n) return;
  estrelasSalvas[id] = n;
  try { localStorage.setItem("maestro-estrelas", JSON.stringify(estrelasSalvas)); } catch { /* sem armazenamento: segue sem salvar */ }
}
const textoEstrelas = n => "★".repeat(n) + "☆".repeat(3 - n);

// ---------- Missões no seletor ----------
function montarSeletor() {
  const sel = $("#missao");
  sel.innerHTML = "";
  sel.append(new Option("Modo livre", ""));
  MISSOES.forEach((m, i) => sel.append(new Option(`${i + 1}. ${m.titulo}${estrelasSalvas[m.id] ? "  " + textoEstrelas(estrelasSalvas[m.id]) : ""}`, m.id)));
  sel.value = missaoId || "";
}

// ---------- Alavancas ----------
const alavancas = {};
document.querySelectorAll(".seg[data-alavanca]").forEach(el => {
  const nome = el.dataset.alavanca, botoes = [...el.querySelectorAll("button")];
  const ctl = BetterUI.segmented(el, { onChange: (i, b) => { if (sim) sim.estrategias[nome] = b.dataset.valor; } });
  alavancas[nome] = valor => ctl.select(botoes.findIndex(b => b.dataset.valor === valor));
});
const velocidade = $("#velocidade");
BetterUI.segmented(velocidade, { onChange: (i, b) => { ticksPorSeg = +b.dataset.v; } });

document.querySelectorAll("[data-inc]").forEach(sw => sw.addEventListener("click", () => {
  if (missaoId) return;
  const k = sw.dataset.inc, novo = sw.getAttribute("aria-checked") !== "true";
  sw.setAttribute("aria-checked", String(novo));
  sim.manual[k] = novo;
}));

// ---------- Simulação ----------
function novaSimulacao(id) {
  missaoId = id || null;
  sim = criarSimulacao({ semente: Math.floor(Math.random() * 1e9), missao: missaoId });
  for (const [k, v] of Object.entries(PADRAO)) alavancas[k](v);
  for (const k of Object.keys(sim.manual)) sim.manual[k] = false;
  particulas = []; acumulado = 0; fimMostrado = false;
  Object.keys(contagem).forEach(k => (contagem[k] = 0));
  logDesenhado = -1; serieDesenhada = -1;
  document.querySelectorAll("[data-inc]").forEach(sw => {
    sw.setAttribute("aria-checked", "false");
    sw.disabled = !!missaoId;
  });
  $("#nota-incidentes").hidden = !missaoId;
  montarSeletor();
  definirRodando(true);
}

function definirRodando(v) {
  rodando = v;
  $("#tocar").setAttribute("aria-label", v ? "Pausar" : "Continuar");
  $("#tocar-icone").setAttribute("d", v ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M7 4.5l12 7.5-12 7.5z");
}
$("#tocar").addEventListener("click", () => {
  if (sim.terminou) return novaSimulacao(missaoId);
  definirRodando(!rodando);
});
$("#reiniciar").addEventListener("click", () => novaSimulacao(missaoId));

// ---------- Pátio (canvas) ----------
const canvas = $("#patio"), ctx = canvas.getContext("2d");
let L, escala = 1;
function layout(largura) {
  if (largura >= 560) {
    const adq = { A: 62, B: 165, C: 268 };
    return {
      W: 800, H: 330, vertical: false,
      checkout: { x: 52, y: 165 }, gate: { x: 160, y: 165 }, maestro: { x: 272, y: 165 },
      bloq: { x: 160, y: 296 }, patio: { x: 272, y: 296 }, banco: { x: 652, y: 165 },
      aprov: { x: 752, y: 92 }, recus: { x: 752, y: 238 },
      caixa: { w: 150, h: 76 },
      adq: Object.fromEntries(Object.entries(adq).map(([k, y]) => [k, { x: 480, y, entrada: { x: 405, y }, saida: { x: 555, y } }])),
    };
  }
  const adq = { A: 68, B: 200, C: 332 };
  return {
    W: 400, H: 600, vertical: true,
    checkout: { x: 200, y: 34 }, gate: { x: 200, y: 108 }, maestro: { x: 200, y: 186 },
    bloq: { x: 335, y: 108 }, patio: { x: 62, y: 186 }, banco: { x: 200, y: 440 },
    aprov: { x: 105, y: 552 }, recus: { x: 295, y: 552 },
    caixa: { w: 122, h: 88 },
    adq: Object.fromEntries(Object.entries(adq).map(([k, x]) => [k, { x, y: 312, entrada: { x, y: 268 }, saida: { x, y: 356 } }])),
  };
}
function redimensionar() {
  const largura = canvas.parentElement.clientWidth - 16;
  L = layout(largura);
  escala = largura / L.W;
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(largura * dpr);
  canvas.height = Math.round(L.H * escala * dpr);
  canvas.style.height = L.H * escala + "px";
  ctx.setTransform(dpr * escala, 0, 0, dpr * escala, 0, 0);
  particulas = [];
}
new ResizeObserver(redimensionar).observe(canvas.parentElement);

function trilho(pts, { forte = false, tracejado = false } = {}) {
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
    ctx.strokeStyle = forte ? COR.tinta2 : COR.divisa; ctx.lineWidth = 1.5;
    if (!tracejado) for (let d = 6; d < len - 3; d += 9) { // dormentes
      const x = a.x + dx * d / len, y = a.y + dy * d / len;
      ctx.beginPath(); ctx.moveTo(x - nx * 5, y - ny * 5); ctx.lineTo(x + nx * 5, y + ny * 5); ctx.stroke();
    }
    ctx.strokeStyle = forte ? COR.tinta : COR.tinta2; ctx.lineWidth = forte ? 2 : 1.2;
    ctx.setLineDash(tracejado ? [5, 5] : []);
    for (const s of [-3, 3]) { ctx.beginPath(); ctx.moveTo(a.x + nx * s, a.y + ny * s); ctx.lineTo(b.x + nx * s, b.y + ny * s); ctx.stroke(); }
  }
  ctx.restore();
}

function zebra(x, y, w, h) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = COR.tinta; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = COR.sinal;
  for (let i = -h; i < w + h; i += 14) { ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + 7, y + h); ctx.lineTo(x + i + 7 + h, y); ctx.lineTo(x + i + h, y); ctx.fill(); }
  ctx.restore();
}

function placa(c, w, h, titulo, sub, { escura = false, alerta = false } = {}) {
  const x = c.x - w / 2, y = c.y - h / 2;
  ctx.fillStyle = escura ? COR.tinta : COR.placa; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = COR.tinta; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, w, h);
  if (alerta) zebra(x + 1, y + 1, w - 2, 6);
  ctx.fillStyle = escura ? COR.placa : COR.tinta; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = `800 ${escura ? 19 : 17}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
  ctx.fillText(titulo, c.x, sub ? c.y - 7 : c.y + 1);
  if (sub) { ctx.font = '500 12px Archivo, system-ui, sans-serif'; ctx.fillStyle = escura ? COR.placa2 : COR.tinta2; ctx.fillText(sub, c.x, c.y + 11); }
}

// Contador nas pontas dos trilhos: uma placa pequena com o nome e o número.
function rotulo(c, titulo, valor) {
  const w = 88, h = 46;
  ctx.fillStyle = COR.placa2; ctx.fillRect(c.x - w / 2, c.y - h / 2, w, h);
  ctx.strokeStyle = COR.tinta; ctx.lineWidth = 1; ctx.strokeRect(c.x - w / 2, c.y - h / 2, w, h);
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = COR.tinta2;
  ctx.font = '500 12px Archivo, system-ui, sans-serif'; ctx.fillText(titulo, c.x, c.y - 10);
  ctx.fillStyle = COR.tinta; ctx.font = '800 20px "Big Shoulders Display", "Arial Narrow", sans-serif'; ctx.fillText(valor, c.x, c.y + 9);
}

function caixaAdquirente(a, inc) {
  const p = L.adq[a.id], { w, h } = L.caixa, x = p.x - w / 2, y = p.y - h / 2;
  const caiu = inc.queda && a.id === "B";
  ctx.fillStyle = COR.placa; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = COR.tinta; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, w, h);
  if (caiu) zebra(x + 1, y + 1, w - 2, 6);
  ctx.textBaseline = "middle"; ctx.fillStyle = COR.tinta;
  ctx.font = '800 19px "Big Shoulders Display", "Arial Narrow", sans-serif'; ctx.textAlign = "left";
  ctx.fillText(a.nome, x + 10, y + 20);
  ctx.font = '500 12px Archivo, system-ui, sans-serif'; ctx.textAlign = "right"; ctx.fillStyle = COR.tinta2;
  ctx.fillText("taxa " + pct(a.taxa), x + w - 8, y + 20);
  const barraW = w - 46, topo = y + 36, passo = L.vertical ? 16 : 13;
  BANDEIRAS.forEach((b, i) => {
    const yy = topo + i * passo, taxa = sim.aprovacaoPar(a.id, b.id), roteada = sim.rotaAtual(b.id) === a.id;
    ctx.textAlign = "left"; ctx.font = `${roteada ? 700 : 500} 11px Archivo, system-ui, sans-serif`;
    ctx.fillStyle = roteada ? COR.tinta : COR.tinta2;
    ctx.fillText(b.nome[0], x + 10, yy);
    if (roteada) { ctx.beginPath(); ctx.arc(x + 24, yy, 3, 0, 7); ctx.fill(); }
    ctx.fillStyle = COR.placa2; ctx.fillRect(x + 32, yy - 4, barraW, 8);
    ctx.fillStyle = taxa < 0.6 ? COR.ruim : COR.ok; ctx.fillRect(x + 32, yy - 4, barraW * taxa, 8);
  });
}

// Partículas: cada transação vira um ponto que percorre o trilho.
function caminho(e) {
  if (e.resultado === "bloqueada") return { pts: [L.checkout, L.gate, L.bloq], banco: 99 };
  const a = L.adq[e.adq];
  const pts = e.retentativa ? [L.patio, L.maestro] : [L.checkout, L.gate, L.maestro];
  pts.push(a.entrada, a.saida, L.banco, e.resultado === "aprovada" ? L.aprov : L.recus);
  return { pts, banco: pts.length - 2 };
}
function lancar(eventos, agora) {
  for (const e of eventos) contagem[e.resultado]++;
  if (!L) return;
  const cota = ticksPorSeg <= 2 ? 99 : ticksPorSeg <= 8 ? 5 : 2;
  const escolhidos = eventos.length <= cota ? eventos : eventos.filter(() => Math.random() < cota / eventos.length);
  for (const e of escolhidos) {
    if (particulas.length > 260) break;
    const { pts, banco } = caminho(e);
    const segs = []; let total = 0;
    for (let i = 0; i < pts.length - 1; i++) { const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y); segs.push(d); total += d; }
    // Movimento reduzido: o ponto não anda; aparece parado num trecho do caminho e esmaece.
    const fixo = reduzido.matches ? 0.15 + Math.random() * 0.8 : null;
    particulas.push({ e, pts, segs, total, banco, fixo, t0: agora + Math.random() * 300, dur: fixo === null ? 1500 + total * 0.6 : 1200 });
  }
}
function desenharParticula(p, agora) {
  const prog = (agora - p.t0) / p.dur;
  let d = (p.fixo ?? Math.min(1, prog)) * p.total, i = 0;
  if (prog < 0) return true;
  ctx.globalAlpha = p.fixo === null ? 1 : Math.max(0, 1 - prog);
  while (i < p.segs.length - 1 && d > p.segs[i]) d -= p.segs[i++];
  const a = p.pts[i], b = p.pts[i + 1], f = Math.min(1, d / p.segs[i]);
  const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f, depois = i >= p.banco;
  if (p.e.resultado === "bloqueada" && i >= 1) {
    ctx.strokeStyle = COR.ruim; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4); ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4); ctx.stroke();
  } else if (depois && p.e.resultado === "aprovada") {
    ctx.fillStyle = COR.ok; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill();
  } else if (depois) {
    ctx.strokeStyle = COR.ruim; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.stroke();
  } else if (p.e.fraude) {
    ctx.fillStyle = COR.sinal; ctx.strokeStyle = COR.tinta; ctx.lineWidth = 1; ctx.fillRect(x - 4, y - 4, 8, 8); ctx.strokeRect(x - 4, y - 4, 8, 8);
  } else {
    ctx.fillStyle = COR.tinta; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill();
  }
  if (p.e.retentativa && !depois) { ctx.strokeStyle = COR.tinta; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.stroke(); }
  ctx.globalAlpha = 1;
  return prog < 1;
}

function desenharPatio(agora) {
  if (!L) return;
  const inc = sim.incidentes(), m = sim.metricas();
  ctx.clearRect(0, 0, L.W, L.H);
  trilho([L.checkout, L.gate, L.maestro], { forte: true });
  trilho([L.gate, L.bloq]);
  trilho([L.patio, L.maestro], { tracejado: true });
  for (const a of ADQUIRENTES) {
    const usada = BANDEIRAS.some(b => sim.rotaAtual(b.id) === a.id);
    trilho([L.maestro, L.adq[a.id].entrada], { forte: usada });
    trilho([L.adq[a.id].saida, L.banco], { forte: usada });
  }
  trilho([L.banco, L.aprov], { forte: true });
  trilho([L.banco, L.recus], { forte: true });

  particulas = particulas.filter(p => desenharParticula(p, agora));

  placa(L.checkout, 84, 46, "Checkout", null, { alerta: inc.ataque });
  placa(L.gate, 96, 46, "Antifraude", NOME_ANTIFRAUDE[sim.estrategias.antifraude]);
  placa(L.maestro, 104, 52, "MAESTRO", sim.estrategias.roteamento === "barata" ? "rota fixa" : "rota inteligente", { escura: true });
  placa(L.banco, 90, 46, "Bancos", "emissores");
  ADQUIRENTES.forEach(a => caixaAdquirente(a, inc));
  rotulo(L.aprov, "Aprovadas", inteiro(contagem.aprovada));
  rotulo(L.recus, "Recusadas", inteiro(contagem.recusada));
  rotulo(L.bloq, "Bloqueadas", inteiro(contagem.bloqueada));
  rotulo(L.patio, "Espera 24h", inteiro(m.pendentes));
}

// ---------- Exceção: a decisão de agora ----------
let excecaoAtual = "";
function avaliarExcecao(m, inc) {
  const B = sim.aprovacaoPar("B", "mastercard");
  const motivos51 = inc.fimDeMes && sim.estrategias.retentativa !== "inteligente";
  if (m.multa) return ["alerta", "Multa da bandeira aplicada", `O chargeback chegou a ${pct(m.taxaCb, 2)}, acima do limite de 1%: R$ 50 mil a menos na receita.`, null];
  if (inc.ataque && sim.estrategias.antifraude === "desligado")
    return ["alerta", "Ataque de teste de cartão em andamento", "Compras de R$ 9,90 em sequência, sempre dos mesmos 3 aparelhos. Cada cartão aprovado vira chargeback amanhã.", ["Ligar velocity", () => alavancas.antifraude("velocity")]];
  if (inc.queda && sim.rotaAtual("mastercard") === "B")
    return ["alerta", "Adq-B recusando Mastercard", `A aprovação medida de Mastercard na Adq-B está em ${pct(B, 0)}. Todo Mastercard continua indo para lá.`, ["Ligar roteamento inteligente", () => alavancas.roteamento("inteligente")]];
  if (motivos51)
    return ["alerta", "Muita recusa por saldo insuficiente", sim.estrategias.retentativa === "na-hora" ? "A retentativa na hora repete o pedido enquanto o cliente ainda está sem saldo, e quase nunca passa." : "São clientes que querem comprar e só estão sem saldo hoje. Ninguém tenta de novo depois.", ["Retentativa inteligente", () => alavancas.retentativa("inteligente")]];
  if (m.taxaCb > LIMITE_CHARGEBACK && m.cb >= 5)
    return ["alerta", "Chargeback acima de 1%", `Está em ${pct(m.taxaCb, 2)}. A partir de 10 casos acima do limite, a bandeira multa.`, null];
  if (inc.queda) return ["ok", "Mastercard desviado da Adq-B", `A Adq-B segue com problema, mas o Maestro manda o Mastercard pela Adq-${sim.rotaAtual("mastercard")}. Aprovação em ${pct(m.aprovacao)}.`, null];
  if (inc.ataque) return ["ok", "Ataque contido pelo antifraude", `${pct(m.fraudesBarradas, 0)} das tentativas do ataque foram barradas antes do banco.`, null];
  return ["ok", "Pista livre", missaoId ? `Aprovação em ${pct(m.aprovacao)}. Fique de olho: a missão tem incidentes com hora marcada.` : `Aprovação em ${pct(m.aprovacao)}. Dispare um incidente nas alavancas ou escolha uma missão.`, null];
}
let acaoExcecao = null;
$("#exc-acao").addEventListener("click", () => acaoExcecao && acaoExcecao());
function atualizarExcecao(m, inc) {
  const [nivel, titulo, detalhe, acao] = avaliarExcecao(m, inc);
  const el = $("#excecao");
  if (el.dataset.nivel !== nivel) el.dataset.nivel = nivel;
  if (titulo + detalhe === excecaoAtual) return;
  excecaoAtual = titulo + detalhe;
  $("#exc-titulo").textContent = titulo;
  $("#exc-detalhe").textContent = detalhe;
  const btn = $("#exc-acao");
  btn.hidden = !acao || !!missaoId; // na missão, quem decide é você
  if (acao) { btn.textContent = acao[0]; acaoExcecao = acao[1]; }
}

// ---------- Métricas com números que rolam ----------
const mostrados = {};
function rolar(id, alvo, formato, dt) {
  const atual = mostrados[id] ?? alvo;
  const v = Math.abs(alvo - atual) < 1e-6 ? alvo : atual + (alvo - atual) * Math.min(1, dt / 140);
  mostrados[id] = v;
  const out = $(`#${id} output`), txt = formato(v);
  if (out.textContent !== txt) out.textContent = txt;
}
function nota(id, texto, ruim) {
  const el = $("#" + id);
  if (el.querySelector("small").textContent !== texto) el.querySelector("small").textContent = texto;
  const estado = ruim ? "ruim" : "ok";
  if (el.dataset.estado !== estado) el.dataset.estado = estado;
}
function atualizarMetricas(m, dt) {
  rolar("m-aprovacao", m.aprovacao, x => pct(x), dt);
  nota("m-aprovacao", `${inteiro(m.aprovadosBons)} de ${inteiro(m.pedidosBons)} clientes`, m.pedidosBons > 50 && m.aprovacao < 0.8);
  rolar("m-liquida", m.liquida, brl, dt);
  nota("m-liquida", m.multa ? "inclui multa de R$ 50 mil" : `receita bruta ${brl(m.receita)}`, !!m.multa);
  rolar("m-taxas", m.taxas, brl, dt);
  nota("m-taxas", m.receita ? `${pct(m.taxas / m.receita, 2)} do que foi aprovado` : "", false);
  rolar("m-cb", m.taxaCb, x => pct(x, 2), dt);
  nota("m-cb", `${inteiro(m.cb)} casos · limite 1%`, m.taxaCb > LIMITE_CHARGEBACK && m.cb >= 5);
  rolar("m-recuperado", m.valorRecuperado, brl, dt);
  nota("m-recuperado", `${inteiro(m.recuperados)} vendas · ${m.retentativasInuteis ? inteiro(m.retentativasInuteis) + " inúteis" : inteiro(m.pendentes) + " aguardando"}`, m.retentativasInuteis > 50);
  rolar("m-bloqueados", m.bonsBloqueados, x => pct(x, 1), dt);
  nota("m-bloqueados", m.fraudes ? `fraudes barradas: ${pct(m.fraudesBarradas, 0)}` : "nenhum ataque até agora", m.bonsBloqueados > 0.01);
}

// ---------- Gráfico ----------
let serieDesenhada = -1;
function desenharGrafico() {
  if (sim.serie.length === serieDesenhada) return;
  serieDesenhada = sim.serie.length;
  const W = 640, H = 220, m = { l: 44, r: 12, t: 12, b: 28 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const horas = missaoId ? sim.missao.duracao / 12 : Math.max(24, Math.ceil(sim.serie.length / 24) * 24);
  const ini = missaoId ? 0 : Math.max(0, sim.serie.length - 48), span = missaoId ? horas : Math.min(48, horas);
  const pts = sim.serie.slice(ini);
  const x = i => m.l + (i / span) * iw, y = v => m.t + (1 - (v - 0.4) / 0.6) * ih;
  let g = `<defs><pattern id="zb" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="10" fill="${COR.sinal}"/></pattern></defs>`;
  for (const v of [0.5, 0.7, 0.9]) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${COR.divisa}" stroke-width="1"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="${COR.tinta2}">${v * 100}%</text>`;
  pts.forEach((p, i) => { if (p.inc.queda || p.inc.ataque || p.inc.fimDeMes) g += `<rect x="${x(i)}" y="${m.t}" width="${iw / span + 0.5}" height="${ih}" fill="url(#zb)" opacity=".35"/>`; });
  for (let h = 0; h <= span; h += 6) g += `<text x="${x(h)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="${COR.tinta2}">${String((ini + h) % 24).padStart(2, "0")}h</text>`;
  if (missaoId && sim.missao.meta.chave === "aprovacao") {
    const meta = sim.missao.meta.estrelas[2];
    g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(meta)}" y2="${y(meta)}" stroke="${COR.tinta}" stroke-dasharray="6 5"/><text x="${W - m.r}" y="${y(meta) - 6}" text-anchor="end" font-size="12" fill="${COR.tinta}">meta ★★★</text>`;
  }
  const linha = pts.map((p, i) => (p.aprovacao == null ? null : `${x(i + 0.5).toFixed(1)},${y(Math.max(0.4, p.aprovacao)).toFixed(1)}`)).filter(Boolean);
  if (linha.length > 1) g += `<polyline points="${linha.join(" ")}" fill="none" stroke="${COR.tinta}" stroke-width="2.5" stroke-linejoin="round"/>`;
  $("#grafico").innerHTML = g;
}

// ---------- Registro ----------
let logDesenhado = -1;
function desenharRegistro() {
  if (sim.log.length === logDesenhado) return;
  logDesenhado = sim.log.length;
  const ol = $("#registro");
  if (!sim.log.length) { ol.innerHTML = '<li class="vazio">Nada fora do normal ainda.</li>'; return; }
  ol.replaceChildren(...sim.log.slice(-40).reverse().map(l => {
    const li = document.createElement("li"), t = document.createElement("time"), s = document.createElement("span");
    li.dataset.tipo = l.tipo;
    t.textContent = `D${l.dia} ${String(l.hora).padStart(2, "0")}:${String(l.minuto).padStart(2, "0")}`;
    s.textContent = l.texto;
    li.append(t, s);
    return li;
  }));
}

// ---------- Janelas de missão ----------
const fmtMeta = (meta, v) => (meta.formato === "brl" ? brl(v) : pct(v, 1));
function abrirBriefing(id) {
  const M = MISSOES.find(m => m.id === id);
  $("#b-titulo").textContent = M.titulo;
  $("#b-resumo").textContent = M.resumo;
  const e = M.meta.estrelas;
  $("#b-meta").innerHTML = `<span><b>Meta:</b> ${M.meta.rotulo}</span><span class="num">★ ${fmtMeta(M.meta, e[0])} · ★★ ${fmtMeta(M.meta, e[1])} · ★★★ ${fmtMeta(M.meta, e[2])}</span>` +
    (M.extra ? `<span><b>Regra:</b> ${M.extra.rotulo} até ${M.extra.formato === "pct" ? pct(M.extra.maximo, 0) : M.extra.maximo}, ou fica com no máximo 1 estrela.</span>` : "") +
    `<span>Duração: ${M.duracao / TICKS_DIA === 1 ? "1 dia" : M.duracao / TICKS_DIA + " dias"} simulados.</span>`;
  $("#briefing").dataset.missao = id;
  definirRodando(false);
  $("#briefing").showModal();
}
$("#briefing").addEventListener("close", () => {
  const d = $("#briefing");
  if (d.returnValue === "comecar") novaSimulacao(d.dataset.missao);
  else { $("#missao").value = missaoId || ""; if (!sim.terminou) definirRodando(true); }
});
$("#missao").addEventListener("change", e => (e.target.value ? abrirBriefing(e.target.value) : novaSimulacao(null)));

const ESTRELA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" fill="FILL" stroke="#151515" stroke-width="1.6" stroke-linejoin="round"/></svg>';
function mostrarResultado() {
  const M = sim.missao, r = sim.resultado();
  salvarEstrelas(M.id, r.estrelas);
  montarSeletor();
  $("#res-titulo").textContent = r.estrelas === 3 ? "Missão cumprida" : r.estrelas ? `${M.titulo}: dá para melhorar` : `${M.titulo}: sem estrelas`;
  const est = $("#res-estrelas");
  est.innerHTML = [0, 1, 2].map(i => ESTRELA.replace("FILL", i < r.estrelas ? COR.sinal : "none")).join("");
  est.setAttribute("aria-label", `${r.estrelas} de 3 estrelas`);
  const e = M.meta.estrelas;
  $("#res-meta").innerHTML = `<span><b>${M.meta.rotulo}:</b> <span class="num">${fmtMeta(M.meta, r.valor)}</span></span><span class="num">★ ${fmtMeta(M.meta, e[0])} · ★★ ${fmtMeta(M.meta, e[1])} · ★★★ ${fmtMeta(M.meta, e[2])}</span>` +
    (M.extra ? `<span><b>${M.extra.rotulo}:</b> <span class="num">${M.extra.formato === "pct" ? pct(r.extraValor, 1) : inteiro(r.extraValor)}</span> ${r.extraOk ? "✓ dentro do limite" : "✗ passou do limite, então no máximo 1 estrela"}</span>` : "");
  $("#res-licao").textContent = M.licao;
  $("#res-pitch").textContent = "Frase para o pitch: " + M.pitch;
  const i = MISSOES.indexOf(M);
  $("#res-proxima").hidden = i === MISSOES.length - 1;
  $("#resultado").dataset.proxima = MISSOES[i + 1]?.id || "";
  $("#resultado").showModal();
}
$("#resultado").addEventListener("close", () => {
  const v = $("#resultado").returnValue, d = $("#resultado");
  if (v === "livre") novaSimulacao(null);
  else if (v === "proxima" && d.dataset.proxima) abrirBriefing(d.dataset.proxima);
  else novaSimulacao(missaoId);
});

// ---------- Laço principal ----------
let ultimo = performance.now(), ultimoPainel = 0, ultimoAria = 0;
function quadro(agora) {
  const dt = Math.min(250, agora - ultimo); // aba lenta ou em segundo plano: no máximo 1/4 s por quadro
  ultimo = agora;
  if (rodando && !sim.terminou) {
    acumulado += (dt / 1000) * ticksPorSeg;
    let n = 0;
    while (acumulado >= 1 && n < 16 && !sim.terminou) { lancar(sim.passo(), agora); acumulado--; n++; }
    if (n === 16) acumulado = 0;
  }
  if (sim.terminou && !fimMostrado) { fimMostrado = true; definirRodando(false); desenharGrafico(); mostrarResultado(); }
  desenharPatio(agora);
  const m = sim.metricas(), inc = sim.incidentes();
  atualizarMetricas(m, dt);
  if (agora - ultimoPainel > 150) {
    ultimoPainel = agora;
    const r = sim.relogio(sim.terminou ? sim.tick - 1 : sim.tick);
    $("#relogio").textContent = `Dia ${r.dia} · ${String(r.hora).padStart(2, "0")}:${String(r.minuto).padStart(2, "0")}`;
    atualizarExcecao(m, inc);
    desenharGrafico();
    desenharRegistro();
    if (missaoId) document.querySelectorAll("[data-inc]").forEach(sw => sw.setAttribute("aria-checked", String(!!inc[sw.dataset.inc])));
  }
  if (agora - ultimoAria > 2000) {
    ultimoAria = agora;
    canvas.setAttribute("aria-label", `Pátio de pagamentos. Aprovação ${pct(m.aprovacao)}. Rotas: ${BANDEIRAS.map(b => `${b.nome} pela Adq-${sim.rotaAtual(b.id)}`).join(", ")}.`);
  }
  requestAnimationFrame(quadro);
}

BetterUI.init(document);
document.querySelectorAll("[popover]").forEach(p => p.addEventListener("beforetoggle", e => {
  const gatilho = document.querySelector(`[popovertarget="${p.id}"]`);
  if (e.newState === "open" && gatilho) requestAnimationFrame(() => BetterUI.originFrom(p, gatilho));
}));
novaSimulacao(null);
redimensionar();
requestAnimationFrame(quadro);
