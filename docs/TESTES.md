# Relatório de testes da versão 3.1.0

Execução em 2 de dezembro de 2026, no Windows, com Node.js 26.13.1, PostgreSQL local 17.12 e esquemas descartáveis. As contas e os registros dos testes foram criados nos próprios cenários.

| Verificação | Resultado |
| --- | --- |
| `npm run check` | TypeScript passou. |
| `npm run lint` | ESLint passou. |
| `npm run build` | Interface, API e cache PWA compilados. O Vite emitiu um aviso de tamanho para o pacote principal, cerca de 520 kB minificado e 158 kB com gzip. |
| `npm audit` | Zero alertas após atualização de Sharp, Vite, esbuild e da dependência transitiva ws. |
| `scripts/verify.mjs` | 82 verificações de API, incluindo cadastro, login, permissões, publicação, edição, exclusão, perfil, mídia, rascunhos e interações. Confirmou o Atlas independente do feed, a persistência ao reabrir o banco e aplicação única das migrations. |
| `scripts/verify-game.mjs` | 30 verificações de expedição, concorrência de recompensas, níveis, sequência, conquistas e isolamento entre contas. |
| `scripts/verify-ui.mjs` | 12 verificações em JSDOM, incluindo navegação, sessão, registro, rascunhos, cache offline e tratamento da URL de recuperação. |
| `scripts/verify-pc.mjs`, `scripts/verify-http.mjs` | Manifesto, ícones, cache, arquivos privados indisponíveis por HTTP, rotas e provisionamento de administração. |
| `scripts/verify-recovery.mjs` | Provedor HTTP local confirmou a requisição autenticada, resposta genérica, invalidação de links antigos, consumo concorrente de uso único, troca de senha e revogação da sessão. A suíte também cobre o bloqueio após tentativas concorrentes de login. |
| `scripts/verify-storage.mjs`, `scripts/verify-large-upload.mjs` | Com PostgreSQL real e um serviço HTTP de teste para o Storage, validaram bucket privado, RLS, auditoria, arquivo de 5.410.842 bytes, envio assinado, streaming, isolamento entre usuários e nova tentativa de remoção após falha temporária. |
| `npm run vercel-build`, `scripts/verify-vercel.mjs` | Build local da função Node.js. O teste HTTP exercitou a reescrita, a saúde, o cadastro, o cookie seguro e o streaming de mais de 5 MiB com PostgreSQL real e Storage simulado. |
| Chromium 158.0.4370.45 | Feed, Acervo, Atlas e Expedição abriram a 1440×900 e 390×844 sem rolagem horizontal nem erros JavaScript. A navegação inferior apareceu na tela estreita e o Atlas mostrou os seis pontos esperados. |
| `npm run test:avaliacao` | Os 10 cenários T01–T10 passaram com as imagens originais da avaliação. O modelo local executou o vínculo de onça-pintada e o caso de identificação pendente. [Evidência da execução](evidencias-finalizacao.json) |
| API de conservação | O iNaturalist respondeu HTTP 200 com um código para cada uma das seis espécies, nas consultas pelo nome científico usadas pelo aplicativo. |

A validação local exercitou a API, o banco e a interface. A atualização do esquema 0002 para 0005 preservou a conta preexistente e o catálogo final mostrou 20 tabelas com RLS e 20 chaves estrangeiras. Leituras diretas pelos papéis `anon`, `authenticated` e `service_role` foram negadas em PostgreSQL local. As evidências originais da versão 3.0.1 ficam em `evidencias-avaliacao.json`, `evidencias-navegador.json` e `RESULTADOS_TESTES.json`.

As cinco migrations também foram aplicadas no projeto Supabase Extinction1 em 2 de dezembro de 2026. O catálogo remoto confirmou as 20 tabelas com RLS, as 20 chaves estrangeiras e a ausência de privilégios no esquema para os três papéis da Data API. O aviso informativo de RLS sem políticas é esperado no esquema privado, cujo acesso se dá pelo servidor da aplicação.

## Validação na Vercel

Em 5 de dezembro de 2026, a prévia protegida abriu o Acervo com seis espécies e respondeu com sucesso em `/api/health`. No Supabase, a prévia usou outro esquema e outro bucket privado. A compilação de produção ficou pronta e o domínio público respondeu HTTP 200 nas quatro áreas principais, na página inicial, no manifesto e nas rotas de saúde, catálogo, feed e Atlas. A interface pública renderizou o feed no navegador. [Extinction1 publicado](https://extinction1.vercel.app)

O teste de ponta a ponta em produção criou duas contas sintéticas. Conferiu cadastro, rejeição de senha incorreta, login, cookie seguro, logout e revogação da sessão. Validou perfil e avatar, publicação idempotente, leitura e edição, restrição de edição e exclusão por outra conta, comentários, curtidas, salvos e notificações. O MobileNet real vinculou onça-pintada com confiança de pelo menos 70%. Um envio assinado de 5.410.842 bytes foi recuperado em streaming com os bytes originais. As contas e publicações de teste foram excluídas e as referências de mídia deixaram de responder. A cópia privada de preparação do upload permanece elegível para remoção após a expiração do ticket.

## Validações pendentes

- Configurar um provedor real e receber a mensagem de recuperação em uma caixa de teste. Em produção, o endpoint retorna HTTP 503 enquanto o remetente está ausente.
- Executar o teste de carga de até 5.000 usuários simultâneos, o ensaio de usabilidade com 10 novos usuários e as medições de câmera, GPS, instalação e bateria em dispositivos físicos.
