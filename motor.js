// Motor do Maestro: simula uma orquestradora de pagamentos, tick a tick (1 tick = 5 minutos).
// Lógica pura, sem DOM, para rodar no navegador e nos testes (node --test).

export const TICK_MIN = 5;
export const TICKS_DIA = (24 * 60) / TICK_MIN;
export const LIMITE_CHARGEBACK = 0.01; // acima de ~1% as bandeiras multam o lojista
const TARIFA_CHARGEBACK = 25;         // R$ cobrados por chargeback, além do valor devolvido
export const MULTA_BANDEIRA = 50000;  // programa de monitoramento: multa quando o chargeback passa de 1%

export const ADQUIRENTES = [
  { id: "A", nome: "Adq-A", taxa: 0.029 },
  { id: "B", nome: "Adq-B", taxa: 0.024 }, // a mais barata: é para onde a rota fixa manda tudo
  { id: "C", nome: "Adq-C", taxa: 0.034 },
];
export const BANDEIRAS = [
  { id: "visa", nome: "Visa", peso: 50, aprov: 0.9 },
  { id: "mastercard", nome: "Mastercard", peso: 38, aprov: 0.89 },
  { id: "elo", nome: "Elo", peso: 12, aprov: 0.86 },
];
export const CODIGOS = {
  "51": "saldo insuficiente", "05": "não autorizada", "14": "cartão inválido",
  "57": "transação não permitida", "59": "suspeita de fraude",
};
export const ESTRATEGIAS = {
  roteamento: ["barata", "inteligente"],
  retentativa: ["nenhuma", "na-hora", "inteligente"],
  antifraude: ["desligado", "rigido", "velocity"],
};

