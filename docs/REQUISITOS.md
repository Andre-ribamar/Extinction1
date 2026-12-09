# Requisitos do Extinction1

O Extinction1 é uma aplicação web para registrar avistamentos, explorar ocorrências com localização aprovada, consultar fichas de biodiversidade e participar de desafios educativos. Esta matriz segue o relatório técnico individual da versão 3.0.1, incluindo as 18 histórias de usuário e os critérios de aceitação revisados. Consulte o relatório de testes da entrega para distinguir resultados executados de cobertura prevista.

## Requisitos funcionais

| Requisito | História | Critério de aceitação | Ponto de verificação |
| --- | --- | --- | --- |
| RF001 · Foto | HU04 | Galeria ou câmera, quando suportada. Prévia de JPG ou PNG de até 10 MB e rejeição de formato inválido. | `components/bio-forms.tsx`, `lib/api.ts`; T01 e T02. |
| RF002 · Mapa | HU05 | Exibir pontos de exemplos e registros legados aprovados. Mediante permissão, centralizar na posição do dispositivo e ordenar por distância. | `components/bio-map.tsx`, `components/explore-view.tsx`; GPS físico requer ensaio. |
| RF003 · Conservação | HU07, HU18 | Mostrar categoria, fonte e data quando disponível. Administração pode atualizar a partir de fonte configurável. Falhas preservam fichas anteriores. | `GET /api/species`, `POST /api/admin/sync`; verificar provedor configurado. |
| RF004 · Rascunhos | HU04, HU09 | Guardar foto e formulário na fila da conta original. Sincronizar quando houver rede e sessão dessa conta, conservando o item até a confirmação. | `lib/client.ts`; T07 e T08. |
| RF005 · Feed social | HU06, HU10 | Leitura pública do feed e dos comentários. Contas ativas podem curtir, descurtir, comentar, salvar e retirar dos salvos. | `GET /api/feed` e interações em `/api/posts/:id`; `scripts/verify.mjs`. |
| RF006 · Coleção | HU10, HU11, HU16 | Mostrar cartas, publicações próprias e favoritas em áreas correspondentes. A consulta retorna até 500 publicações próprias ou salvas. | `GET /api/collection`, `GET /api/game`; suítes de API e expedição. |
| RF007 · Ranking | HU16 | Ordenar até 100 perfis por publicações com validação registrada. Identificar exemplos. Exibir XP na área individual. | `GET /api/ranking`, `components/social-home.tsx`; suíte de API. |
| RF008 · Filtros do mapa | HU05 | Filtrar por categoria, risco, data, UF disponível, local e validação entre até 500 registros recentes com ponto aprovado. | `GET /api/atlas`, `filterPosts`, `isMappedPost`. A suíte cobre a independência em relação ao feed. |
| RF009 · Conta | HU01, HU08 | Cadastrar com nome, e-mail único, nascimento e senha confirmada. Consultar, atualizar e encerrar a conta com confirmação. | `POST /api/auth/register`, `GET /api/me`, `/api/profile`; suíte de API. |
| RF010 · Perfil | HU08, HU16 | Alterar nome, avatar, biografia até 255 caracteres e senha. Exibir totais de registros, espécies distintas e publicações validadas. | `/api/profile`, `components/bio-forms.tsx`; suíte de API. |
| RF011 · Publicação | HU04 | Conta ativa envia foto, título e data e hora válidas. Descrição, localização e espécies são opcionais. O registro aparece no feed com o ID retornado. | `POST /api/posts`; T01, T02 e T10. |
| RF012 · Edição e exclusão | HU04, HU13 | Autor edita título, descrição e local. Edição limpa a validação científica e mudança de local limpa o ponto. Autor ou administração pode excluir. | `PATCH` e `DELETE /api/posts/:id`; T03A, T04 e suíte de API. |
| RF013 · Listagem | HU06 | Feed em ordem decrescente de publicação, com até 40 por chamada. Destaques consideram interações entre os itens carregados. | `GET /api/feed`, `components/social-home.tsx`; suíte de API. |
| RF014 · Fichas | HU07 | Buscar por nome comum, nome científico ou bioma. Exibir habitat, conservação, foto, fontes e créditos disponíveis. | `GET /api/species`, Acervo; suíte de interface. |
| RF015 · Selo | HU12, HU13, HU14 | Receber comprovação em texto. Manter uma solicitação pendente por conta e comunicar decisão administrativa. Aprovação concede papel de especialista. | `POST /api/expert-request`, `POST /api/admin/expert`; suíte de API. |
| RF016 · Local | HU04, HU05 | Local textual opcional de até 200 caracteres, com espaços externos aparados. Campo vazio é nulo e novos registros ficam sem ponto. | `posts.meeting_location`, `lib/sighting-location.ts`; T01, T03 e T03A. |
| RF017 · Localidade | HU05, HU06 | Buscar por texto de local e filtrar pela UF quando ela estiver presente nos registros carregados. | `filterPosts`, `meeting_location` e `state`; T03 cobre persistência. |
| RF018 · Desafios | HU11 | Mostrar desafios das seis espécies. Conferir a resposta no servidor. Primeiro acerto por espécie e conta concede a carta e 40 XP. | `POST /api/game/discover`; suíte de expedição. |
| RF019 · Vínculo manual | HU04, HU14 | Permitir até seis espécies opcionais do catálogo. Persistir um vínculo por espécie e exibir a seleção nos detalhes. | `POST /api/posts`, `post_species`; suíte de API. |
| RF020 · Revisão científica | HU14 | Especialista ou administração pode confirmar, substituir ou remover vínculos. Uma lista vazia limpa a validação. Revisão geográfica aplica-se a registros com ponto. | `POST /api/posts/:id/validate`; suíte de API. |
| RF021 · Espécies publicadas | HU04, HU14, HU15 | Mostrar vínculos atuais, acesso às fichas e resultado automático salvo. Lista vazia exibe “Sem espécie informada”. | Detalhe da publicação, `post_species` e `image_inference`; T05 e T06. |
| RF022 · Busca por espécie | HU05, HU06 | Procurar nome comum ou científico nos vínculos dos registros carregados. Explorar conserva apenas pontos aprovados. | `filterPosts` e `isMappedPost`; confira feed e Atlas no navegador. |
| RF023 · Sugestão automática | HU04, HU15 | Com foto enviada e nenhuma espécie selecionada, rodar MobileNet V2. Vincular onça-pintada se a primeira classe corresponder e o escore for de pelo menos 70%. Os demais resultados mantêm identificação pendente. | `lib/image-inference.ts`, `posts.image_inference`; T05 e T06. |
| RF024 · Sessão e conta de teste | HU02 | Permitir login e logout e oferecer perfil de teste. Sessão normal de 15 minutos e opção de 30 dias. | `/api/auth/login`, `logout` e `demo`; T09 e T11. |
| RF025 · Recuperação | HU03 | Com serviço configurado, enviar link de uso único válido por 30 minutos. Redefinição com confirmação invalida links e sessões anteriores. | `/api/auth/recover` e `reset`; entrega exige provedor e caixa de teste. |
| RF026 · Denúncias | HU06, HU13 | Receber motivo de 5 a 500 caracteres de conta autenticada. Administração consulta denúncias e pode remover a publicação. | `POST /api/posts/:id/report` e `GET /api/admin`. |
| RF027 · Notificações | HU12, HU14, HU16 | Exibir até 40 avisos recentes sobre comentários de terceiros, solicitações de especialista e revisão. Marcar um ou todos como lidos. | `GET /api/me`, `POST /api/notifications`; suíte de API. |
| RF028 · Missões | HU11, HU16 | Mostrar cinco missões, XP, nível, sequência e conquistas. Resgates únicos para contas elegíveis. Missões de campo usam registros reais. | `POST /api/game/claim`, `lib/game-rules.ts`; suíte de expedição. |
| RF029 · Compartilhamento | HU06, HU10 | Usar compartilhamento nativo ou copiar link. Visitante abre publicação que ainda existe. | `sharePost` e `GET /api/posts/:id`; aplicativo e mídia acessíveis publicamente. |
| RF030 · Instalação | HU17 | Disponibilizar manifesto, ícones e orientação de instalação quando o navegador não oferecer a opção automática. | `components/install-app.tsx`, `public/manifest.webmanifest`; suíte de PWA e ensaio físico. |
| RF031 · Administração | HU13, HU18 | Atribuir papel de observador em cadastro público. Provisionar administração pelo comando de servidor. A primeira conta local de desenvolvimento pode receber o papel inicial. | `scripts/admin.mjs`, `scripts/verify-http.mjs`. |
| RF032 · Legado | HU18 | Ler SQLite histórico, importar para esquema vazio e preservar relações. Converter cidade e UF em texto e manter a mídia existente acessível. | `scripts/import-sqlite.mjs`; validar com cópia autorizada da origem. |

