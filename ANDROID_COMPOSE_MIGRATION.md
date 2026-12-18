# Plano de Migração: EditalRadar Android Nativo (Kotlin + Jetpack Compose)

> **Repositório:** `dagamavasco170-lang/editalradar` (`main`)  
> **Escopo:** Transição completa da camada `android/` (atualmente baseada em `WebView` + bridges `@JavascriptInterface` + FCM) para uma arquitetura **100% nativa em Kotlin + Jetpack Compose**, mantendo paridade total de funcionalidades, segurança, regras de negócio do EditalRadar e integração com **Supabase** e **Firebase Cloud Messaging (FCM)**.

---

## 1. Visão Geral e Objetivos da Transição

Atualmente, o cliente Android do **EditalRadar** atua como um wrapper híbrido em torno do PWA (`src/`, `public/`, `index.html`), utilizando `WebView` e pontes `@JavascriptInterface` para autenticação, notificações push (FCM) e abertura de editais. Embora funcional para entrega inicial, essa abordagem impõe limitações de fluidez, consumo de memória, navegação nativa e ciclo de vida.

### Objetivos Principais

1. **Experiência 100% Nativa:** Substituir a `WebView` principal por interfaces declarativas em **Jetpack Compose (Material 3)** com suporte completo a _Edge-to-Edge_, _Predictive Back_ e temas claro/escuro.
2. **Paridade Funcional e Regras de Negócio:** Preservar integralmente as regras do EditalRadar:
   - Validação estrita de origem oficial (domínios `.gov.br`, diários oficiais, bancas examinadoras) e links **HTTPS** obrigatórios.
   - Respeito à **Política de Transcrição Fiel do PDF Oficial**, hashes de integridade, nota mínima de qualidade (`90/100`) e licenciamento `CC BY-SA`.
   - Consumo direto das tabelas, views, RPCs e Edge Functions existentes em `supabase/` sem quebrar schemas ou políticas **RLS** (`Row Level Security`).
3. **Resiliência Offline-First:** Persistência local via **Room** + **DataStore** para consulta rápida de editais salvos, filtros e simulados/questões já baixados.
4. **Zero Regressão em Push e Assinatura:** Manter o fluxo de tokens FCM (`FirebaseMessagingService`), permissão `POST_NOTIFICATIONS` (Android 13+ / API 33+) e compatibilidade com as configurações de assinatura em `ANDROID_SIGNING.md`.

---

## 2. Arquitetura Alvo (Clean Architecture + MVVM / UDF)

A nova estrutura dentro de `android/app/src/main/java/...` seguirá fluxo unidirecional de dados (**UDF - Unidirectional Data Flow**) dividido em quatro camadas desacopladas:

```text
android/
├── gradle/
│   └── libs.versions.toml          # Catálogo centralizado de versões (Kotlin 2.x, Compose BOM, Supabase-kt)
├── app/
│   ├── build.gradle.kts            # Configuração Kotlin DSL + Compose Compiler Plugin
│   └── src/
│       ├── main/
│       │   ├── AndroidManifest.xml
│       │   └── java/com/editalradar/app/
│       │       ├── EditalRadarApp.kt           # Application class (Hilt / Inicialização)
│       │       ├── MainActivity.kt             # Single-Activity (enableEdgeToEdge + NavHost)
│       │       ├── core/
│       │       │   ├── network/                # Cliente Supabase-kt, interceptors, validação HTTPS
│       │       │   ├── database/               # Room Database, DAOs, Entities (cache offline)
│       │       │   ├── datastore/              # Preferências do usuário e estado de sessão
│       │       │   ├── security/               # Sanitização de logs, validação de domínios oficiais
│       │       │   └── notifications/          # FirebaseMessagingService + NotificationChannels
│       │       ├── domain/
│       │       │   ├── model/                  # Modelos puros (Edital, Concurso, Cargo, Questao, Filtro)
│       │       │   ├── repository/             # Interfaces de repositório
│       │       │   └── usecase/                # Regras de negócio (ValidarLinkOficialUseCase, etc.)
│       │       ├── data/
│       │       │   ├── remote/                 # DTOs e DataSources (Postgrest, Auth, Edge Functions)
│       │       │   ├── local/                  # LocalDataSources (Room)
│       │       │   └── repository/             # Implementações offline-first (NetworkBoundResource)
│       │       └── ui/
│       │           ├── theme/                  # Color.kt, Type.kt, Theme.kt (Material 3)
│       │           ├── navigation/             # Rotas tipadas (Navigation Compose + Type-Safe Routes)
│       │           ├── components/             # Cards de edital, badges de status, estados vazios/erro
│       │           └── features/
│       │               ├── auth/               # Login, cadastro, OAuth / Magic Link Supabase
│       │               ├── radar/              # Feed principal de editais, busca e filtros avançados
│       │               ├── detalhes/           # Detalhes do edital, cronograma, cargos e PDF oficial
│       │               ├── favoritos/          # Editais monitorados e alertas personalizados
│       │               └── perfil/             # Configurações de notificações, cache e sobre
│       └── test/ & androidTest/                # Testes unitários (JUnit5/Turbine) e Compose UI Tests
```

