# PampaTime Lab — grade acadêmica, MCP e revisão humana

[![Verificação do laboratório](https://github.com/metafosfato/pampatime-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/metafosfato/pampatime-lab/actions/workflows/ci.yml)

Uma demonstração independente de gestão de horários acadêmicos. Experimente como um agente pode consultar uma grade, propor mudanças e entregar as decisões para um revisor humano antes da publicação.

O laboratório foi inspirado nos problemas de engenharia de software encontrados no projeto acadêmico colaborativo PampaTime. O código demonstrativo foi construído separadamente, com dados, identidade visual e credenciais fictícios.

## Visão da interface

**1. Simulação MCP e detecção determinística de conflito (`Grade oficial v1`):** o cliente MCP registra três propostas; o back-end bloqueia automaticamente o conflito de sala e exige autenticação do revisor antes de publicar qualquer mudança.

![Grade oficial v1 e painel de revisão MCP destacando proposta bloqueada por conflito de sala](docs/imagens/demo-conflito-mcp.png)

**2. Aprovação seletiva pelo revisor e trilha de auditoria (`Grade oficial v2`):** após a entrada do revisor, somente as propostas válidas escolhidas são aplicadas atomicamente, atualizando a versão da grade e o histórico de atividade.

![Grade oficial v2 atualizada após aprovação seletiva do revisor com histórico de atividade](docs/imagens/demo-aprovacao-revisor.png)

## Experimente a demo

1. Consulte a grade oficial do período fictício 2027/1.
2. Clique em **Simular agente MCP**. Um cliente MCP real consulta a grade, abre uma sessão e envia três propostas.
3. Revise a proposta bloqueada por conflito de sala e as duas mudanças disponíveis.
4. Entre como revisor usando o código apresentado no terminal do servidor.
5. Escolha quais propostas aprovar. A grade oficial e seu número de versão só mudam depois da aprovação.
6. Confira o histórico da sessão. Use **Restaurar demo** para repetir o cenário com os dados iniciais.

## Executar localmente

Pré-requisito: Node.js 22.13 ou superior (testado com Node.js 24).

```bash
npm ci
npm run demo
```

Abra [http://127.0.0.1:4176](http://127.0.0.1:4176). O código de entrada do revisor e o token separado do agente MCP são gerados durante a execução e apresentados no terminal.

O banco SQLite é criado em `data/lab.sqlite`. O laboratório funciona em loopback, com persistência local, sem acesso à internet durante o cenário demonstrativo e sem depender de serviços de IA externos. As variáveis `PORT`, `PAMPA_DATABASE`, `PAMPA_REVIEW_CODE` e `PAMPA_MCP_TOKEN` permitem configurar um ambiente de testes próprio. Os dois códigos precisam ser distintos e ter pelo menos 12 caracteres.

## Arquitetura

```mermaid
flowchart LR
    Agent[Cliente agente MCP] -->|Bearer do agente| MCP[Servidor MCP HTTP]
    Operator[Revisor humano] -->|Sessão autenticada| UI[Interface React]
    UI --> API[API REST]
    MCP --> Workflow[Gerenciador de sessões e propostas]
    API --> Workflow
    Workflow --> Rules[Validação de grade e conflitos]
    Rules --> DB[(SQLite local)]
```

- **Front-end:** React, TypeScript e Vite.
- **Back-end:** Node.js, Express, Zod e SDK oficial do Model Context Protocol.
- **Persistência:** SQLite, com transações, versões da grade, propostas e registro de atividade.
- **Qualidade:** testes de domínio, testes do fluxo MCP HTTP e GitHub Actions.

O armazenamento diferencia a grade oficial das propostas. O servidor MCP oferece cinco ferramentas para consulta e preparação de sessões. Somente o revisor autenticado pode aplicar uma seleção à grade. O back-end verifica novamente a versão oficial, os conflitos entre as aulas e os conflitos entre as propostas escolhidas, e grava a alteração e sua evidência na mesma transação.

## Conectar seu cliente MCP

Endpoint local: `http://127.0.0.1:4176/mcp`

Transporte: Streamable HTTP. Configure o header `Authorization: Bearer <token MCP do terminal>`.

| Ferramenta | Operação |
| --- | --- |
| `consultar_grade` | Ler a versão oficial, as aulas e o catálogo fictício |
| `abrir_sessao` | Criar uma sessão de trabalho com título e versão de base |
| `propor_alteracao` | Registrar criação ou remanejamento de aula com chave de idempotência |
| `consultar_sessao` | Consultar propostas e conflitos |
| `finalizar_sessao` | Enviar a sessão para revisão humana |

O botão da interface usa o mesmo transporte e as mesmas ferramentas de um cliente MCP externo. Ele percorre um cenário determinístico para facilitar a avaliação do comportamento. A revisão humana é feita no painel web, com uma credencial separada.

Veja [contratos MCP e API](docs/contratos.md) para exemplos de chamadas e estados.

## Testes e validação

```bash
npm test
npm run typecheck
npm run build
```

Os treze testes verificam conflitos de sala/docente/turma, horários adjacentes, idempotência, controle de versão, aprovação parcial, consistência transacional, persistência local, o transporte MCP HTTP e o limite de taxa (`429` + `Retry-After`) no login do revisor. A suíte também verifica que a credencial do agente não autoriza a publicação da grade.

## Estudo de caso

Leia o [estudo de caso do PampaTime](docs/estudo-de-caso.md) para entender o contexto do projeto acadêmico que motivou o laboratório, as contribuições de Pedro Araújo e o recorte técnico da demonstração.

## Escopo

Aplicação demonstrativa de execução local, com um único catálogo fictício e período letivo. Não é um ambiente institucional de produção. Uma implantação pública multiusuário exigiria identidade real de revisores, segregação de usuários e bancos, credenciais gerenciadas, monitoramento e revisão de segurança específica.
