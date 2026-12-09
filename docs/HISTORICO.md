# Histórico de correções

## 3.1.0

- Mantida a interface e as regras do relatório técnico. A navegação direta abre as áreas legadas correspondentes. O Atlas consulta os registros com ponto aprovado sem depender da ordem do feed.
- Adicionadas as migrations 0003–0005 com RLS, índices, histórico diário agregado de contas e operações, fila de exclusão e controle de envios temporários. A instalação mantém a sequência das duas migrations anteriores.
- Integrado Supabase Storage privado em produção, com transferência direta assinada para arquivos acima de 4 MiB, gravação da foto original e leitura por streaming na API. A publicação da foto depende de validação e vínculo no banco.
- A recuperação ganhou integração com Resend ou webhook autenticado. A solicitação mais recente invalida as anteriores e o token é consumido em transação. Alterações de senha invalidam sessões anteriores.
- Tornada atômica a contagem das falhas de login concorrentes. Reduzido o perfil em cache para o mínimo necessário aos rascunhos. O formulário de recuperação remove o token da barra de endereço assim que é aberto.
- Atualizado o Sharp e corrigidas dependências de desenvolvimento indicadas na auditoria. Adicionado lint e ampliadas as suítes para recuperação, acesso à mídia e fluxo de upload grande.
- Preparados o adaptador Node.js para Vercel, as rotas, os cabeçalhos e os comandos de manutenção e migração de imagens legadas.
- Vinculados os projetos existentes do Supabase e da Vercel. Incluído o certificado público da CA do Supabase para manter a verificação TLS na Vercel. Validadas a prévia isolada e a implantação pública.

## 3.0.1-aval.1

Versão original preservada no ZIP recebido. O roteiro de avaliação, as fotos de demonstração e as evidências históricas ficam separados dos resultados produzidos na revisão 3.1.0. [Roteiro acadêmico](REQUISITOS_AVALIACAO.md) · [Resultados da revisão](TESTES.md)
