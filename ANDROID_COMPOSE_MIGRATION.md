# Migração completa do EditalRadar Android para Kotlin + Jetpack Compose

> Objetivo: substituir progressivamente a experiência Android baseada no PWA/WebView por uma aplicação nativa Kotlin + Jetpack Compose, com paridade funcional verificável e sem regressões.
>
> Este é o inventário mestre. Um checkbox só pode ser concluído com evidência em código, testes e CI. Implementações parciais permanecem abertas.

## 1. Resultado esperado e limites

O aplicativo Android deverá cobrir as jornadas de usuário final: descobrir concursos, pesquisar e filtrar, consultar detalhes e fontes, comparar oportunidades, acompanhar favoritos e notificações, organizar estudos, resolver questões, utilizar tutor/IA de aprendizagem, assistir aulas, gerenciar conta e preferências e operar com resiliência offline.

A migração não autoriza:
- Alterar regras de negócio ou contratos PWA/Supabase apenas para facilitar o Android.
- Enfraquecer validação de fontes oficiais, HTTPS, hashes, nota mínima 90/100, CC BY-SA ou a Política de Transcrição Fiel do PDF Oficial.
- Alterar migrations existentes, RLS, payloads de Edge Functions ou contratos públicos sem mudança separada e justificada.
- Introduzir dependências ou elevar versões de build sem auditoria de compatibilidade.
- Remover WebView antes da paridade comprovada.
- Portar o painel administrativo integralmente para Android sem decisão explícita de produto. Administração permanece no PWA por padrão.

### Definição de 100% Compose

- Toda tela e fluxo interno incluído no escopo é renderizado e navegado por Compose.
- Nenhuma operação depende de WebView, JavascriptInterface, eventos JavaScript ou repositório que delegue para WebView.
- Componentes especializados de plataforma (Custom Tabs, seletor de arquivos, player nativo e notificações) podem usar APIs Android. Conteúdo externo oficial ou vídeos podem abrir em navegador/player apropriado, sob política de segurança.
- O app permanece compilável, assinável, atualizável e compatível com a versão mínima suportada durante todas as etapas.

## 2. Inventário funcional e decisão de escopo

Inventário inicial baseado nas funcionalidades documentadas no README e nos módulos encontrados em src/, public/ e android/. Reavaliar sempre que o PWA ganhar uma funcionalidade de usuário final.

| Domínio             | Funcionalidades a cobrir                                                                    | Destino                        |
| ------------------- | ------------------------------------------------------------------------------------------- | ------------------------------ |
| Radar/catálogo      | catálogo, busca, filtros, ordenação, status, paginação, atualização e estados vazios        | Compose                        |
| Detalhes            | órgão, banca, cargos, vagas, remuneração, inscrições, cronograma, situação, fontes e anexos | Compose                        |
| Fontes oficiais     | HTTPS/domínio, proveniência, integridade/hash, atribuição/licença e abertura de PDF/página  | Compose + Custom Tabs/PDF      |
| Comparador          | selecionar até três oportunidades e comparar campos equivalentes                            | Compose                        |
| Favoritos           | adicionar/remover, listar, sincronizar por conta e operar offline com estado explícito      | Compose                        |
| Notificações        | central, histórico, não lidas, leitura, limpeza, preferências, permissões e deep links      | Compose + FCM                  |
| Conta               | cadastro, login, OAuth Google, sessão, logout, recuperação se suportada e sincronização     | Compose                        |
| Planejamento        | plano semanal, carga horária, dias, sessões, conclusão e foco no concurso                   | Compose                        |
| Questões/simulados  | banco autoral, disciplinas, seleção, resolução, correção, explicações, progresso e retomada | Compose                        |
| Tutor/Radar AI      | contexto de estudo, explicações, recomendações adaptativas e recuperação de aprendizagem    | Compose + contratos existentes |
| Videoaulas          | catálogo, reprodução, retomada, acessibilidade e indisponibilidade                          | Compose + player               |
| Perfil/preferências | tema, notificações, conta, cache e sincronização suportados                                 | Compose                        |
| Atualização         | verificação, download, progresso, falha, instalação e assinatura                            | APIs Android + Compose         |
| Administração       | importação oficial, revisão, gestão, relatórios e operações privilegiadas                   | PWA por padrão                 |

