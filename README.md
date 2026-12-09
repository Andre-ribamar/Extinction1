# Extinction1

O Extinction1 é um projeto acadêmico de Engenharia de Software sobre a biodiversidade brasileira. A aplicação permite registrar um avistamento com foto, compartilhar a observação no feed e consultar espécies no acervo. A versão 3.1.0 funciona no navegador e pode ser instalada como PWA.

[Acessar a aplicação publicada](https://extinction1.vercel.app)

## Funcionalidades

- **Avistamentos** com foto JPG ou PNG de até 10 MiB, título, data e hora. O local em texto e a espécie informada são opcionais.
- **Identificação por imagem** no servidor. Quando o observador envia uma foto sem espécie selecionada, o MobileNet V2 pode vincular a onça-pintada se ela for a primeira classe e o escore atingir 70%. Os demais resultados ficam pendentes de revisão.
- **Comunidade e Atlas** para consultar registros no feed, curtir, comentar, salvar, denunciar e compartilhar. O mapa reúne registros com ponto aprovado e pode usar a localização do dispositivo para ordenar por distância.
- **Acervo e expedição** com fichas de espécies, cartas, desafios, missões e conquistas. O progresso acompanha a conta.
- **Rascunhos offline** no IndexedDB, com até 100 rascunhos por conta no dispositivo e sincronização ao voltar à rede.

As publicações usadas como exemplo no roteiro têm identificação de demonstração na interface.

## Tecnologias

| Área | Tecnologia |
| --- | --- |
| Interface web | React, TypeScript, Vite e Leaflet |
| API e autenticação | Node.js, BCrypt e sessão assinada em cookie `HttpOnly` |
| Banco de dados | PostgreSQL com migrations SQL e segurança em nível de linha (RLS) |
| Processamento de imagem | Sharp, TensorFlow.js e MobileNet V2 pré-treinado no ImageNet |
| Produção | Vercel para a interface e a API, Supabase para PostgreSQL e Storage privado |

## Executar localmente

Instale o Node.js 24 ou superior. Rode os comandos no diretório que contém `package.json`.

### Demonstração acadêmica

A demonstração inicia um PostgreSQL embarcado e guarda os dados em `demo-data/`. A instalação inicial das dependências precisa de internet. Depois, o banco, o servidor e a inferência rodam localmente com os pesos incluídos no projeto.

```bash
npm ci
npm run build
npm run demo
```

Abra [127.0.0.1:3100](http://127.0.0.1:3100). No Windows x64, também é possível iniciar com [DEMONSTRAR_WINDOWS.bat](DEMONSTRAR_WINDOWS.bat). Com a demonstração em execução, rode `npm run demo -- --consulta` em outro terminal para ver os registros com título iniciado por `AVAL `. O roteiro orienta a publicação das duas fotos de teste e a conferência da decisão e do identificador no banco. [Roteiro de demonstração](COMECE_AQUI.txt)

### Instalação com PostgreSQL próprio

1. Execute `npm ci`.
2. Copie [`.env.example`](.env.example) para `.env` e preencha `DATABASE_URL` com a conexão do PostgreSQL local ou do Supabase autorizado. Escolha em `DATABASE_SCHEMA` o esquema desta instalação.
3. Execute `npm run build` e `npm start`. Abra [127.0.0.1:3000](http://127.0.0.1:3000).

O servidor aplica as migrations em ordem no esquema configurado. Sem Supabase Storage, o modo de desenvolvimento guarda fotos em `DATA_DIR/media`. Use `npm run dev` para recarregar as mudanças na interface durante o desenvolvimento.

O cadastro público recebe o papel de observador. Para promover uma conta existente sob seu controle, use `npm run admin -- seu-email@exemplo.com`, com a conexão da instalação escolhida.

## Testes

```bash
npm run check
npm run lint
npm run build
npm audit
```

Defina `TEST_DATABASE_URL` para um PostgreSQL exclusivo de testes antes de executar `npm test` ou `npm run test:vercel`. As suítes usam esquemas descartáveis e cobrem a API, a interface, a operação offline, a expedição, a recuperação de senha e o armazenamento de mídia. [Configuração dos testes](docs/VERIFICACAO.md)

Com a demonstração encerrada, rode `npm run demo -- --verificar` para repetir os dez cenários acadêmicos no banco embarcado. O resultado fica em `demo-data/evidencias-avaliacao-execucao.json`. Para executar a mesma suíte com banco de testes próprio, use `npm run test:avaliacao` e defina `EXTINCTION_EVIDENCE_PATH` para salvar uma nova evidência em um arquivo separado. [Resultados e pendências](docs/TESTES.md)

## Publicação e manutenção

A Vercel serve o build estático do Vite e encaminha `/api/*` à função Node.js. Em produção, configure a URI do PostgreSQL em `DATABASE_URL` ou use `POSTGRES_URL` da integração oficial. Defina `SUPABASE_URL` e `SUPABASE_SECRET_KEY` nas variáveis do servidor. O bucket privado indicado por `SUPABASE_STORAGE_BUCKET` tem o nome `extinction1-media` por padrão. Use esquema e bucket separados para a prévia. [Guia de publicação](docs/PUBLICACAO.md)

O bucket guarda fotos originais e avatares. Fotos acima de 4 MiB usam um link de envio temporário vinculado à conta. A API verifica o arquivo antes de associá-lo ao registro. A recuperação de senha usa um token de uso único de 30 minutos e exige um remetente configurado pelo Resend ou por um webhook autenticado. A entrega de e-mail real em produção ainda aguarda validação. [Arquitetura](docs/ARQUITETURA.md)

Para manter uma instalação existente, use `node scripts/maintain.mjs migrate` e `node scripts/maintain.mjs verify` com as variáveis do destino. Execute `node scripts/cleanup-media.mjs` periodicamente para remover uploads expirados e repetir exclusões pendentes. Faça backup do banco e da mídia antes de atualizar.

Para importar uma instalação SQLite legada, use `npm run db:import` com o esquema de destino vazio. Indique o arquivo SQLite pelo terminal ou a pasta da instalação em `DATA_DIR`. Preserve a pasta `media` junto ao banco e siga o [guia de transferência de mídia](docs/PUBLICACAO.md).

O [Dockerfile](Dockerfile) e o [Compose](compose.yaml) permitem executar o servidor Node.js completo. Com as variáveis de produção preenchidas em `.env`, use `docker compose up --build`.

## Organização do código

| Diretório | Conteúdo |
| --- | --- |
| `components/`, `app/`, `src/` | Interface React e estilos responsivos |
| `lib/` | API, navegação, progresso, autenticação e inferência |
| `server/`, `api/` | Servidor local, persistência, migrations e função da Vercel |
| `models/`, `public/` | Pesos do modelo, mapas, PWA e fotos de referência |
| `scripts/`, `demonstracao/` | Compilação, testes, administração e roteiro prático |

Consulte a [matriz de requisitos](docs/REQUISITOS.md), o [diagrama de dados](docs/DIAGRAMA.md), o [histórico](docs/HISTORICO.md) e o [checklist](CHECKLIST.md). As licenças e atribuições das imagens, fotos de teste, cartografia e modelo constam nos respectivos arquivos de origem. [Acervo](public/species/credits.json) · [Fotos de teste](demonstracao/fotos/CREDITOS.md) · [Mapas](public/maps/README.md) · [Modelo](models/mobilenet-v2/ORIGEM.md)
