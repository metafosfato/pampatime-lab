# Contratos do laboratório

O servidor roda em `http://127.0.0.1:4176`. O caminho `/mcp` é atendido por Streamable HTTP em modo stateless de transporte. O estado das sessões de trabalho fica no armazenamento local. O token MCP é distinto do código de revisor.

## Exemplo de chamada MCP

Use um cliente compatível com Streamable HTTP para chamar as ferramentas abaixo. O formato apresentado é o objeto de argumentos de cada ferramenta.

### Consultar a grade

```json
{}
```

`consultar_grade` retorna a versão, as aulas e os identificadores do catálogo fictício. O tempo das aulas é expresso em minutos após meia-noite e o dia é um inteiro de 0 (segunda-feira) a 4 (sexta-feira).

### Abrir sessão

```json
{"title": "Planejamento do período"}
```

`abrir_sessao` retorna o `id` da sessão, sua revisão e sua versão de base.

### Propor criação de aula

```json
{
  "sessionId": "ID_RETORNADO_PELA_SESSAO",
  "requestId": "minha-proposta-01",
  "operation": {
    "kind": "create",
    "lesson": {
      "title": "Projeto de Software",
      "day": 3,
      "start": 600,
      "end": 690,
      "roomId": "room-b",
      "teacherId": "teacher-b",
      "groupId": "group-b"
    }
  }
}
```

### Propor remanejamento

```json
{
  "sessionId": "ID_RETORNADO_PELA_SESSAO",
  "requestId": "minha-proposta-02",
  "operation": {
    "kind": "move",
    "lessonId": "lesson-bd",
    "slot": {"day": 2, "start": 780, "end": 870, "roomId": "room-c"}
  }
}
```

O resultado de `propor_alteracao` inclui propostas e uma lista de conflitos contra a grade oficial. A repetição da mesma `requestId` com a mesma operação devolve a sessão sem criar uma segunda proposta. A repetição com operação diferente gera `IDEMPOTENCY_CONFLICT`.

### Consultar e finalizar sessão

Tanto `consultar_sessao` quanto `finalizar_sessao` recebem `{"sessionId": "ID_RETORNADO_PELA_SESSAO"}`. O primeiro apresenta o estado e as propostas; o segundo passa de `OPEN` para `READY`.

## Estado e autorização

| Estado da sessão | Significado |
| --- | --- |
| `OPEN` | Aceita propostas enquanto a versão oficial é a mesma |
| `READY` | Aguardando seleção do revisor |
| `MERGED` | Seleção válida publicada em transação, auditada; demais propostas rejeitadas |
| `DISCARDED` | Encerrada sem publicar |

O revisor usa a interface web para chamar as rotas de aprovação. O token MCP não é reconhecido como sessão de revisor. A aprovação exige a revisão esperada e uma seleção não vazia de IDs de propostas. Versões desatualizadas e conflitos retornam HTTP 409; entrada inválida retorna 400; falta de autenticação retorna 401; e excesso de tentativas inválidas em `POST /api/reviewer/login` (5 falhas em janela deslizante de 60s por endereço de origem) retorna HTTP 429 (`RATE_LIMITED`) com cabeçalho `Retry-After`.
