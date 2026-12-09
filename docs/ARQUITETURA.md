# Arquitetura e dados do Extinction1

O Extinction1 mantém a interface web responsiva e instalável, a API Node.js e o modelo relacional da versão 3.0.1. O mesmo endereço atende o aplicativo, a API e a mídia publicada. As contas e as interações persistem no PostgreSQL. A configuração de produção usa o PostgreSQL e o Storage do Supabase.

```mermaid
flowchart LR
    PWA["Navegador · React, Vite e Leaflet"]
    IDB[("IndexedDB · rascunhos")]
    API["API Node.js · sessão, validação e autorização"]
    IA["Sharp e MobileNet V2 · inferência"]
    DB[("Supabase · PostgreSQL")]
    STORAGE[("Supabase · Storage")]
    EMAIL["Provedor de e-mail"]
    FONTE["Fonte de conservação"]
    PWA <-->|HTTPS, mesma origem| API
    PWA <--> IDB
    API --> IA
    API <--> DB
    API <--> STORAGE
    PWA -->|Envio direto assinado de fotos grandes| STORAGE
    API --> EMAIL
    API --> FONTE
```

## Componentes

| Área | Diretório ou arquivo | Responsabilidade |
| --- | --- | --- |
| Interface | `src/`, `components/`, `app/` | Comunidade, Atlas, Expedição, Acervo, formulários e perfil em React e TypeScript. |
| Cliente HTTP e rascunhos | `lib/client.ts`, `lib/navigation.ts` | Chamadas na mesma origem, histórico de navegação, fila de rascunhos e reenvio após reconexão. |
| API | `server/index.mjs`, `server/api-entry.ts`, `lib/api.ts`, `api/dispatch.mjs` | Servir a aplicação localmente e a API na Vercel, validar sessão, aplicar permissões e executar operações de domínio. |
| Persistência | `server/database.mjs`, `server/migrations/`, `server/storage.mjs` | Conexão PostgreSQL via `pg`, migrações transacionais e armazenamento de fotos e avatares. |
| Catálogo e jogos | `lib/catalog.ts`, `lib/game-rules.ts`, `lib/game.ts` | Fichas e dados iniciais, desafios, cartas, missões, XP e conquistas. |
| Inferência | `lib/image-inference.ts`, `models/mobilenet-v2/` | Normalizar a cópia utilizada na análise e calcular a sugestão de espécie. |
| PWA e recursos públicos | `public/` | Manifesto, ícones, service worker, referências de mapa, fichas e fotografias catalogadas. |
| Operação | `scripts/`, `Dockerfile`, `compose.yaml` | Build, provisionamento administrativo, importação histórica e verificações. |
| Saída do build | `dist/client/`, `dist/api.mjs` | Assets estáticos gerados pelo Vite e pacote da API gerado pelo esbuild. |

## Sessão e acesso

O servidor guarda hashes BCrypt e assina sessões com HMAC. A API confere a expiração e compara a versão da sessão com o valor da conta no banco. O cookie usa `HttpOnly` e `SameSite=Lax`, além de `Secure` em HTTPS. A sessão de login dura 15 minutos ou 30 dias quando a opção de lembrar é escolhida. Saída e alterações de credenciais invalidam sessões anteriores. O navegador remove o token de recuperação do endereço ao abrir o formulário. A identidade de rascunhos guarda apenas ID, nome de exibição e indicação de conta de teste.

| Papel na aplicação | Acesso |
| --- | --- |
| Visitante | Feed, comentários, fichas, pontos aprovados e publicações compartilhadas. |
| Observador | Publicar, editar ou excluir avistamentos próprios, interagir, organizar salvos, participar da expedição e gerenciar a própria conta. |
| Especialista | Funções de observador e revisão científica dos avistamentos. |
| Administração | Funções de especialista, análise de solicitações e denúncias, exclusão de publicações e atualização de conservação. |

