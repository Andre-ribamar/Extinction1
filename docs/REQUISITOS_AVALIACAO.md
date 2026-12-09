# Aditivo de requisitos da avaliação individual
Extinction1 | 3.0.1-aval.1 | André Ribamar Martins da Silva

## 1. RF023 — Sugestão automática de espécie por imagem

Ao publicar um avistamento com arquivo de imagem e sem espécie indicada, o servidor
executa o MobileNet V2 e registra o modelo, a classe mais provável, o escore e a decisão.
Se a classe for a de onça-pintada e o escore for de pelo menos 70%, o servidor vincula
`onca`. Se o escore for inferior, se a classe estiver fora do catálogo avaliado ou se
a inferência ficar indisponível, a publicação é salva com identificação pendente.
Qualquer vínculo automático fica disponível para revisão por um especialista.

O aditivo retoma os RF001 e RF018 da Visão original (`Visao(2).pdf`, p. 5 e 6) e
o limiar da RN-004 do DRS original (`DRS_Grupo_2 (1).pdf`, p. 22). Na Visão
revisada, RF001 é a entrada com foto e RF018 trata dos desafios. A associação fica
registrada aqui como RF023. A HU04 da edição revisada, p. 10, permite seguir mesmo
sem informar espécie. A escolha manual, quando feita, segue a RN-004 revisada.
Os testes T05 e T06 executam o modelo com fotos reais, e a verificação unitária
exercita os valores 0,70 e 0,69 na regra de decisão.

Implementação: `POST /api/posts` em `lib/api.ts`, `inferSpecies` e `decideSpecies`
em `lib/image-inference.ts`, migração `server/migrations/0002_image_inference.sql`,
detalhes da publicação em `components/bio-app.tsx`.

## 2. Escopo dos cinco requisitos demonstrados

| ID | Origem | Componentes | Evidências |
| -- | -- | -- | -- |
| RF011 | Visão revisada p. 6, DRS pp. 10 e 22–23, HU04, RN-003 e RN-010 | Formulário, POST /api/posts, tabela posts, arquivo da foto | T01/E01, T02/E02 |
| RF016 | Visão revisada p. 6, DRS pp. 10 e 23, HU04, RN-006, RN-007 e RN-010 | Formulário, regras de publicação e edição, posts.meeting_location | T03/E03, T04/E04 |
| RF023 | Seção 1 deste aditivo, Visão original pp. 5–6, DRS original p. 22 | MobileNet V2, API, posts.image_inference, post_species | T05/E05, T06/E06 |
| RNF005 | Visão revisada p. 7, DRS pp. 10, 23 e 25, HU04, RN-009 e RNF-005 | IndexedDB, sincronização e chave autor/client_id | T07/E07, T08/E08 |
| RNF001 | Visão revisada p. 7, DRS pp. 23–25, RN-007, RN-012 e RNF-001 | Controle de sessão e autorização de publicação, BCrypt | T09/E09, T10/E10 |

RNF001 foi verificado no recorte de proteção de senha, sessão e autorização
da publicação em ambiente local. HTTPS e conexões gerenciadas têm configuração
de implantação. O ensaio documentado usa PostgreSQL local e não é uma auditoria
de segurança da infraestrutura. As duas imagens usadas para a IA demonstram a
integração e a tomada de decisão do software.
