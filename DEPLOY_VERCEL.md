# Vercel como hospedagem alternativa do EditalRadar

O repositório continua sendo o GitHub (`dagamavasco170-lang/editalradar`). **A produção principal definida pelo workflow atual é o GitHub Pages**: `.github/workflows/build.yml` compila, publica e testa `https://dagamavasco170-lang.github.io/editalradar/`. A Vercel é uma hospedagem secundária opcional. A configuração do projeto desabilita deploys Git automáticos somente para a branch `main`; previews de Pull Requests continuam disponíveis. A produção Vercel passa a ser atualizada somente pelo fluxo manual descrito abaixo.

Não altere o `Site URL` do Supabase nem os retornos OAuth para a Vercel enquanto o GitHub Pages continuar sendo o endereço canônico. Para migrar a produção para a Vercel, faça uma mudança coordenada e valide autenticação, links de retorno, Service Worker e versão publicada antes de trocar o endereço principal.

## 1. Importar o repositório

1. Entre em https://vercel.com/signup e crie/acesse uma conta.
2. Escolha continuar com GitHub e autorize a Vercel a acessar o repositório `dagamavasco170-lang/editalradar`.
3. No painel, clique em **Add New → Project** (ou **New Project**).
4. Encontre `editalradar` na lista e clique em **Import**.
5. Configure:
   - Project Name: `editalradar` (se estiver disponível; caso contrário, escolha `editalradar-app` ou outro nome livre).
   - Framework Preset: **Vite**.
   - Root Directory: `./`.
   - Build Command: `npm run build`.
   - Output Directory: `dist`.
6. Em **Environment Variables**, cadastre os mesmos valores já usados no GitHub:
   - `VITE_SUPABASE_URL`: Project URL do seu projeto Supabase.
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: Publishable key do Supabase.
   Selecione Production, Preview e Development para as duas variáveis.
7. Clique em **Deploy**.

A Vercel atribui um endereço gratuito terminado em `.vercel.app`. O endereço exato depende da disponibilidade do nome escolhido na sua conta; não considere `editalradar.vercel.app` garantido até a Vercel aceitá-lo.

## 2. Configurar a autenticação no Supabase

A configuração abaixo só deve ser aplicada durante uma migração intencional da origem canônica para a Vercel. Enquanto o GitHub Pages for a produção principal, mantenha o `Site URL` atual no domínio canônico e adicione a Vercel apenas como URL de retorno permitida, caso precise testar o login.

Depois que a Vercel mostrar o domínio de produção (por exemplo, `https://editalradar.vercel.app`):

1. No Supabase, abra **Authentication → URL Configuration**.
2. Defina **Site URL** como o domínio principal da Vercel, com barra final.
3. Em **Redirect URLs**, adicione o domínio da Vercel, por exemplo `https://editalradar.vercel.app/`.
4. Mantenha também o endereço antigo do GitHub Pages na lista se quiser continuar aceitando retornos pelo site antigo.

## 3. Atualizar o login Google

No Google Cloud Console → Google Auth Platform → Clients → seu cliente Web:

- Em **Authorized JavaScript origins**, adicione a origem da Vercel, por exemplo `https://editalradar.vercel.app`.
- Mantenha a origem do GitHub Pages se o site antigo continuará em uso.
- **Authorized redirect URI não muda**: continua sendo o callback do Supabase, `https://xrdtqbatynoofkjtjgeq.supabase.co/auth/v1/callback`.

O Client Secret continua apenas no Supabase, nunca na Vercel como variável pública, no GitHub ou no código.

## 4. Como ficam os endereços

- GitHub Pages: endereço canônico de produção, com o caminho `/editalradar/`.
- Vercel: endereço secundário opcional, na raiz do domínio.
- GitHub: continua sendo o repositório e o histórico de código.

O projeto detecta o ambiente de build: mantém `/editalradar/` no GitHub Pages e usa `/` na Vercel. O arquivo `vercel.json` encaminha rotas do aplicativo para o React.

## 5. Publicação manual e protegida na Vercel

A branch `main` não inicia mais deploy automático na Vercel. Para publicar uma versão:

1. No GitHub, abra **Settings → Environments** e crie o ambiente `vercel-production`.
2. Configure **Required reviewers** nesse ambiente para exigir aprovação antes do job de publicação. Restrinja também as branches de implantação a `main`.
3. No ambiente `vercel-production`, cadastre:
   - Secret `VERCEL_TOKEN`: token de acesso da Vercel com permissão para o projeto.
   - Variable `VERCEL_ORG_ID`: `team_9ASbHCL5Ry0pA0MsCySdjRWI`.
   - Variable `VERCEL_PROJECT_ID`: `prj_zL9jS7T8Ohal0SMglycjbLAlpoMl`.
4. Mantenha `SUPABASE_ACCESS_TOKEN` e `SUPABASE_DB_PASSWORD` cadastrados como secrets do repositório, pois o preflight remoto usa essas credenciais somente para leitura.
5. Abra **Actions → Manual Vercel production release → Run workflow**, selecione a branch `main` e escolha `deploy` na confirmação. O valor padrão é `no` e não inicia a publicação.

O workflow executa os testes automatizados, validação estática, build e testes de navegador; consulta o histórico do Supabase e executa somente `supabase db push --dry-run`. Se houver migrations pendentes, se o estado remoto não puder ser confirmado ou se qualquer verificação falhar, a publicação é bloqueada. O workflow nunca aplica migrations.

Quando os gates passam, a Vercel cria primeiro um deployment de produção sem associar os domínios (`--skip-domain`). O teste de versão é executado nesse deployment isolado. Somente após o teste passar e a branch `main` continuar no mesmo commit, o workflow promove o deployment validado para os domínios de produção. Assim, falhas na validação não substituem a versão atualmente publicada.

A configuração de `vercel.json` mantém os previews de Pull Requests e desativa somente o deploy Git automático da branch `main`. A publicação manual requer o token `VERCEL_TOKEN`; sem essa credencial o job falha antes de iniciar qualquer deploy.

## 6. Plano gratuito

A Vercel Hobby é gratuita para projetos pessoais e não comerciais e tem limites mensais de uso. Confira as condições atuais antes de usar o serviço para uma atividade comercial: https://vercel.com/docs/plans/hobby

## 7. Teste após a publicação

1. Abra o novo endereço `.vercel.app`.
2. Confirme se a página inicial carrega e se os arquivos de estilo funcionam.
3. Faça login com Google.
4. Salve um favorito e uma tarefa de estudo.
5. Abra a mesma conta em outro navegador/aparelho e confirme se os dados aparecem.

Documentação oficial:
- https://vercel.com/docs/git
- https://vercel.com/docs/frameworks/frontend/vite
- https://vercel.com/docs/plans/hobby
