# Estudo de caso — PampaTime

**Pedro Guilherme da Silva Araujo · Engenharia de Software · Unipampa**

## O desafio

A organização de horários acadêmicos envolve dependências entre salas, docentes, disciplinas, turmas e períodos letivos. Uma mudança aparentemente simples pode afetar várias aulas, e alterações concorrentes podem introduzir inconsistências. O PampaTime é um projeto acadêmico colaborativo concebido para apoiar essa gestão.

## Minha atuação

Contribuí para a evolução técnica do PampaTime, incluindo a migração de uma aplicação baseada em Firebase para uma arquitetura com API Node.js/Express, modelagem relacional com Prisma e PostgreSQL e front-end React/TypeScript.

Trabalhei com ajustes de rotas e regras de horários, gestão de usuários, autenticação, documentação técnica, testes, turmas e semestres. Em uma etapa posterior, explorei o Model Context Protocol (MCP) para integrar agentes ao sistema, com propostas de mudanças acumuladas em sessões, validação de conflitos, comparação antes/depois e confirmação humana das alterações selecionadas.

O projeto original tem participação de outros integrantes da equipe. As tecnologias e funcionalidades descritas pertencem ao contexto desse trabalho coletivo. O PampaTime Lab foi desenvolvido de forma independente para demonstrar esses conceitos em uma implementação nova, com apoio de ferramentas de IA na engenharia e nos testes.

## Decisões de engenharia

| Problema | Abordagem aplicada |
| --- | --- |
| Choques de horário | Validação de sala, docente e turma para intervalos sobrepostos no mesmo período. |
| Consistência da grade | Separação entre alterações em elaboração e grade oficial; revisão antes da publicação. |
| Alterações concorrentes | Revalidação da versão de base durante a publicação, para evitar aplicar proposta desatualizada. |
| Integração de agentes | MCP para consulta e criação de propostas, com autorização separada para revisão humana. |
| Rastreabilidade | Registro das etapas e decisão de publicação, associado à versão da grade. |

## O laboratório demonstrativo

O PampaTime Lab torna o fluxo compreensível em um cenário pequeno, com quatro salas, quatro docentes, quatro turmas e nove aulas iniciais fictícias. A arquitetura do laboratório usa SQLite local, API Express e um cliente MCP real. O uso de SQLite é uma decisão específica desta demonstração, que facilita a execução por avaliadores sem serviços externos.

1. A grade oficial começa na versão 1.
2. Um agente consulta a grade e cria três propostas: uma aula em horário conflitante, uma alternativa sem conflito e um remanejamento de aula.
3. A sessão fica aguardando revisão. A grade oficial permanece na versão 1.
4. O revisor identifica os conflitos, escolhe as propostas válidas e confirma a seleção com sua credencial própria.
5. O servidor valida a seleção e aplica as operações em uma transação. O histórico registra a aprovação e a grade passa para a versão 2.

## Resultados técnicos

Em uma revisão isolada do checkout mais recente do PampaTime acadêmico em 24/12/2026, passaram 134 testes de back-end, 49 de front-end e os cinco cenários de integração em PostgreSQL 15. Os builds também passaram. A auditoria identificou dívidas de lint, atualização de dependências e sanitização de dados como trabalho prévio a uma eventual publicação do sistema original.

No laboratório independente, foram criados dez testes específicos para o fluxo demonstrativo. Eles incluem o transporte MCP HTTP, conflito de agendamento, idempotência de proposta, seleção parcial, sessão desatualizada, revalidação transacional, persistência local e a separação das credenciais de agente e revisor. O build e a suíte local passaram, e a execução em navegador confirmou a publicação seletiva das propostas.

## Tecnologias e competências demonstradas

- APIs REST, Node.js, Express e TypeScript.
- React, Vite e interfaces de gestão.
- Modelagem de dados e transações relacionais.
- Model Context Protocol, contratos de ferramentas e validação de entrada.
- Aprovação humana, controle de versão, auditoria e testes automatizados.

## Relevância profissional

O caso demonstra integração entre uma aplicação tradicional e agentes de IA, com uma regra explícita de governança: a sugestão feita pelo agente é separada da autorização para alterar dados oficiais. Essa abordagem pode ser aplicada a outros fluxos corporativos envolvendo reservas, operações administrativas e automação assistida por IA.
