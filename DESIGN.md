# DESIGN.md: Maestro

## Direction

**Direção** · deal 60e17d97, material 3/3 concrete → "a cabine de sinalização de um pátio ferroviário"
- Cena · alguém à noite, de notebook ou celular, comandando o tráfego de pagamentos como um sinaleiro desvia trens
- Escolhida · rank #3 de 7 (#1, a estrada não tomada: dashboard preto com acento verde neon)
- Tipo · Big Shoulders Display 800 (letreiro industrial) para títulos e números; Archivo 400/500/600 para texto
- Paleta · comprometida: chão cinza-concreto, tinta preta, laranja de segurança como sinal; verde/vermelho só para resultado, sempre com forma
- Estrutura · barra no topo + pátio em tela cheia; abre com a exceção que pede decisão agora
- Assinatura · transações como pontos correndo em trilhos com dormentes; faixas zebradas marcam incidentes
- Movimento · trens em velocidade constante (linear, sem mola); alavancas com o snap do kit; números rolam até o valor novo

## Cores (papéis)

| token | valor | uso |
|---|---|---|
| `--concreto` | #c8c5be | chão da página |
| `--placa` | #e8e5df | painéis, placas do pátio |
| `--placa-2` | #dbd8d1 | fundo secundário, trilho das barras |
| `--tinta` | #151515 | texto, trilhos, botão forte |
| `--tinta-2` | #3b3a37 | texto secundário |
| `--borda` | #6f6c66 | borda de controle (≥ 3:1 sobre placa) |
| `--divisa` | #a9a59d | divisória decorativa |
| `--sinal` | #ff5b1a | laranja de segurança: incidente, fraude, chaves ligadas (sempre com tinta por cima) |
| `--ok` | #1b6a37 | aprovado (bola cheia) |
| `--ruim` | #a3241b | recusado/alerta (anel, X, borda) |
| `--zebra` | sinal × tinta, 45° | incidente em andamento |

## Tipografia

| papel | valor |
|---|---|
| marca | Big Shoulders Display 800 · 34px |
| título de janela | Big Shoulders 800 · 32px |
| número de métrica | Big Shoulders 800 · 34px (28px no celular) |
| título de exceção | Big Shoulders 800 · 24px (21px no celular) |
| título de seção | Big Shoulders 800 · 20px |
| corpo | Archivo 400 · 15px/1.45 |
| rótulo/apoio | Archivo 400–500 · 12–14px |

## Espaço, forma, tamanho

- Espaçamento: 4 · 8 · 12 · 16 · 24 · 32 (`--e1`…`--e6`)
- Raio: 2px (`--raio`): é placa de metal, não pílula
- Altura de controle: 40px (`--controle`); botão de ajuda 32px

## Movimento

- Kit de interação em `kit/` (press, bloom, segmentado, switch, popover), com tokens `--ui-*` mapeados acima.
- Partículas: duração ~1,5 s + 0,6 ms por unidade de trilho, linear.
- Números: aproximação exponencial (~140 ms).
- Movimento reduzido: pontos parados no trilho com fade de 1,2 s; indicadores sem deslocamento.