---

## 3. Stack Tecnológica Recomendada

| Camada                     | Tecnologia / Biblioteca                                         | Justificativa                                                                                  |
| :------------------------- | :-------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| **Linguagem & Build**      | Kotlin 2.1+ / Gradle Kotlin DSL (`.kts`) + `libs.versions.toml` | Suporte nativo ao plugin `org.jetbrains.kotlin.plugin.compose` e builds determinísticos.       |
| **UI & Design System**     | Jetpack Compose + Material 3 (`androidx.compose.material3`)     | Construção declarativa, alta performance e suporte nativo a acessibilidade (`semantics`).      |
| **Navegação**              | Navigation Compose (`androidx.navigation:navigation-compose`)   | Navegação type-safe com `@Serializable` e suporte nativo ao botão Voltar do sistema.           |
| **Injeção de Dependência** | Hilt (`com.google.dagger:hilt-android`)                         | Ciclo de vida seguro para `ViewModel`, `Repository` e `WorkManager`.                           |
| **Backend & Auth**         | Supabase Kotlin SDK (`io.github.jan-tennert.supabase`)          | Integração nativa com `Postgrest`, `Auth` (GoTrue), `Realtime` e `Functions` (Edge Functions). |
| **Rede & Serialização**    | Ktor Client (OkHttp engine) + `kotlinx.serialization`           | Parsing seguro de JSON sem reflection pesada e timeouts configuráveis.                         |
| **Persistência Local**     | Room + Jetpack DataStore (Preferences)                          | Cache estruturado para leitura offline de editais e armazenamento seguro de preferências.      |
| **Tarefas em Background**  | WorkManager (`androidx.work:work-runtime-ktx`)                  | Sincronização periódica de tokens FCM e limpeza de cache expirado.                             |
| **Visualização de PDFs**   | Custom Tabs (`androidx.browser`) / `PdfRenderer` nativo         | Abertura segura de editais PDF oficiais sem expor `WebView` irrestrita.                        |
| **Push Notifications**     | Firebase Cloud Messaging (`firebase-messaging-ktx`)             | Recebimento de alertas de novos editais e retificações em tempo real.                          |
| **Testes**                 | JUnit 4/5, MockK, Turbine (Flows), Compose UI Test              | Cobertura de ViewModels, UseCases, repositórios e fluxos críticos de interface.                |

---

## 4. Roadmap de Migração em 6 Fases (Sem Quebrar `main`)

A migração deve ser executada de forma incremental para que o app permaneça compilável e publicável em todas as etapas.

### Estado verificado da implementação (base: `main`)

Este quadro descreve o que existe no código atualmente; não representa conclusão das fases. Um checkbox só deve ser marcado quando **todo o escopo daquele item** estiver implementado e validado. Implementações parciais permanecem desmarcadas.

