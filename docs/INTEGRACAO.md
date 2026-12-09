# Recursos integrados

Feed, mapa, registro, catálogo, biblioteca e perfil usam a mesma conta e API. A expedição acrescenta cartas de espécies, missões, XP, níveis, sequência e conquistas à mesma identidade.

A API `/api/game` retorna o estado atual da conta. `/api/game/discover` confere a resposta de um desafio no servidor e usa uma chave única por conta/espécie. `/api/game/claim` verifica a elegibilidade e registra a recompensa com chave única por conta/missão. A pontuação é calculada a partir dos registros persistidos, sem confiar em XP enviado pelo navegador.

As cartas educativas não geram publicações. As missões de observação real verificam `is_demo=0`; a missão científica também exige validação. Os registros fictícios vêm identificados na interface.

As migrações versionadas em `server/migrations/` usam o esquema privado do PostgreSQL. O endpoint de criação recebe `meeting_location` como texto opcional e `species_ids` como uma lista opcional de sugestões. Os pontos do mapa vêm dos exemplos iniciais e dos registros antigos importados.

Rascunhos e fotos ainda aguardando sincronização ficam no IndexedDB. Ao sincronizar, rascunhos antigos aproveitam cidade e UF como o texto do local. O servidor entrega as imagens publicadas pelo endpoint de mídia. Em produção lê do bucket privado do Supabase Storage. No ambiente local, pode usar a pasta de mídia.

As rotas originais `/v/comunidade`, `/v/atlas`, `/v/expedicao` e `/v/acervo` continuam disponíveis. Navegação, links compartilhados e o histórico do navegador são tratados na mesma aplicação.

Veja o fluxo de avistamentos, as sessões e as integrações na documentação de arquitetura. [Arquitetura e dados](ARQUITETURA.md)