Os cadastros públicos começam como observadores. A administração de produção é atribuída com o comando `npm run admin`, usando o ambiente do servidor. O perfil de teste e os pontos de exemplo ficam identificados na interface e são desconsiderados pelas missões de observação real.

## Modelo relacional

As migrações criam as tabelas no esquema privado configurado pelo servidor. As chaves compostas preservam a unicidade das curtidas, dos salvos, das espécies vinculadas, das cartas e das recompensas. Em `posts`, a restrição de unicidade por `author_id` e `client_id` garante um registro por envio mesmo em tentativas concorrentes.

Excluir uma publicação remove suas associações e interações por cascata. Excluir uma conta remove os registros de sua autoria e outros dados dependentes. Revisões feitas por uma conta excluída perdem a referência do revisor. A mídia segue o ciclo de vida das referências no banco. O histórico de criação e exclusão de contas regulares guarda contagens diárias agregadas. [Diagrama entidade-relacionamento e tabelas](DIAGRAMA.md)

## Fluxo dos avistamentos

1. O formulário prepara a prévia e envia foto e metadados com um identificador estável. Sem rede, armazena foto e formulário no IndexedDB da conta, com limite de 100 rascunhos.
2. A API valida sessão, propriedade do rascunho, formato, tamanho e campos. Na publicação com Supabase Storage, arquivos acima de 4 MiB podem usar um envio direto assinado. A API confere a foto recebida no bucket antes de publicar. O local textual fica nulo quando vazio. Coordenadas novas ficam vazias. O Atlas consulta até 500 registros recentes com ponto aprovado, independentemente do feed. A posição do dispositivo fica no navegador.
3. Se houver foto enviada e nenhuma seleção manual, a API usa Sharp para preparar uma entrada RGB de 224 × 224 e executa MobileNet V2 com TensorFlow.js. Se a primeira classe começar por `jaguar,` e o escore alcançar 70%, associa `onca`. Escore insuficiente, outra classe ou indisponibilidade deixam a identificação pendente.
4. O servidor salva a foto original e registra o avistamento com os vínculos e o resultado automático. Os metadados incorporados à foto podem permanecer no arquivo publicado. Em repetição após perda da resposta, devolve o ID anteriormente gravado. Rascunhos saem da fila quando a API confirma o registro.
5. Um especialista ou administrador pode corrigir as espécies vinculadas. A identidade do revisor fica em `validated_by`. A análise automática permanece em `image_inference`.

O modelo vem pré-treinado no ImageNet. A aplicação usa `@tensorflow-models/mobilenet` 2.1.1 e `@tensorflow/tfjs` 4.22.0, com os pesos locais incluídos no repositório. O mapeamento atual abrange a onça-pintada. Os dois cenários da avaliação exercitam a decisão acima e abaixo do limiar e não estimam a precisão do modelo na natureza. [Origem e licença dos pesos](../models/mobilenet-v2/ORIGEM.md)

## Integrações

- **Supabase.** PostgreSQL gerenciado por conexão do servidor e bucket privado para fotos e avatares. O navegador usa os endpoints do Extinction1. O servidor controla quais referências de mídia podem ser abertas.
- **Recuperação.** A API envia o link pelo Resend ou pelo webhook de e-mail autenticado configurado no servidor. O destinatário usa o link em até 30 minutos. A validação de entrega exige um provedor ativo e uma caixa de correio de teste.
- **Conservação.** A administração consulta o endpoint configurado em `SPECIES_API_URL` para cada nome científico. As categorias são validadas antes de gravar o lote. A URL contém `{scientific}`, substituído pelo nome codificado.
- **PWA e Atlas.** Arquivos de referência e shell podem ser disponibilizados no cache do service worker. Os endpoints da API permanecem fora desse cache. Permissões de câmera e geolocalização dependem do dispositivo e do navegador.

Consulte os critérios de aceitação e as instruções de instalação, configuração e manutenção. [Requisitos do Extinction1](REQUISITOS.md) · [README](../README.md)