Não inferir disponibilidade de recuperação de senha, edição de perfil, exportações ou ações sem contrato funcional no produto/backend. Não criar botões que simulem sucesso.

## 3. Arquitetura e contratos

### 3.1 Organização

Organizar por feature e responsabilidade, respeitando a estrutura real e evitando migração cosmética:
- app/core: inicialização, navegação, tema, componentes compartilhados, segurança, rede e plataforma.
- domain: modelos puros, regras, interfaces de repositório e casos de uso.
- data: DTOs, fontes remotas/locais, mapeadores e repositórios.
- feature: auth, radar, detalhes, comparador, favoritos, notificações, estudos, questões, tutor, vídeo e perfil.
- testing: fixtures, fakes, testes unitários, instrumentados e Compose UI.

Usar MVVM/UDF: estado imutável, eventos explícitos, ViewModels com escopo correto e regras fora dos composables. Não introduzir Hilt, Room, Navigation type-safe, WorkManager ou outras bibliotecas apenas por constarem em propostas arquiteturais: conferir primeiro o catálogo Gradle e a stack aprovada.

### 3.2 Contratos de dados

- Consumir os mesmos schemas, views, RPCs e Edge Functions do PWA.
- Respeitar RLS e identidade autenticada; nunca embutir service-role ou segredo privilegiado.
- Mapear DTOs para domínio; tratar campos opcionais, registros preliminares e dados incompletos sem inventar valores.
- Diferenciar erro de rede, não autenticado, sem permissão, não encontrado, limite/indisponibilidade e resposta vazia.
- Preservar semântica de filtros e paginação; evitar listas ilimitadas.
- Escritas só exibem sucesso após confirmação. Offline deve indicar estado pendente e política de sincronização.
- Não alterar migrations existentes. Necessidade de novo contrato exige mudança isolada com RLS/testes.

### 3.3 Segurança e privacidade

- HTTPS obrigatório; validar esquema, host, porta, userinfo e destino em cada fluxo externo. Reutilizar a política oficial existente e evitar validador duplicado ou mais permissivo.
- Preservar usesCleartextTraffic=false e validação de certificados.
- OAuth com PKCE, callback nativo separado do legado e validação de action/esquema/host/caminho/estado.
- Sessão protegida pelo Android Keystore, renovação/logout corretos e isolamento por usuário.
- SafeLogger em logs; nunca registrar tokens, e-mails, credenciais, PII, URLs com parâmetros sensíveis ou payloads privados.
- Não persistir segredos em DataStore/Room/logs; minimizar dados locais e definir retenção.
- Intents, deep links, PendingIntents e notificações validam IDs/destinos e não confiam em extras externos.
- Enquanto existir, WebView permanece restrita: sem cleartext, acesso desnecessário a arquivos/conteúdo, navegação externa não validada ou bridge sem validação de origem.

## 4. Baseline e estado conhecido

Baseline registrada: minSdk 24, targetSdk 36, compileSdk 36, Kotlin 2.4.21, AGP 8.13.2 e JVM 17. Reconfirmar no Gradle antes de qualquer mudança; este documento não autoriza atualizar versões.

Estado observado:
- Compose, Material 3, tema e Edge-to-Edge habilitados.
- MainActivity ainda mantém WebView como parte central/fallback.
- Existem superfícies Compose de dashboard, catálogo, conta/autenticação, questões e videoaulas.
- Parte dos repositórios de estudo ainda usa adaptadores WebView.
- Supabase-kt e armazenamento/restauração de sessão criptografada implementados.
- Login/cadastro por e-mail e OAuth Google PKCE possuem código nativo, mas a jornada completa contra backend, callback e restauração ainda requer validação integrada.
- SafeLogger implementado e auditoria global de logs Kotlin registrada.
- Serviço FCM e permissão Android 13+ já existem; registro nativo, preferências e roteamento completos ainda precisam ser verificados.
- Política de fonte oficial e HTTPS já existe; não criar allowlist divergente.

## 5. Roadmap por módulos

### Módulo 0 — Fundação, navegação e design system

