# Modelo relacional

O PostgreSQL mantém o esquema privado `extinction1`. Cada ambiente pode usar um esquema com sufixo próprio. O servidor valida as sessões e aplica as permissões da aplicação antes de consultar o banco. O RLS complementa os privilégios do esquema, que isola as tabelas dos papéis `anon`, `authenticated` e `service_role` da API do Supabase.

```mermaid
erDiagram
    USERS ||--o{ POSTS : escreve
    USERS |o--o{ POSTS : valida
    USERS ||--o{ COMMENTS : escreve
    POSTS ||--o{ COMMENTS : recebe
    USERS ||--o{ LIKES : registra
    POSTS ||--o{ LIKES : recebe
    USERS ||--o{ SAVES : registra
    POSTS ||--o{ SAVES : recebe
    USERS ||--o{ NOTIFICATIONS : recebe
    POSTS |o--o{ NOTIFICATIONS : origina
    POSTS ||--o{ POST_SPECIES : identifica
    SPECIES ||--o{ POST_SPECIES : vincula
    USERS ||--o{ RECOVERY : solicita
    USERS ||--o{ REPORTS : envia
    POSTS ||--o{ REPORTS : recebe
    USERS ||--o{ EXPERT_REQUESTS : solicita
    USERS ||--o{ EXPEDITION_CARDS : coleciona
    SPECIES ||--o{ EXPEDITION_CARDS : representa
    USERS ||--o{ EXPEDITION_CLAIMS : recebe
    USERS |o--o{ UPLOAD_TICKETS : solicita

    USERS {
        text id PK
        text email UK
        text password "BCrypt"
        text role
        text avatar
        integer session_version
    }
    POSTS {
        text id PK
        text author_id FK
        text validated_by FK
        text client_id
        text image
        text meeting_location
        point map_point
        jsonb image_inference
    }
    SPECIES {
        text id PK
        text data "dados do catálogo em JSON"
    }
    POST_SPECIES {
        text post_id PK, FK
        text species_id PK, FK
    }
    COMMENTS {
        text id PK
        text post_id FK
        text author_id FK
        text body
    }
    LIKES {
        text post_id PK, FK
        text user_id PK, FK
    }
    SAVES {
        text post_id PK, FK
        text user_id PK, FK
    }
    NOTIFICATIONS {
        text id PK
        text user_id FK
        text post_id FK
        integer is_read
    }
    RECOVERY {
        text token_hash PK
        text user_id FK
        bigint expires
    }
    REPORTS {
        text id PK
        text post_id FK
        text user_id FK
        text reason
    }
    EXPERT_REQUESTS {
        text id PK
        text user_id FK
        text proof
        text status
    }
    EXPEDITION_CARDS {
        text user_id PK, FK
        text species_id PK, FK
        timestamptz discovered_at
    }
    EXPEDITION_CLAIMS {
        text user_id PK, FK
        text mission_id PK
        timestamptz claimed_at
    }
    UPLOAD_TICKETS {
        text object_key PK
        text owner_id FK
        text purpose
        timestamptz expires_at
    }
    MEDIA_DELETION_QUEUE {
        text object_key PK
        timestamptz queued_at
        timestamptz retry_at
        integer attempts
    }
    AUTH_ATTEMPTS {
        text email PK
        integer count
        bigint blocked_until
    }
    ACCOUNT_EVENTS {
        date event_date PK
        text event_kind PK
        bigint event_count
    }
    OPERATION_EVENTS {
        date event_date PK
        text event_kind PK
        bigint event_count
    }
    SETTINGS {
        text key PK
        text value
    }
    SCHEMA_MIGRATIONS {
        text name PK
        timestamptz applied_at
    }
```

| Entidade | Responsabilidade |
| --- | --- |
| `users`, `auth_attempts`, `recovery` | Identidade, sessão revogável, controle de tentativas e hashes de tokens de recuperação. |
| `posts`, `species`, `post_species` | Avistamentos, catálogo persistido e vínculo de espécies. A restrição única em `(author_id, client_id)` torna a sincronização repetível. |
| `comments`, `likes`, `saves`, `notifications`, `reports` | Comentários, curtidas, itens salvos, notificações e denúncias. |
| `expert_requests` | Solicitações de perfil científico e situação da avaliação. |
| `expedition_cards`, `expedition_claims` | Cartas descobertas e um resgate por missão e pessoa. As definições das missões ficam no código. |
| `upload_tickets`, `media_deletion_queue` | Envios temporários vinculados à conta e à finalidade. Gatilhos registram mídias desvinculadas para tentativa de remoção após a confirmação da transação. |
| `account_events`, `operation_events` | Contagens diárias por tipo. A primeira registra criação e exclusão de contas reais. A segunda registra alterações persistidas em publicações, comentários, denúncias e pedidos de especialista. |
| `settings`, `schema_migrations` | Configurações internas da API e controle da versão do esquema. |

As chaves estrangeiras removem, em cascata, os dados de interação vinculados a publicações ou contas excluídas. A exclusão de um validador torna `posts.validated_by` nulo. A exclusão da conta torna `upload_tickets.owner_id` nulo e conserva a chave temporária até o prazo de limpeza. Os agregados de auditoria guardam data UTC, tipo e contagem. A migração de contas inclui datas de criação das contas reais que ainda existem e os gatilhos registram as exclusões a partir da sua instalação.

As imagens de avistamentos e avatares ficam no bucket privado do Supabase Storage. O PostgreSQL guarda as URLs da aplicação, como `/api/media/photos/...`. A API confirma a referência atual antes de servir o arquivo. A fila de exclusão remove as cópias físicas com novas tentativas quando o serviço estiver indisponível.

## Migrations e manutenção

- `0001_initial.sql` cria entidades, chaves, restrições e índices iniciais.
- `0002_image_inference.sql` acrescenta os metadados da inferência por foto.
- `0003_security_and_media.sql` instala a auditoria de contas, a fila de mídia, gatilhos, índices e o isolamento por RLS.
- `0004_upload_tickets.sql` registra uploads assinados e seus prazos de limpeza.
- `0005_operation_events.sql` instala a auditoria agregada das operações de conteúdo e moderação.

`node scripts/maintain.mjs migrate` aplica as versões pendentes com bloqueio transacional. `node scripts/maintain.mjs verify` consulta as versões, as chaves estrangeiras, o RLS e as permissões do esquema. `node scripts/cleanup-media.mjs` processa os envios expirados e a fila de exclusão, com contagem do que resta.

Para transferir mídia de uma instalação anterior, aponte `DATA_DIR` para a pasta que contém `media/`. Execute `node scripts/import-media.mjs` para conferir os arquivos e as referências já gravadas no banco. Use `--apply` para copiar os arquivos ausentes no Storage. A importação compara os bytes das cópias existentes e preserva o destino em caso de conflito.

As políticas de Storage do projeto Supabase devem restringir o bucket da aplicação a operações do servidor e a URLs assinadas de envio temporário. Em integração com um projeto existente, revise as políticas de `storage.objects` aplicáveis àquele bucket no painel. [Controle de acesso do Supabase Storage](https://supabase.com/docs/guides/storage/security/access-control)