| Área                    | Situação observada                                                                                                                   | Consequência para o roadmap                                                                                 |
| :---------------------- | :----------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- |
| Build e Compose         | AGP `8.13.2`, Kotlin `2.4.21`, `compileSdk 36`, Java 17; Compose habilitado.                                                         | A Fase 1 cobre a fundação do build, não a migração funcional completa.                                      |
| Activity e interface    | `MainActivity` chama `enableEdgeToEdge()` e hospeda superfícies Compose, mas ainda mantém a WebView como parte central da aplicação. | Não remover a WebView até a conclusão e validação da paridade funcional.                                    |
| Funcionalidades nativas | Há superfícies nativas para dashboard, catálogo e estudo; alguns repositórios de estudo ainda delegam operações à ponte da WebView.  | Tratar cada fluxo como migração parcial até deixar de depender da ponte e passar pelos critérios de aceite. |
| Notificações            | Serviço FCM e permissão `POST_NOTIFICATIONS` já existem.                                                                             | A Fase 4 deve migrar o registro/sincronização e a navegação de push, não recriar o recebimento básico.      |
| Segurança de transporte | O Manifest declara `usesCleartextTraffic="false"`.                                                                                   | Manter a regra e acrescentar validação por destino em cada fluxo que abrir URLs externas.                   |
| Autenticação            | Callbacks separados: `auth-callback` (WebView) e `native-auth-callback` (Auth-kt); sessões isoladas.                                 | Preservar os contratos e manter cliente, Manifest e allowlist alinhados.                                    |
| Supabase nativo         | Cliente Supabase-kt configurado com URL e chave anon via `BuildConfig`; autenticação e sessão ainda permanecem na WebView.           | A fundação de transporte está concluída; não confundir cliente configurado com autenticação nativa migrada. |

**Baseline de build:** `minSdk 24`, `targetSdk 36`, `compileSdk 36`, Kotlin `2.4.21`, AGP `8.13.2` e JVM 17. Qualquer biblioteca nova deve ser compatível com esse baseline; não elevar AGP/SDK incidentalmente para satisfazer uma dependência transitiva.

**Importante:** a tabela de stack abaixo descreve a arquitetura-alvo, não uma lista de dependências já instaladas. Antes de adicionar biblioteca, confira `android/gradle/libs.versions.toml`, `android/app/build.gradle.kts`, compatibilidade com o baseline e a necessidade real do componente.

### Fase 1: Preparação do Build e Fundação Compose

- [x] Migrar arquivos Gradle de Groovy (`.gradle`) para Kotlin DSL (`.gradle.kts`) e centralizar dependências em `gradle/libs.versions.toml`.
- [x] Habilitar o plugin `org.jetbrains.kotlin.plugin.compose` e configurar `buildFeatures { compose = true }`.
- [x] Configurar `MainActivity.kt` com `enableEdgeToEdge()` e tema Material 3 (`ui/theme/`), mantendo inicialmente a `WebView` encapsulada em um composable `LegacyWebViewScreen` apenas como fallback temporário durante a transição.
- [x] Preservar configurações de assinatura (`signingConfigs`) documentadas em `ANDROID_SIGNING.md` e segredos via variáveis de ambiente / `local.properties`.

### Fase 2: Camada de Dados, Autenticação e Segurança

- [x] Configurar o cliente **Supabase-kt** apontando para a mesma instância utilizada pelo PWA (`SUPABASE_URL` e `SUPABASE_ANON_KEY` injetados via `BuildConfig`).
  - Aceite: configuração ausente/inválida falha de forma explícita sem expor valores; URL HTTPS obrigatória; chave exclusivamente anon/publicável (nunca service role); cliente reutilizável e sem criar instâncias por tela.
  - Esta etapa entrega somente a infraestrutura de acesso; não marca autenticação nativa como concluída nem altera a sessão WebView.
- [ ] Implementar autenticação nativa (E-mail/Senha e OAuth/Deep Link `editalradar://native-auth-callback` no `AndroidManifest.xml`), mantendo `editalradar://auth-callback` exclusivo do fluxo legado até validar a migração e substituir o compartilhamento de sessão via `@JavascriptInterface`.
  - [x] Criar armazenamento isolado de sessão com AES-256-GCM e chave não exportável do Android Keystore, com recuperação segura de dados corrompidos.
  - [x] Integrar o armazenamento ao ciclo de vida de sessão do Supabase Auth-kt, incluindo carregamento/restauração, persistência automática, renovação automática e encerramento de sessão via `SessionManager`.
  - Evidência: `NativeSupabaseSessionManager` conectado ao cliente em `NativeSupabaseClientProvider`; testes instrumentados cobrem salvar, restaurar e excluir sessão. A CI Android 15 anterior confirmou 58/58 testes.
  - [ ] Implementar login por E-mail/Senha e OAuth PKCE com validação do deep link nativo.
  - [x] Criar gateway nativo de cadastro, login e logout por E-mail/Senha via Auth-kt, com validação local de e-mail/senha (`NativeEmailPasswordAuth.kt`).
  - [ ] Conectar o gateway às telas/estados de autenticação Compose e validar o fluxo real contra Supabase. A tela Conta com login/cadastro já está conectada; falta validar a jornada real e a restauração de sessão no backend.
  - [ ] Implementar OAuth PKCE e validar o callback nativo `editalradar://native-auth-callback` (incluindo estado, origem e restauração após retorno), sem interceptar o callback legado da WebView.
  - [ ] Remover o compartilhamento de sessão por `@JavascriptInterface` após validar paridade e restauração de sessão.