- [x] Gradle Kotlin DSL, catálogo de versões e plugin Compose configurados.
- [x] Compose habilitado no build.
- [x] MainActivity com Edge-to-Edge e tema Material 3, mantendo fallback legado durante a transição.
- [x] Configurações de assinatura preservadas conforme ANDROID_SIGNING.md.
- [ ] Definir navegação Compose central, rotas estáveis, argumentos validados e deep links.
- [ ] Definir estado global mínimo para sessão, conectividade e preferências.
- [ ] Consolidar scaffold, navegação, toolbar, cards, chips, campos, diálogos, snackbars e indicadores.
- [ ] Definir tokens de cor, tipografia, espaçamento, formas e elevação para claro/escuro.
- [ ] Implementar estados compartilhados de loading, conteúdo, vazio, erro, offline e retry.
- [ ] Validar edge-to-edge, barras do sistema, teclado/IME, recortes, gestos e orientação.
- [ ] Validar Back/Predictive Back em rotas, diálogos, player e retorno de intents.
- [ ] Restaurar rota/estado após rotação e recriação da Activity.

### Módulo 1 — Identidade, autenticação e sessão

- [x] Cliente Supabase-kt configurado com URL HTTPS e chave anon via BuildConfig.
- [x] Armazenamento isolado de sessão AES-256-GCM com chave não exportável no Android Keystore.
- [x] Integração com SessionManager para carregar, restaurar, persistir, renovar e encerrar sessão.
- [x] Gateway Auth-kt de cadastro/login/logout por e-mail e senha com validação local.
- [ ] Conectar e validar ações nas telas Compose com estados de envio, sucesso, erro e bloqueio de submissão duplicada.
- [ ] Validar cadastro real, confirmação de e-mail quando habilitada e transição de sessão.
- [ ] Validar login real, credenciais inválidas, conta inexistente, rede indisponível e rate limiting.
- [ ] Validar OAuth Google PKCE ponta a ponta: início, navegador, callback, estado/nonce, troca de código e retorno à rota correta.
- [ ] Validar restauração de sessão após encerramento do processo e reinicialização.
- [ ] Implementar recuperação/redefinição de senha somente conforme fluxo já suportado.
- [ ] Implementar logout, limpeza de estado privado e comportamento em falha de revogação remota.
- [ ] Isolar cache, favoritos, estudos e notificações entre contas.
- [ ] Preservar callback legado auth-callback até a migração completa; remover bridge de sessão só após paridade.
- [ ] Documentar estados: inicializando, anônimo, autenticado, expirado, renovando e erro.

### Módulo 2 — Radar e catálogo

- [ ] Mapear campos, filtros, ordenação, paginação e regras de status do PWA/Supabase.
- [ ] Criar modelos, DTOs, mapeadores, repositório e casos de uso sem dependência WebView.
- [ ] Criar ViewModel com estado imutável e eventos de busca, filtros, refresh e paginação.
- [ ] Implementar lista Compose eficiente com chaves estáveis e carregamento incremental.
- [ ] Implementar busca por cargo, órgão, ato e escolaridade conforme suporte existente.
- [ ] Implementar filtros combináveis por localidade/estado, esfera, escolaridade e situação conforme filtros reais.
- [ ] Implementar ordenação equivalente ao PWA e indicação dos filtros ativos.
- [ ] Implementar debounce/cancelamento e impedir respostas antigas de sobrescrever consultas recentes.
- [ ] Implementar refresh, paginação, retry e proteção contra chamadas concorrentes.
- [ ] Identificar registros preliminares; não somar vagas não confirmadas nem apresentar estimativas como fatos.
- [ ] Implementar estados loading, atualização, vazio, nenhum resultado, erro, offline e fim da lista.
- [ ] Implementar acessibilidade e restauração dos filtros após navegação.
- [ ] Testar filtros combinados, ordenação, paginação, debounce, cancelamento, erro e vazio.
- [ ] Remover chamadas de catálogo via bridge/WebView ao concluir o módulo.

### Módulo 3 — Detalhes, fontes oficiais e documentos

