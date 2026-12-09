# Verificação do Extinction1

Execute `npm ci` para instalar as dependências e `npm run check` para verificar os tipos. Defina `TEST_DATABASE_URL` com a URI de um PostgreSQL de testes. A conta do banco precisa poder criar esquemas temporários. Cada suíte usa um nome próprio de esquema e remove seus dados ao terminar.

No PowerShell, use o formato abaixo e adapte a URI ao seu ambiente de testes.

```powershell
$env:TEST_DATABASE_URL = 'postgresql://usuario:senha@localhost:5432/extinction1_test'
npm test
```

Em Linux ou macOS, use `export TEST_DATABASE_URL='postgresql://usuario:senha@localhost:5432/extinction1_test'` antes de `npm test`. A compilação roda automaticamente antes da suíte.

A suíte de API cobre cadastro, permissões, publicação e edição com local vazio ou preenchido, upload, interações, revisão científica, rascunhos e persistência após reinício. A suíte de expedição confere isolamento de contas, recompensas em chamadas concorrentes, níveis e exclusão em cascata.

A suíte de interface realiza cadastro, publicação, consulta nas áreas integradas, desbloqueio de uma carta, resgate da missão, rascunho e reabertura offline. Os testes da PWA verificam o manifesto, ícones e cache, mantendo API e autenticação fora do armazenamento offline. Os testes HTTP conferem a distribuição compilada e a administração em produção.

Os resultados incluídos foram obtidos com PostgreSQL 17 local e dados sintéticos.