// Gerador pseudoaleatório com semente (mulberry32): mesma semente, mesma simulação.
export function aleatorio(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sorteiaPeso = (r, itens) => {
  let x = r() * itens.reduce((s, i) => s + i.peso, 0);
  for (const i of itens) if ((x -= i.peso) < 0) return i;
  return itens.at(-1);
};
const normal = r => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
const VOLUME_HORA = [.25, .2, .15, .15, .2, .3, .5, .75, .9, 1, 1, 1, 1.05, 1, .95, .95, .95, 1, 1.1, 1.2, 1.2, 1.1, .8, .5];

// Missões: incidentes com horário marcado, uma meta e as estrelas.
export const MISSOES = [
  {
    id: "estrada", titulo: "A estrada quebrou", duracao: TICKS_DIA,
    resumo: "Às 06h a Adq-B começa a recusar quase todo Mastercard. Ninguém avisou.",
    incidentes: t => ({ queda: t >= 72 }),
    meta: { chave: "aprovacao", rotulo: "Aprovação de clientes reais", formato: "pct", estrelas: [0.82, 0.845, 0.865] },
    licao: "Quando uma adquirente falha, o problema é da estrada e não do cliente. O roteamento inteligente percebe a queda pela taxa de aprovação de cada adquirente + bandeira e desvia o tráfego sozinho.",
    pitch: "“Quando a Adq-B caiu, o roteamento desviou o Mastercard em minutos, e a aprovação não saiu do lugar.”",
  },
  {
    id: "saldo", titulo: "Fim do mês", duracao: 2 * TICKS_DIA,
    resumo: "Dia 29: muita gente sem saldo. A recusa 51 dispara.",
    incidentes: () => ({ fimDeMes: true }),
    meta: { chave: "valorRecuperado", rotulo: "Vendas recuperadas na retentativa", formato: "brl", estrelas: [15000, 30000, 45000] },
    extra: { chave: "retentativasInuteis", rotulo: "Retentativas inúteis", maximo: 50 },
    licao: "Tentar de novo na hora quem está sem saldo quase nunca funciona. Esperar 24h, quando o salário cai, recupera 4 em cada 10. Cartão inválido ou suspeita de fraude não se retenta, porque a bandeira cobra por insistência.",
    pitch: "“Retentar no momento certo, para o motivo certo, recuperou vendas que já estavam perdidas, sem custo nenhum.”",
  },
  {
    id: "ataque", titulo: "Madrugada estranha", duracao: TICKS_DIA,
    resumo: "Entre 01h e 04h, alguém testa cartões roubados com compras de R$ 9,90.",
    incidentes: t => ({ ataque: t >= 12 && t < 48 }),
    meta: { chave: "fraudesBarradas", rotulo: "Fraudes barradas", formato: "pct", estrelas: [0.6, 0.8, 0.95] },
    extra: { chave: "bonsBloqueados", rotulo: "Clientes bons bloqueados", maximo: 0.01, formato: "pct" },
    licao: "Bloquear tudo o que é barato também barra cliente honesto. Velocity olha o comportamento: o mesmo aparelho comprando dezenas de vezes por hora não é uma pessoa.",
    pitch: "“Barramos o ataque olhando a velocidade de cada aparelho, sem bloquear quem compra de verdade.”",
  },
  {
    id: "diad", titulo: "Dia D", duracao: 2 * TICKS_DIA,
    resumo: "Tudo ao mesmo tempo: adquirente caindo, ataque de madrugada e fim do mês.",
    incidentes: t => ({ queda: t >= 72, ataque: t >= 300 && t < 336, fimDeMes: true }),
    meta: { chave: "liquida", rotulo: "Receita líquida", formato: "brl", estrelas: [560000, 600000, 620000] },
    extra: { chave: "bonsBloqueados", rotulo: "Clientes bons bloqueados", maximo: 0.01, formato: "pct" },
    licao: "Cada incidente pede uma alavanca diferente: roteamento para a estrada, retentativa para o saldo e antifraude para o ataque. Separar os problemas é o que vale num hackathon.",
    pitch: "“A média escondia três problemas diferentes, e cada um ganhou a sua alavanca.”",
  },
];

export function criarSimulacao({ semente = 7, missao = null, estrategias = {} } = {}) {
  const r = aleatorio(semente);
  const M = missao ? MISSOES.find(m => m.id === missao) : null;
  const est = { roteamento: "barata", retentativa: "nenhuma", antifraude: "desligado", ...estrategias };
  const manual = { queda: false, ataque: false, fimDeMes: false }; // incidentes do modo livre
  let tick = 0, seq = 0, multado = false;
  const agenda = new Map();        // tick -> [retentativas e chargebacks futuros]
  const devices = new Map();       // device -> ticks das tentativas recentes (velocity)
  const janela = {};               // "A|visa" -> últimas decisões da adquirente
  const melhorAtual = {};          // bandeira -> adquirente escolhida pelo roteamento
  const log = [], serie = [];
  const m = {
    pedidos: 0, pedidosBons: 0, aprovadosBons: 0, aprovados: 0, recusados: 0,
    receita: 0, taxas: 0, cb: 0, cbValor: 0, fraudes: 0, fraudesBarradas: 0, fraudesAprovadas: 0,
    bonsBloqueados: 0, recuperados: 0, valorRecuperado: 0, retentativas: 0, retentativasInuteis: 0,
  };
  let hora = { bons: 0, ok: 0 };

  const incidentes = () => (M ? { queda: false, ataque: false, fimDeMes: false, ...M.incidentes(tick) } : { ...manual });
  const chave = (a, b) => a + "|" + b;
  const taxaJanela = k => { const j = janela[k]; return j.reduce((s, x) => s + x, 0) / j.length; };
  for (const a of ADQUIRENTES) for (const b of BANDEIRAS) janela[chave(a.id, b.id)] = Array(30).fill(1).map((_, i) => (i < 26 ? 1 : 0));

  const relogio = (t = tick) => {
    const min = t * TICK_MIN;
    return { dia: Math.floor(min / 1440) + 1, hora: Math.floor(min / 60) % 24, minuto: min % 60 };
  };
  const registrar = (tipo, texto) => log.push({ tick, ...relogio(), tipo, texto });

  function aprovacaoBase(adq, band, inc) {
    if (inc.queda && adq === "B" && band.id === "mastercard") return 0.28;
    return band.aprov * (adq === "C" ? 0.98 : 1);
  }

  function escolherAdquirente(band, inc) {
    if (est.roteamento === "barata") return "B";
    let melhor = null, valor = -1;
    for (const a of ADQUIRENTES) {
      const v = taxaJanela(chave(a.id, band.id)) * (1 - a.taxa);
      if (v > valor) { valor = v; melhor = a; }
    }
    if (r() < 0.06) { // exploração: um pouco de tráfego nas outras mantém as medições vivas
      const outras = ADQUIRENTES.filter(a => a !== melhor);
      return outras[Math.floor(r() * outras.length)].id;
    }
    const antes = melhorAtual[band.id];
    if (antes && antes !== melhor.id) {
      const pct = Math.round(taxaJanela(chave(antes, band.id)) * 100);
      registrar("rota", `Maestro passou ${band.nome} da Adq-${antes} para a ${melhor.nome} (Adq-${antes} aprovando ${pct}%)`);
    }
    melhorAtual[band.id] = melhor.id;
    return melhor.id;
  }

  // O emissor (banco do cliente) decide. Devolve null se aprovou, ou o código de recusa.
  function emissor(tx, adq, inc, tentativa) {
    const band = BANDEIRAS.find(b => b.id === tx.bandeira);
    if (tx.fraude) return r() < 0.12 ? null : (r() < 0.5 ? "14" : r() < 0.7 ? "59" : "05");
    if (tentativa) {
      const c = tentativa.codigo;
      if (c === "51") return r() < (tentativa.espera ? 0.45 : 0.05) ? null : "51";
      if (c === "05") return r() < aprovacaoBase(adq, band, inc) * (adq === tentativa.adq ? 0.4 : 0.92) ? null : "05";
      return r() < 0.02 ? null : c;
    }
    if (tx.semSaldo) return "51";
    if (r() < aprovacaoBase(adq, band, inc)) return null;
    const x = r();
    return x < 0.55 ? "05" : x < 0.7 ? "14" : x < 0.85 ? "57" : "59";
  }

  function bloqueia(tx) {
    if (est.antifraude === "rigido") return tx.valor < 20;
    if (est.antifraude === "velocity") return (devices.get(tx.device) || []).filter(t => tick - t < 12).length >= 5;
    return false;
  }

  function enviar(tx, inc, tentativa = null, eventos) {
    const band = BANDEIRAS.find(b => b.id === tx.bandeira);
    const adq = tentativa?.adqNova || (tentativa ? tentativa.adq : escolherAdquirente(band, inc));
    const codigo = emissor(tx, adq, inc, tentativa);
    if (!tentativa && codigo !== "51") {
      const j = janela[chave(adq, tx.bandeira)];
      j.push(codigo === null || codigo === "14" || codigo === "59" ? 1 : 0); // mede a estrada, não o cartão
      j.shift();
    }
    if (tentativa) m.retentativas++;
    eventos.push({ id: tx.id, adq, bandeira: tx.bandeira, fraude: tx.fraude, resultado: codigo ? "recusada" : "aprovada", codigo, retentativa: !!tentativa });
    if (codigo === null) return aprovar(tx, adq, !!tentativa);
    if (tentativa && !["51", "05"].includes(tentativa.codigo)) m.retentativasInuteis++;
    if (!tentativa) planejarRetentativa(tx, adq, codigo, inc, eventos);
    else if (!tx.fraude && !tx.aprovado) m.recusados++;
  }

  function planejarRetentativa(tx, adq, codigo, inc, eventos) {
    const modo = est.retentativa;
    if (modo === "na-hora") return enviar(tx, inc, { codigo, adq }, eventos);
    if (modo === "inteligente") {
      if (codigo === "51") return agendar(tick + TICKS_DIA, { tipo: "retentar", tx, tentativa: { codigo, adq, espera: true } });
      if (codigo === "05") {
        const outra = ADQUIRENTES.filter(a => a.id !== adq)
          .sort((x, y) => taxaJanela(chave(y.id, tx.bandeira)) - taxaJanela(chave(x.id, tx.bandeira)))[0].id;
        return enviar(tx, inc, { codigo, adq, adqNova: outra }, eventos);
      }
    }
    if (!tx.fraude) m.recusados++;
  }

  function aprovar(tx, adq, viaRetentativa) {
    const taxa = ADQUIRENTES.find(a => a.id === adq).taxa;
    tx.aprovado = true;
    m.aprovados++; m.receita += tx.valor; m.taxas += tx.valor * taxa;
    if (tx.fraude) {
      m.fraudesAprovadas++;
      if (r() < 0.7) agendar(tick + 96 + Math.floor(r() * 192), { tipo: "chargeback", tx });
    } else {
      m.aprovadosBons++; hora.ok++;
      if (viaRetentativa) { m.recuperados++; m.valorRecuperado += tx.valor; }
      if (r() < 0.002) agendar(tick + 144 + Math.floor(r() * 288), { tipo: "chargeback", tx });
    }
  }

  function agendar(t, item) { (agenda.get(t) || agenda.set(t, []).get(t)).push(item); }

  function novaTransacao(inc, fraude) {
    const curto = !fraude && r() < 0.1; // infoprodutos baratos: cliente honesto que paga pouco
    return {
      id: ++seq, fraude,
      bandeira: sorteiaPeso(r, BANDEIRAS).id,
      valor: fraude ? 9.9 : curto ? Math.round((9 + r() * 38) * 100) / 100 : Math.min(5000, Math.max(15, Math.round(Math.exp(Math.log(150) + 0.8 * normal(r)) * 100) / 100)),
      device: fraude ? "D9000" + (1 + Math.floor(r() * 3)) : "D" + Math.floor(r() * 1e7),
      semSaldo: !fraude && r() < (inc.fimDeMes ? 0.16 : 0.05),
    };
  }

  function passo() {
    if (M && tick >= M.duracao) return [];
    const inc = incidentes(), eventos = [];
    const antes = passo.inc || {};
    for (const [k, nome] of [["queda", "Adq-B parou de aprovar Mastercard"], ["ataque", "Ataque de teste de cartão começou"], ["fimDeMes", "Fim do mês: muita recusa por saldo"]]) {
      if (inc[k] && !antes[k]) registrar("incidente", nome);
      if (!inc[k] && antes[k]) registrar("fim", nome.split(":")[0] + " (encerrado)");
    }
    passo.inc = inc;

    for (const item of agenda.get(tick) || []) {
      if (item.tipo === "chargeback") {
        m.cb++; m.cbValor += item.tx.valor;
        if (m.cb === 1 || m.cb % 25 === 0) registrar("chargeback", `Chargeback nº ${m.cb}: R$ ${item.tx.valor.toFixed(2).replace(".", ",")} devolvidos`);
      } else enviar(item.tx, inc, item.tentativa, eventos);
    }
    agenda.delete(tick);
    if (!multado && m.cb >= 10 && m.cb / m.aprovados > LIMITE_CHARGEBACK) {
      multado = true;
      registrar("multa", "Chargeback passou de 1%: a bandeira aplicou multa de R$ 50.000");
    }

    const h = relogio().hora;
    const n = Math.max(0, Math.round(10 * VOLUME_HORA[h] + normal(r) * 1.5));
    const lote = Array.from({ length: n }, () => novaTransacao(inc, false));
    if (inc.ataque) for (let i = 0; i < 22; i++) lote.push(novaTransacao(inc, true));
    let barradosAgora = 0;
    for (const tx of lote) {
      m.pedidos++;
      if (tx.fraude) m.fraudes++; else { m.pedidosBons++; hora.bons++; }
      const hist = devices.get(tx.device) || [];
      const bloqueado = bloqueia(tx);
      hist.push(tick); devices.set(tx.device, hist.filter(t => tick - t < 12));
      if (bloqueado) {
        if (tx.fraude) { m.fraudesBarradas++; barradosAgora++; } else { m.bonsBloqueados++; m.recusados++; }
        eventos.push({ id: tx.id, adq: null, bandeira: tx.bandeira, fraude: tx.fraude, resultado: "bloqueada", codigo: null, retentativa: false });
        continue;
      }
      enviar(tx, inc, null, eventos);
    }
    if (barradosAgora && !passo.avisouBloqueio) { registrar("antifraude", "Antifraude começou a barrar o ataque"); passo.avisouBloqueio = true; }
    if (!inc.ataque) passo.avisouBloqueio = false;

    tick++;
    if (tick % 12 === 0) {
      serie.push({ tick, aprovacao: hora.bons ? hora.ok / hora.bons : null, inc });
      hora = { bons: 0, ok: 0 };
    }
    return eventos;
  }

  function metricas() {
    const cbTarifas = m.cb * TARIFA_CHARGEBACK, multa = multado ? MULTA_BANDEIRA : 0;
    return {
      ...m, cbTarifas, multa,
      aprovacao: m.pedidosBons ? m.aprovadosBons / m.pedidosBons : 0,
      taxaCb: m.aprovados ? m.cb / m.aprovados : 0,
      liquida: m.receita - m.taxas - m.cbValor - cbTarifas - multa,
      fraudesBarradas: m.fraudes ? m.fraudesBarradas / m.fraudes : 0,
      bonsBloqueados: m.pedidosBons ? m.bonsBloqueados / m.pedidosBons : 0,
      pendentes: [...agenda.values()].flat().filter(i => i.tipo === "retentar").length,
    };
  }

  function resultado() {
    if (!M) return null;
    const x = metricas(), meta = M.meta, valor = x[meta.chave];
    let estrelas = meta.estrelas.filter(l => valor >= l).length;
    let extraOk = true;
    if (M.extra) {
      extraOk = x[M.extra.chave] <= M.extra.maximo;
      if (!extraOk) estrelas = Math.min(estrelas, 1);
    }
    return { estrelas, valor, extraValor: M.extra ? x[M.extra.chave] : null, extraOk };
  }

  return {
    passo, metricas, resultado, relogio, log, serie, missao: M,
    estrategias: est, manual, incidentes,
    get tick() { return tick; },
    get terminou() { return !!M && tick >= M.duracao; },
    aprovacaoPar: (a, b) => taxaJanela(chave(a, b)),
    rotaAtual: b => (est.roteamento === "barata" ? "B" : melhorAtual[b] || "B"),
  };
}

// Roda uma missão inteira de uma vez (testes e calibragem das estrelas).
export function rodarMissao(missao, estrategias, semente = 7) {
  const sim = criarSimulacao({ semente, missao, estrategias });
  while (!sim.terminou) sim.passo();
  return { metricas: sim.metricas(), resultado: sim.resultado(), log: sim.log };
}