- [ ] Mapear campos e contratos disponíveis; não inventar dados ausentes.
- [ ] Implementar rota de detalhe por ID validado e estado not-found.
- [ ] Exibir órgão, banca, cargos, vagas imediatas/cadastro reserva, remuneração, escolaridade, inscrições e cronograma quando disponíveis.
- [ ] Exibir status, datas, fonte e atualização; sinalizar informação preliminar ou a confirmar.
- [ ] Exibir proveniência/histórico disponível sem promover fonte secundária a oficial.
- [ ] Exibir transcrições fiéis, hash e atribuição CC BY-SA quando aplicável.
- [ ] Preservar a Política de Transcrição Fiel do PDF Oficial.
- [ ] Abrir página/PDF por Custom Tabs ou visualizador aprovado após validar HTTPS e domínio.
- [ ] Tratar ausência de app para PDF, download interrompido, arquivo inválido e falha de rede.
- [ ] Compartilhar somente URLs oficiais validadas, sem dados privados.
- [ ] Testar mapeamento, campos ausentes, origem não confiável, HTTP, hash/proveniência e deep link.
- [ ] Remover dependência WebView para obter/apresentar detalhes.

### Módulo 4 — Comparador

- [ ] Mapear regras e campos do comparador PWA.
- [ ] Permitir selecionar até três concursos com limite e feedback.
- [ ] Comparar órgão, banca, vagas, remuneração, escolaridade, inscrições, situação e cronograma quando disponíveis.
- [ ] Distinguir não informado, zero, preliminar e não aplicável.
- [ ] Permitir remover/substituir itens e voltar ao Radar preservando filtros.
- [ ] Garantir uso em telas pequenas e acessibilidade da comparação.
- [ ] Restaurar comparação sem misturar dados de contas.
- [ ] Testar limite, campos ausentes, duplicidade, rotação e acessibilidade.
- [ ] Remover dependência de comparação via PWA/WebView.

### Módulo 5 — Favoritos e filtros salvos

- [ ] Mapear contratos de favoritos/filtros sincronizados e respeitar RLS.
- [ ] Criar repositório e casos de uso para adicionar/remover/listar favoritos.
- [ ] Implementar estado de favorito nos cards e detalhes com feedback de falha.
- [ ] Implementar tela de favoritos com loading, vazio, erro e retry.
- [ ] Sincronizar usuário autenticado e preservar comportamento de visitante conforme contrato.
- [ ] Isolar dados por usuário e reconciliar estado ao trocar de conta.
- [ ] Definir comportamento offline e conflitos local/remoto.
- [ ] Implementar filtros salvos somente se houver contrato correspondente.
- [ ] Testar identidade/RLS, deduplicação, falha de sincronização e troca de conta.
- [ ] Eliminar bridge de favoritos/filtros após paridade.

### Módulo 6 — Notificações e FCM

- [ ] Inventariar eventos, payloads e contratos atuais; preservar compatibilidade do backend.
- [ ] Desacoplar FirebaseMessagingService em serviços/repositórios Kotlin.
- [ ] Criar/validar canais de novos editais, retificações/resultados e lembretes.
- [ ] Registrar/atualizar/remover token FCM pelo usuário autenticado e contrato existente.
- [ ] Tratar rotação de token e reinstalação sem duplicidade.
- [ ] Solicitar POST_NOTIFICATIONS em Android 13+ no contexto apropriado.
- [ ] Tratar permissão negada/revogada sem bloquear o app.
- [ ] Implementar central Compose com histórico, não lidas, leitura, marcar todas e limpar conforme contratos.
- [ ] Implementar deep link validado para detalhe e fallback para edital inexistente.
- [ ] Validar PendingIntent e extras recebidos.
- [ ] Tratar foreground/background/terminated e duplicidade de entrega.
- [ ] Testar permissão, token refresh, usuário anônimo/autenticado, deep link e payload inválido.
- [ ] Remover AndroidBridge.saveFcmToken e bridges de notificação após paridade.

### Módulo 7 — Planejador e rotina de estudos