- [ ] Criar `UrlSecurityValidator`:
  - Bloquear qualquer URL que não utilize esquema `https://`.
  - Validar domínios oficiais antes de abrir editais ou anexos externos.
- [x] Implementar `SafeLogger` para sanitizar tokens JWT, tokens FCM, e-mails e campos sensíveis antes de registrá-los no Logcat em builds `release`.
  - Evidência: auditoria dos 25 arquivos Kotlin de produção em `android/app/src/main/` confirmou que todas as chamadas de log fora do próprio `SafeLogger` foram migradas; a regressão em `scripts/platform-resilience.node-test.mjs` rejeita chamadas diretas a `Log` em `UpdateInstallReceiver` e `NativeYouTubePlayerActivity`. Os testes `SafeLoggerTest` cobrem Bearer/JWT, credenciais, tokens FCM, e-mails, parâmetros OAuth e limite de tamanho.

### Fase 3: Núcleo do Radar de Editais (Telas Principais)

- [ ] Implementar `RadarScreen` (lista paginada com `LazyColumn`, `PullToRefreshBox`, barra de busca com debounce e chips de filtro por estado/esfera/escolaridade/situação).
- [ ] Implementar `EditalDetailScreen`:
  - Exibição estruturada de órgão, banca, vagas, remuneração, período de inscrição e cronograma.
  - Exibição fiel dos trechos transcritos do PDF oficial, hash de verificação e atribuição `CC BY-SA` quando aplicável.
  - Botão de ação para abrir o PDF/página oficial via **Chrome Custom Tabs** (mantendo o usuário no contexto seguro do navegador sem `WebView` vulnerável).
- [ ] Configurar `Room` para salvar editais consultados e permitir leitura offline instantânea.

### Fase 4: Favoritos, Alertas Personalizados e FCM Nativo

- [ ] Migrar `FirebaseMessagingService` para Kotlin idiomático:
  - Criar canais de notificação (`NotificationChannel`) categorizados: _Novos Editais_, _Retificações e Resultados_ e _Lembretes de Prazo_.
  - Registrar/atualizar o token FCM diretamente na tabela/RPC do Supabase associado ao `user_id` autenticado (eliminando a ponte `AndroidBridge.saveFcmToken`).
  - Tratar `PendingIntent` com deep link direto para a rota `EditalDetailRoute(editalId)` no Navigation Compose.
- [ ] Solicitar permissão `Manifest.permission.POST_NOTIFICATIONS` de forma contextual no Android 13+ (API 33+) via `rememberLauncherForActivityResult`.
- [ ] Implementar `FavoritosScreen` sincronizada com o banco Supabase para gerenciar concursos monitorados.

### Fase 5: Remoção Completa da `WebView` e Limpeza de Código Legado

- [ ] Verificar paridade de 100% das jornadas críticas entre o PWA e o app Compose.
- [ ] Remover `WebView`, `WebViewClient`, `WebChromeClient` e todas as classes com `@JavascriptInterface`.
- [ ] Remover dependências obsoletas de assets web empacotados em `android/app/src/main/assets/` (caso existam) e limpar regras não utilizadas do `proguard-rules.pro`.
- [ ] Validar `AndroidManifest.xml`: garantir `android:usesCleartextTraffic="false"` e remover permissões desnecessárias.

### Fase 6: Testes Automatizados, CI/CD e Rollout

- [ ] Adicionar suíte de testes unitários para `UseCases`, `Repositories` e `ViewModels` (testando estados `Loading`, `Success`, `Empty` e `Error`).
- [ ] Adicionar testes de UI em Compose (`createComposeRule()`) cobrindo:
  - Renderização da lista de editais e aplicação de filtros.
  - Bloqueio de links HTTP inseguros na tela de detalhes.
  - Navegação e estado offline.
- [ ] Atualizar workflow em `.github/workflows/` para executar `./gradlew testDebugUnitTest lintDebug assembleDebug` em cada Pull Request que tocar `android/`.

---

## 5. Critérios de conclusão por item e ordem de execução