## Requisitos não funcionais

| Requisito | Medida ou verificação |
| --- | --- |
| RNF001 · Segurança | BCrypt, sessão assinada com validade e versão, autorização por papel ou autoria, HTTPS e credenciais restritas ao servidor. T09 a T11 cobrem parte do controle. A auditoria da implantação exige o ambiente publicado. |
| RNF002 · Escalabilidade | Ensaio autorizado com até 5.000 usuários simultâneos. No pico, ao menos 99% de requisições bem-sucedidas e aumento de até 20% no tempo médio das consultas em relação à referência. |
| RNF003 · Usabilidade | Convidar 10 novos usuários representativos. Ao menos 80% devem concluir o primeiro avistamento sem ajuda em até três minutos. |
| RNF004 · Latência | Medir do início do envio à confirmação e acompanhar tempos de feed. Registrar volume, rede, cenário e erros para comparação. |
| RNF005 · Offline | Manter até 100 rascunhos por conta. Simular perda da confirmação e reenvio. Conferir foto intacta, fila vazia após confirmação e um registro por rascunho. T07 e T08. |
| RNF006 · Câmera e GPS | Solicitar cada permissão por ação do usuário. Conferir permissões, câmera e GPS em aparelhos. Medir consumo em um ensaio de bateria definido. |
| RNF007 · Integridade geográfica | Comparar registros sem coordenadas, exemplos aprovados e pontos em revisão. Mostrar no mapa os aprovados com ponto e usar o GPS para visualização e ordenação no navegador. |
| RNF008 · Fonte científica | Configurar a fonte, validar categoria, atualizar fonte e data e reter a ficha anterior em falhas. Exercitar resposta válida e inválida. |
| RNF009 · Portabilidade | Conferir consulta, navegação, publicação e instalação em computadores e navegadores compatíveis de Android e iOS. |
| RNF010 · Persistência | Exercitar identificadores e relações, migração, reversão de lote, reinício do servidor e sincronização repetida com PostgreSQL. |
| RNF011 · Cache | Reabrir interface e referências em cache e consultar rascunhos locais. Respostas da API e rotas de autenticação ficam fora do cache do service worker. |

## Regras de negócio

- Cadastro exige idade mínima de 13 anos, nome de 3 a 100 caracteres, e-mail válido e único, senha de pelo menos 8 caracteres com letra e número e confirmação idêntica. O BCrypt limita a senha a 72 bytes. Após cinco falhas de login por e-mail, o bloqueio dura cinco minutos.
- Envio aceita JPG ou PNG, com limite de 10 MB para avistamentos e 5 MB para avatares. A API exige data e hora válidas e título de até 150 caracteres. Limites opcionais incluem descrição de até 2.000 caracteres, local de até 200 e seis espécies.
- Edição de avistamento exige autoria. Exclusão exige autoria ou papel administrativo. Revisão científica exige papel de especialista ou administrador. Exclusão da própria conta requer a confirmação `EXCLUIR` e a senha atual de uma conta regular.
- Um rascunho mantém o proprietário original e a chave de envio. O servidor usa a combinação do autor e do `client_id` para reconhecer repetição após perda de confirmação.
- Demonstrações e pontos de exemplo são identificados como fictícios. Missões de campo e revisão científica exigem observações reais para pontuar.
- A sugestão por imagem é uma hipótese armazenada separadamente de `validated_by`, que registra revisão humana.