- [ ] Inventariar regras de plano semanal, carga horária, dias, concurso em foco e sessões.
- [ ] Mapear persistência local e sincronização por conta.
- [ ] Implementar criação/edição do plano com validação.
- [ ] Exibir agenda semanal e sessões por dia em Compose.
- [ ] Permitir marcar/desmarcar sessões e refletir progresso sem duplicidade.
- [ ] Permitir selecionar/trocar concurso em foco conforme regras atuais.
- [ ] Separar planos por conta/dispositivo e evitar vazamento no logout.
- [ ] Implementar recuperação de falha e reconciliação offline.
- [ ] Tratar fuso horário, mudança de dia e sessões vencidas.
- [ ] Testar distribuição, persistência, concorrência, troca de conta e restauração.
- [ ] Remover bridges WebView do planejamento.

### Módulo 8 — Questões, simulador e desempenho

- [ ] Inventariar banco autoral, disciplinas, estilos de banca, filtros, seleção e métricas.
- [ ] Preservar distinção visual e de dados entre questões autorais e oficiais.
- [ ] Consumir questões oficiais somente por contratos autorizados e preservar proveniência/direitos.
- [ ] Implementar catálogo de disciplinas/questões e filtros equivalentes.
- [ ] Implementar resolução com enunciado, alternativas, seleção, navegação e confirmação.
- [ ] Implementar correção/explicação sem revelar resposta antecipadamente.
- [ ] Persistir respostas, progresso e retomada sem submissões duplicadas.
- [ ] Implementar simulados, se suportados, com tempo, navegação, finalização e resultado equivalentes.
- [ ] Exibir métricas e progresso com estados vazios/dados insuficientes.
- [ ] Implementar reporte de problema somente se o fluxo público existir.
- [ ] Tratar conteúdo visual e acessibilidade sem perda de informação.
- [ ] Testar seleção, correção, pontuação, retomada, offline e integridade.
- [ ] Remover WebViewStudyQuestionRepository e delegações WebView após substituição.

### Módulo 9 — Tutor e inteligência de aprendizagem

- [ ] Mapear TutorPanel e Radar AI disponíveis ao usuário; separar ferramentas administrativas/benchmark.
- [ ] Identificar contratos backend/Edge Functions, autenticação, limites e modelo aprovado.
- [ ] Implementar entrada do tutor e contexto explícito de questão/disciplina/concurso/tópico.
- [ ] Apresentar respostas com loading, cancelamento, erro, timeout e retry seguro.
- [ ] Exibir recomendações adaptativas somente com dados suficientes.
- [ ] Integrar recuperação de aprendizagem, domínio de tópicos e recomendações conforme contratos.
- [ ] Preservar contexto sem armazenar tokens ou dados sensíveis no histórico.
- [ ] Evitar chamadas duplicadas, contexto privado indevido e alegações de fontes não consultadas.
- [ ] Preservar gemini-3.1-flash-lite e restrições de custo; sem fallback pago.
- [ ] Testar timeout, indisponibilidade, resposta vazia, contexto insuficiente e autenticação.
- [ ] Remover dependência de TutorPanel/WebView para fluxos migrados.

### Módulo 10 — Videoaulas e player

- [ ] Mapear catálogo, fontes remotas, filtros, metadados e contratos.
- [ ] Implementar listagem e estados loading/vazio/erro.
- [ ] Implementar reprodução usando player e política de navegação aprovados.
- [ ] Preservar validação de host e política de embed YouTube.
- [ ] Tratar orientação, fullscreen, áudio, pausa, retorno, interrupções e lifecycle.
- [ ] Preservar posição/progresso somente quando fonte e contrato permitirem.
- [ ] Implementar controles acessíveis e legendas quando disponíveis.
- [ ] Testar lifecycle, Back, rotação, links maliciosos e indisponibilidade.
- [ ] Eliminar repositórios de videoaulas que delegam à WebView.

### Módulo 11 — Perfil, preferências e aparência

- [ ] Inventariar campos e operações de perfil realmente suportados.
- [ ] Exibir conta/sessão sem expor identificadores ou tokens.
- [ ] Implementar tema claro/escuro/sistema conforme produto.
- [ ] Persistir preferências não sensíveis por dispositivo/conta conforme semântica atual.
- [ ] Integrar preferências de notificação e permissões do sistema sem confundi-las.
- [ ] Implementar limpeza de cache/dados locais com confirmação e escopo explícito.
- [ ] Implementar sobre/versão/licenças e links legais.
- [ ] Testar troca de conta, restauração, tema e preferências ausentes.
- [ ] Não simular operações de perfil não suportadas pelo backend.