Para evitar checkboxes prematuros e regressões, cada item do roadmap deve seguir este ciclo:

1. **Inspecionar o estado real:** conferir os arquivos existentes, contratos usados pelo PWA/Supabase, dependências e últimos commits antes de planejar a alteração.
2. **Implementar uma unidade pequena:** manter o aplicativo compilável; preservar a implementação legada até a substituição equivalente estar disponível.
3. **Comprovar paridade e segurança:** adicionar testes para o fluxo alterado, incluindo estados de erro, ausência de rede, restauração de estado e entradas não confiáveis quando aplicável.
4. **Validar em CI e dispositivos:** exigir build/lint/testes relevantes; validar pelo menos a versão mínima suportada e a versão Android atual nos fluxos que dependem de comportamento do sistema.
5. **Marcar como concluído:** trocar `[ ]` por `[x]` somente após todos os critérios do item passarem. Uma tela parcialmente nativa, um cliente configurado ou um teste apenas de inicialização não comprovam paridade funcional.

### Dependências entre fases

- A Fase 2 fornece rede, segurança e identidade para as telas; não migrar operações autenticadas para o cliente nativo antes de existir um contrato de sessão seguro e testado.
- A Fase 3 pode avançar em superfícies isoladas, mas cada fluxo só é considerado migrado quando não depende de callbacks/bridges da WebView para carregar ou alterar seus dados.
- A Fase 4 depende da identidade nativa para associar tokens FCM ao usuário correto; nunca registrar token em nome de usuário não autenticado.
- A Fase 5 é bloqueada enquanto qualquer jornada crítica, notificação, autenticação, atualização ou fluxo de estudo depender da WebView ou de `@JavascriptInterface`/mensagens equivalentes.
- A Fase 6 é contínua: testes devem ser adicionados junto de cada migração, e a etapa final consolida cobertura, CI e rollout gradual.

### Evidências mínimas para remover a WebView

- Inventário de todas as chamadas JavaScript/bridges e respectivos consumidores com substitutos nativos comprovados.
- Testes de autenticação, catálogo, detalhes, busca/filtros, favoritos, estudo, PDFs, notificações, atualização do app e deep links sem inicializar a WebView.
- Confirmação de que nenhuma tela Compose usa repositório/adaptador que encaminha operações para a WebView.
- Testes de rotação, recriação/morte do processo, retorno do background, perda de rede e restauração de navegação.
- Build de release assinado e smoke tests em API mínima e atual, sem regressões de permissões ou ciclo de vida.

---

## 6. Checklist de Qualidade, Segurança e Acessibilidade

Antes de encerrar a migração e remover o código legado, todos os itens abaixo devem estar validados:

- [ ] **Contratos Backend:** Nenhuma alteração destrutiva em `supabase/migrations/`, Edge Functions ou políticas RLS foi necessária.
- [ ] **Segurança de Rede:** `usesCleartextTraffic="false"` ativo no `AndroidManifest.xml` e validação estrita de HTTPS em todos os links externos.
- [ ] **Privacidade em Logs:** Nenhum token FCM, token de sessão Supabase ou PII aparece no `Logcat` em builds de produção (`isMinifyEnabled = true`).
- [ ] **Ciclo de Vida e Estado:** Rotação de tela, modo multi-janela e morte de processo (`SavedStateHandle`) não causam perda de filtros ou crashes.
- [ ] **Acessibilidade (TalkBack):** Todos os ícones interativos possuem `contentDescription` descritivo, contraste mínimo WCAG AA e áreas de toque de pelo menos `48.dp`.
- [ ] **Build & Assinatura:** APK/AAB de release gera e assina corretamente seguindo `ANDROID_SIGNING.md`.

---

## 7. Convenção de Commits para a Migração

Durante a execução deste plano no branch `main` (ou via PRs direcionados ao `main`), utilize **Conventional Commits** com escopo `android`:

- `build(android): migra gradle para kotlin dsl e habilita jetpack compose`
- `feat(android): implementa autenticacao nativa com supabase-kt`
- `feat(android): cria tela principal do radar de editais em compose`
- `feat(android): integra fcm nativo com deep link para detalhes do edital`
- `sec(android): adiciona validacao https e sanitizacao de logs`
- `refactor(android): remove webview legada e pontes javascriptinterface`
- `test(android): adiciona testes unitarios e de ui para fluxo de editais`
