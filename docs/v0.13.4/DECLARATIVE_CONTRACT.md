# Ramuvi Interactive Declarative Profile v1

JSON UTF-8, tratado como dado. Catálogo fechado; sem fallback executável. Servidor valida antes de persistir; cliente revalida somente JSON validado.

Documento: exatamente version (inteiro 1), title (texto), states e components (arrays). IDs únicos em cada catálogo: [a-z][a-z0-9_]{0,31}; constructor/prototype/__proto__ reservados. Campos listados obrigatórios; nenhum campo extra.

| Estado | Campos além de id e kind | Regras |
|---|---|---|
| integer | min, max, initial | Inteiros entre -1.000.000 e 1.000.000; min <= initial <= max |
| boolean | initial | Booleano estrito |
| choice | initial, options | 2 a 12 opções com id e label; IDs únicos; initial é ID de opção |

| Componente | Campos além de id e kind | Vínculo |
|---|---|---|
| text | text | Texto literal |
| range | label, state | integer com min < max; passo unitário |
| checkbox | label, state | boolean |
| select | label, state | choice |
| value | label, state | qualquer estado; somente leitura |
| button | label, action | ação única validada |

| Ação | Campos | Efeito |
|---|---|---|
| set | kind, state, value | Define valor válido para tipo e limites |
| step | kind, state, delta | Soma inteiro não zero entre -1000 e 1000; só integer |
| toggle | kind, state | Inverte booleano |
| reset | kind, state | Restaura initial de um estado |

Entrada inválida, evento para componente inexistente ou somente leitura, valor externo em botão ou step fora do intervalo: no-op. Uma interação altera no máximo um estado. Sem clamp implícito, encadeamento, condições, loops ou disparo automático.

## Limites

- Bruto e representação compacta: até 64 KiB UTF-8.
- 0–32 estados, 1–64 componentes, 2–12 opções por choice.
- Título/labels: 180 unidades UTF-16; text: 2000. Sem vazio, controles exceto tab/LF ou surrogates isolados.
- Parser servidor: profundidade 12, 8192 tokens, nomes até 40, números até 16 caracteres; rejeita chaves duplicadas, tokens restantes e sintaxe decimal/exponencial de inteiros.
- Cliente recebe apenas JSON validado pelo servidor; JSON.parse não substitui parser de importação bruta.
- Texto semelhante a markup ou URL é literal, jamais interpretado.

## Exemplo

```json
{
  "version": 1,
  "title": "Simulador de capacidade",
  "states": [
    {
      "id": "capacity",
      "kind": "integer",
      "min": 0,
      "max": 100,
      "initial": 50
    },
    {
      "id": "active",
      "kind": "boolean",
      "initial": false
    },
    {
      "id": "mode",
      "kind": "choice",
      "initial": "normal",
      "options": [
        {
          "id": "normal",
          "label": "Normal"
        },
        {
          "id": "eco",
          "label": "Econômico"
        }
      ]
    }
  ],
  "components": [
    {
      "id": "intro",
      "kind": "text",
      "text": "Altere os controles e observe os valores."
    },
    {
      "id": "capacity_range",
      "kind": "range",
      "label": "Capacidade",
      "state": "capacity"
    },
    {
      "id": "active_check",
      "kind": "checkbox",
      "label": "Ativo",
      "state": "active"
    },
    {
      "id": "mode_select",
      "kind": "select",
      "label": "Modo",
      "state": "mode"
    },
    {
      "id": "capacity_value",
      "kind": "value",
      "label": "Capacidade atual",
      "state": "capacity"
    },
    {
      "id": "raise",
      "kind": "button",
      "label": "Aumentar",
      "action": {
        "kind": "step",
        "state": "capacity",
        "delta": 10
      }
    },
    {
      "id": "reset_capacity",
      "kind": "button",
      "label": "Reiniciar",
      "action": {
        "kind": "reset",
        "state": "capacity"
      }
    },
    {
      "id": "toggle_active",
      "kind": "button",
      "label": "Alternar",
      "action": {
        "kind": "toggle",
        "state": "active"
      }
    },
    {
      "id": "eco",
      "kind": "button",
      "label": "Eco",
      "action": {
        "kind": "set",
        "state": "mode",
        "value": "eco"
      }
    }
  ]
}
```

## Invariantes

Renderer futuro usa componentes e tags fixas, texto escapado pelo framework e props explicitamente enumeradas. Sem dangerouslySetInnerHTML, eval, Function, links, mídia, CSS arbitrário ou scripts. Estado independente por instância, reducer não muta estado anterior. Documento sem acesso a rede, API, credenciais, storage, pontuação ou progresso.

A aplicação continua responsável pela autorização e ciclo de vida. Contrato declarativo não é sandbox de sistema operacional. Persistência, hash/revisões, snapshots, quotas, renderer, leitor e release não fazem parte desta fatia. Não há endpoint/rota pública. Evoluções incompatíveis exigem versão nova e corpus compartilhado.