### Módulo 12 — Offline, cache e sincronização

- [ ] Inventariar dados armazenáveis e classificação de privacidade.
- [ ] Definir fonte de verdade e expiração por tipo de dado.
- [ ] Adotar Room somente após validar dependências/schema; evitar cache indiscriminado de dados privados.
- [ ] Usar DataStore para preferências simples e não sensíveis.
- [ ] Implementar cache de catálogo/detalhes públicos com timestamp e indicação de desatualização.
- [ ] Cachear questões/conteúdo somente quando direitos, tamanho e política permitirem.
- [ ] Implementar outbox para operações offline sincronizáveis com segurança.
- [ ] Implementar idempotência, retry com backoff e resolução de conflitos.
- [ ] Isolar cache/outbox por usuário e limpar/bloquear dados privados em troca/logout.
- [ ] Definir limites, limpeza de cache expirado e pouco espaço.
- [ ] Exibir status offline, última sincronização e ações indisponíveis.
- [ ] Testar perda/retorno de rede, processo encerrado, duplicidade e conflito.
- [ ] Não apresentar escrita local como confirmação remota.

### Módulo 13 — Atualização e distribuição

- [ ] Inventariar fluxo atual, origem de artefatos, assinatura e permissões.
- [ ] Implementar UI Compose para verificar versão, disponibilidade, progresso e erro.
- [ ] Preservar HTTPS, origem e integridade antes da instalação.
- [ ] Tratar permissões de instalação conforme Android.
- [ ] Tratar download interrompido, pouco espaço, arquivo inválido e assinatura incompatível.
- [ ] Validar receiver/PendingIntent, lifecycle e notificação de conclusão.
- [ ] Preservar ANDROID_SIGNING.md, segredos e workflows de release.
- [ ] Testar atualização sem perda de sessão/favoritos/dados.
- [ ] Remover permissões do Manifest somente após comprovar que não são usadas.

### Módulo 14 — Qualidade transversal, acessibilidade e observabilidade

- [ ] Cobrir ViewModels/casos de uso/repositórios com Loading, Success, Empty, Error, timeout e cancelamento.
- [ ] Cobrir jornadas com Compose UI tests e semântica estável.
- [ ] Cobrir navegação, deep links, Back/Predictive Back e restauração.
- [ ] Cobrir rotação, recriação, morte de processo e retorno do background.
- [ ] Cobrir offline, rede lenta, respostas vazias e falhas backend.
- [ ] Cobrir URL, OAuth, sessão, intents, notificações e logs.
- [ ] Garantir TalkBack, foco, rótulos, estados selecionados, erros anunciados e alvos de toque >=48dp.
- [ ] Garantir contraste WCAG AA, escala de fonte e telas pequenas/grandes.
- [ ] Garantir loading não bloqueante e erros recuperáveis.
- [ ] Medir startup, jank/scroll, recomposições, memória e tamanho APK/AAB.
- [ ] Evitar IO/rede na Main thread e cancelar jobs/listeners no lifecycle.
- [x] SafeLogger implementado e auditoria de logs Kotlin registrada; manter regressão contra logs diretos.
- [ ] Revisar eventos analíticos para minimização e ausência de PII.
- [ ] Executar lint, testes unitários/instrumentados disponíveis e builds debug/release no CI.

### Módulo 15 — Paridade, remoção da WebView e rollout

