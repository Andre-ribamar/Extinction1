# Publicação e manutenção

O Extinction1 foi publicado em 5 de dezembro de 2026. A conta Vercel usa o plano Hobby e o Supabase usa o projeto existente. [Aplicação pública](https://extinction1.vercel.app) · [Painel da Vercel](https://vercel.com/andrerbm2005-4598/extinction1) · [Painel do Supabase](https://supabase.com/dashboard/project/fzjezmesznzqbiaygopi)

A Vercel serve o build do Vite e encaminha as rotas `/api/*` à função Node.js. O PostgreSQL e o bucket privado ficam no Supabase. A rota `/api/health` verifica a inicialização do Storage e consulta o banco. As fotos de até 10 MiB usam um envio assinado ao bucket quando ultrapassam 4 MiB. A leitura de mídia publicada usa streaming na API para preservar a autorização e respeitar os limites da hospedagem. [Limites das funções Vercel](https://vercel.com/docs/functions/limitations) · [Uploads assinados do Supabase](https://supabase.com/docs/guides/storage/uploads/standard-uploads)

## Banco autorizado

1. No Supabase, selecione o projeto autorizado. Confirme com seu responsável qual esquema existente pode ser reutilizado. Para a prévia, use `extinction1_preview` e um bucket separado, como `extinction1-media-preview`.
2. Use a URI do **Transaction pooler** para `DATABASE_URL` ou deixe a integração fornecer `POSTGRES_URL` na Vercel. Se configurar a URI manualmente, codifique caracteres reservados na senha. A camada PostgreSQL define o esquema dentro de cada transação e mantém TLS com verificação do servidor. Para os hosts oficiais, usa o certificado público do Supabase incluído em `server/supabase-prod-ca-2021.crt`. [Configuração TLS do Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement)
3. Configure `SUPABASE_URL` com a origem HTTPS do projeto e `SUPABASE_SECRET_KEY` com uma chave secreta de servidor em **Settings → API Keys**. O servidor cria o bucket caso esteja ausente. Um bucket existente deve ser privado, aceitar JPG e PNG e ter limite de 10 MiB.
4. Faça cópias de segurança antes de atualizar uma instalação existente. Execute `node scripts/maintain.mjs migrate` e `node scripts/maintain.mjs verify` com as variáveis do destino carregadas. Confira as cinco migrations, as 20 tabelas com RLS e as chaves estrangeiras.
5. Se a instalação anterior usava mídia em disco, mantenha aquele servidor pausado durante a transferência. Defina `DATA_DIR` para a pasta de dados preservada, execute `node scripts/import-media.mjs` para inspecionar e `node scripts/import-media.mjs --apply` para copiar. O importador compara os arquivos existentes e sinaliza ausências e divergências. Valide as fotos antes de liberar o tráfego.

[Conexões PostgreSQL do Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Chaves de API do Supabase](https://supabase.com/docs/guides/api/api-keys)

## Variáveis do servidor

| Variáveis | Configuração |
| --- | --- |
| `DATABASE_URL`, `DATABASE_SCHEMA` | URI do pooler e esquema da instalação. O adaptador usa `POSTGRES_URL` quando `DATABASE_URL` está vazia, para aceitar a URI da integração oficial. |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET` | Origem do projeto, chave secreta e nome do bucket privado. |
| `APP_ORIGIN` | URL pública HTTPS definitiva para os links de recuperação. Em uma prévia sem esta variável, o link usa a origem da solicitação. |
| `RESEND_API_KEY`, `RECOVERY_EMAIL_FROM` | Chave de envio do Resend e e-mail de remetente em domínio verificado. |
| `EMAIL_ENDPOINT`, `EMAIL_TOKEN` | Alternativa de webhook HTTPS autenticado. Recebe `{ email, link }` como JSON. |
| `SPECIES_API_URL` | Fonte opcional de conservação com o marcador `{scientific}`. A configuração padrão consulta o iNaturalist. |

Configure os segredos no painel da Vercel para cada ambiente e no arquivo `.env` local quando executar os comandos administrativos. Use o modelo `.env.example`. [Variáveis de ambiente da Vercel](https://vercel.com/docs/environment-variables) · [API de e-mail do Resend](https://resend.com/docs/api-reference/emails/send-email)

## Prévia e produção

1. A partir da raiz do projeto, autentique a CLI com `vercel login` e vincule o projeto com `vercel link`. Confirme a conta, o projeto e o plano antes de publicar.
2. Execute `npm ci` e `npm run vercel-build` para verificar a compilação. Se a integração só sincroniza Production, gere uma implantação de teste protegida com `vercel deploy --prod --skip-domain --env DATABASE_SCHEMA=extinction1_preview --env SUPABASE_STORAGE_BUCKET=extinction1-media-preview`. Use a URL que a CLI retornar.
3. Confirme `/api/health`, abertura das áreas, cadastro, login, logout, recuperação com caixa de teste, CRUD, foto grande, persistência e permissões. Teste com as contas autorizadas para este fim.
4. Execute uma implantação de produção pelo código-fonte com `vercel deploy --prod`, usando o esquema e o bucket definitivos. Repita os ensaios no domínio público. Para recuperação de senha, configure um remetente válido e `APP_ORIGIN` com o endereço HTTPS confirmado e republique.

[CLI da Vercel](https://vercel.com/docs/cli)

Para um projeto Supabase existente, use a conexão de projetos pela página de integrações da organização no Supabase. Selecione os dois projetos Extinction1 e confira que as variáveis privadas foram sincronizadas. Use `extinction1_preview` e `extinction1-media-preview` nas variáveis de prévia para separar dados de produção quando ambos os ambientes usam o mesmo banco. [Integração Supabase–Vercel](https://supabase.com/docs/guides/integrations/vercel-preview-branches)

## Atualizações futuras

- Preserve as migrations aplicadas. Crie a próxima migration com um número novo. Execute os testes, aplique e verifique no ambiente de prévia antes de produção.
- Preserve backups do banco e da mídia de produção. Execute `node scripts/cleanup-media.mjs` periodicamente com as variáveis do ambiente e acompanhe as contagens de fila e tentativas. Para operação manual, consulte o diagrama e os utilitários do repositório.
- Ative um provedor de e-mail em cada ambiente que precisa validar recuperação. Na rotação de chave, atualize as variáveis de servidor e faça uma nova implantação.
- Em caso de erro, valide o status do Supabase, o acesso ao bucket, a URI do pooler e os logs da função. Uma reversão na Vercel restaura o código da implantação selecionada. Planeje a compatibilidade das migrations com a versão anterior.
