<div align="center">

# Maestro

**Comande o tráfego de pagamentos de uma loja: roteie entre adquirentes, retente no momento certo e barre fraude, ao vivo.**

[![Abrir o simulador](https://img.shields.io/badge/Abrir_o_simulador-ff5b1a?style=for-the-badge&logoColor=white)](https://rico2978bg-hub.github.io/maestro/)

[![Testes](https://github.com/rico2978bg-hub/maestro/actions/workflows/testes.yml/badge.svg)](https://github.com/rico2978bg-hub/maestro/actions/workflows/testes.yml)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![Sem dependências](https://img.shields.io/badge/depend%C3%AAncias-0-1b6a37)
![Funciona no celular](https://img.shields.io/badge/celular-sim-151515)

<img src="imagens/incidente.jpg" width="860" alt="A Adq-B começa a recusar Mastercard e o painel avisa que todo Mastercard continua indo para lá">

</div>

## O problema

Uma **orquestradora de pagamentos** fica entre a loja e várias **adquirentes** (as empresas por trás da "maquininha"). Ela decide, compra a compra, **por onde** cada pagamento passa. Quando algo dá errado, a média esconde a causa:

- uma adquirente começa a recusar uma bandeira, e a culpa parece ser dos clientes;
- é fim do mês, a recusa por **saldo insuficiente** dispara, e tentar de novo na hora não adianta;
- de madrugada, alguém **testa cartões roubados** com compras de R$ 9,90, e a conta chega dias depois em forma de **chargeback** e multa da bandeira.

Cada problema pede uma alavanca diferente. O Maestro deixa você puxar essas alavancas e ver o efeito em tempo real.

## Como é

Cada ponto no pátio é uma compra. Ela sai do checkout, passa pelo antifraude, chega ao Maestro, que escolhe a adquirente, e segue até o banco do cliente, que aprova (bola verde) ou recusa (anel vermelho). Fraudes aparecem em laranja, e faixas zebradas marcam incidentes.

<div align="center">
<img src="imagens/agindo.jpg" width="860" alt="Com as alavancas certas: Mastercard desviado para a Adq-A, ataque barrado pelo antifraude e retentativas esperando 24h">
</div>

| Alavanca | Opções | O que ensina |
|---|---|---|
| **Roteamento** | Mais barata · Inteligente | Mandar tudo para a adquirente mais barata funciona até ela falhar. O roteamento inteligente mede a aprovação de cada adquirente + bandeira e desvia o tráfego sozinho. |
| **Retentativa** | Nenhuma · Na hora · Inteligente | O código de recusa decide: **51** (sem saldo) espera 24h, **05** (genérica) tenta por outra adquirente, e **14/57/59** não se retentam, porque a bandeira cobra pela insistência. |
| **Antifraude** | Desligado · Rígido · Velocity | Bloquear tudo que é barato barra cliente honesto. *Velocity* olha o comportamento: o mesmo aparelho com dezenas de compras por hora não é uma pessoa. |

## Missões

| # | Missão | Meta |
|---|---|---|
| 1 | **A estrada quebrou**: às 06h a Adq-B para de aprovar Mastercard | aprovação de clientes reais |
| 2 | **Fim do mês**: muita recusa por saldo | vendas recuperadas, sem retentativa inútil |
| 3 | **Madrugada estranha**: ataque de teste de cartão | fraudes barradas, sem bloquear cliente bom |
| 4 | **Dia D**: tudo ao mesmo tempo | receita líquida (com taxas, chargebacks e multa) |

No fim de cada missão aparecem as estrelas, a lição e uma frase pronta para explicar o que você fez.

<div align="center">
<img src="imagens/resultado.jpg" width="49%" alt="Tela de missão cumprida com três estrelas, a lição e a frase para o pitch">
<img src="imagens/celular.jpg" width="24%" alt="O pátio na vertical, no celular, durante um ataque">
</div>

## Como a simulação funciona

- **1 tick = 5 minutos.** O volume segue o dia: pouco de madrugada, pico à noite. Cerca de 2.800 compras por dia.
- **O banco decide.** Cada bandeira tem sua taxa de aprovação. Clientes sem saldo recebem recusa **51**, e as outras recusas saem como 05, 14, 57 ou 59.
- **Retentativa realista.** O 51 quase nunca passa na hora (5%), mas passa em 45% dos casos depois de 24h. O 05 passa mais por outra adquirente do que pela mesma.
- **Roteamento por medição.** O Maestro guarda as últimas decisões de cada adquirente + bandeira, escolhe o melhor valor esperado (aprovação × (1 − taxa)) e manda uma pequena fração para as outras, para continuar medindo.
- **Fraude custa caro.** Cartão de teste aprovado vira chargeback (acelerado para caber na missão): o dinheiro volta, a loja paga R$ 25 de tarifa e, acima de 1% de chargeback, a bandeira multa em R$ 50 mil.
- **Mesma semente, mesmo resultado.** O gerador aleatório tem semente, então os testes são reprodutíveis. No navegador, cada partida usa uma semente nova.

### As estrelas foram calibradas, não chutadas

Cada combinação de alavancas foi rodada em todas as missões, com várias sementes. Os limites das estrelas foram escolhidos para que **a estratégia certa ganhe 3 estrelas e a ingênua ganhe 0 em todas as sementes testadas**, e para que atalhos como o antifraude rígido no Dia D não passem de 1 estrela. Os testes automáticos conferem isso a cada envio.

## Rodar no seu computador

```bash
git clone https://github.com/rico2978bg-hub/maestro.git
cd maestro
python -m http.server 8000     # ou: npx serve
# abra http://localhost:8000
```

O projeto usa módulos de JavaScript, então precisa de um servidor local.

### Testes

```bash
npm test    # executor de testes do próprio Node (node --test), sem instalar nada
```

São 10 testes. Eles conferem, entre outras coisas, que:
- a receita líquida fecha centavo por centavo;
- o roteamento inteligente percebe a queda e tira o Mastercard da Adq-B;
- esperar 24h recupera mais do que retentar na hora;
- o velocity barra o ataque sem bloquear cliente bom;
- as estrelas de cada missão separam a estratégia certa da ingênua.

## Estrutura

```
index.html             interface: pátio, alavancas, métricas, missões e ajudas
app.js                 desenho do pátio (canvas), animações e janelas
motor.js               a simulação: transações, bancos, roteamento, retentativa, antifraude e missões (sem DOM)
testes/motor.test.js   testes automáticos do motor
kit/                   kit de interação (resposta ao toque, controles segmentados)
DESIGN.md              tokens de cor, tipografia, espaçamento e movimento
```

## Acessibilidade

- Tudo funciona pelo teclado, com foco visível.
- Estados não dependem só de cor: aprovada é bola cheia, recusada é anel e bloqueada é X.
- Com "reduzir movimento" ligado no sistema, os pontos não andam: aparecem parados no trilho e esmaecem.

---

<sub>Projeto de estudo com dados 100% simulados no navegador. Nenhum dado real é usado ou enviado. As adquirentes Adq-A, B e C são fictícias. Fontes: Big Shoulders Display e Archivo (SIL Open Font License). Kit de interação: better-design (MIT).</sub>