- [ ] Manter matriz de paridade PWA x Compose por jornada, com evidência e teste.
- [ ] Confirmar todas as funcionalidades de usuário final do inventário concluídas ou justificadas.
- [ ] Confirmar que telas internas são Compose e nenhuma operação depende de bridge/WebView.
- [ ] Auditar addJavascriptInterface, evaluateJavascript, mensagens JS, WebView repositories e URLs internas.
- [ ] Migrar deep links, OAuth, notificações e atualização para rotas/serviços nativos.
- [ ] Remover WebView, WebViewClient, WebChromeClient, bridges e adaptadores somente após gates.
- [ ] Remover assets/dependências web apenas se nenhum fluxo os utilizar.
- [ ] Remover permissões/regras ProGuard somente após análise e testes.
- [ ] Validar Manifest final: cleartext desabilitado, exported explícito e permissões mínimas.
- [ ] Executar smoke tests em API mínima e versão atual via CI/emulador.
- [ ] Gerar e validar AAB/APK release assinado; publicação exige autorização.
- [ ] Fazer rollout gradual, monitorar crashes/ANRs e manter rollback.
- [ ] Atualizar README, documentação Android e changelog com progresso real.

## 6. Gates obrigatórios para concluir módulos

Cada módulo só pode ser concluído quando houver evidência de todos os gates aplicáveis:

1. Paridade de comportamento e regras com PWA ou diferença formalmente justificada.
2. Independência de WebView/bridge.
3. Contratos, mapeamento, RLS, campos ausentes e erros tratados.
4. Loading, vazio, erro, offline, retry, acessibilidade e feedback honesto.
5. Rotação, recriação, Back, background e cancelamento tratados.
6. Segurança de entradas, URLs, sessão, logs e privacidade revisadas.
7. Testes unitários e UI/instrumentados pertinentes executados.
8. Lint, build e workflows relevantes aprovados.
9. Changelog e documentação atualizados com evidência.

Não marcar módulo inteiro se subfluxos relevantes estiverem pendentes. CI verde não prova jornada real de backend/OAuth se o teste não a exercita.

## 7. Gates globais para remoção da WebView

- [ ] Inventário de bridges e consumidores atualizado, sem chamadas não mapeadas.
- [ ] Auth/OAuth, catálogo, busca/filtros, detalhes, comparador, favoritos, estudos, questões, tutor, vídeo, notificações, PDFs, atualização e deep links funcionam sem WebView.
- [ ] Nenhuma tela Compose usa repositório/adaptador que encaminha operações à WebView.
- [ ] Nenhum fluxo depende de sessão compartilhada por JavaScript.
- [ ] Testes cobrem rotação, morte de processo, background, perda de rede e restauração.
- [ ] Testes de segurança cobrem URLs, intents, OAuth, notificações e logs.
- [ ] CI debug/release, lint e testes instrumentados aprovados.
- [ ] Artefato release assinado validado e rollback documentado.
- [ ] Permissões, exported, receivers, providers e regras de rede revisados.

## 8. Governança da execução

- Executar um item atômico por rodada, priorizando o primeiro bloqueador pendente de uma jornada Compose.
- Antes de cada mudança, ler arquivos Android envolvidos, este roadmap, AI_CHANGELOG.md, README.md, AGENTS.md e os 15 commits mais recentes.
- Não repetir trabalho recente; consultar diffs e CI antes de abrir PR.
- Preservar WebView como fallback até o gate de remoção.
- Toda PR deve conter checklist geral e específico conforme AGENTS.md.
- Marcar checkbox somente com evidência real. Não declarar teste físico quando só houver CI/emulador.
- Não editar migrations existentes, package.json, requirements.txt ou training/radar-ai/. Preservar regras de custo e segurança.
- Ao descobrir funcionalidade nova no PWA, adicioná-la ao inventário antes da remoção da WebView.

## 9. Próxima ordem recomendada

1. Completar e comprovar autenticação nativa (login/cadastro/OAuth/callback/restauração).
2. Migrar Radar/catálogo para repositório nativo independente da WebView.
3. Migrar detalhes/fontes oficiais e comparador.
4. Migrar favoritos e notificações.
5. Migrar estudos, questões, tutor e videoaulas.
6. Completar offline, perfil e atualização.
7. Executar gates globais, remover WebView e validar release.

A ordem só muda diante de dependência técnica comprovada; registrar justificativa no changelog/PR.

## 10. Convenção de commits

- feat(android): implementa jornada nativa de feature em Compose
- fix(android): corrige fluxo nativo
- test(android): cobre paridade de feature
- sec(android): reforça controle de segurança
- refactor(android): remove dependência WebView de feature
- docs(android): atualiza roadmap de migração Compose
