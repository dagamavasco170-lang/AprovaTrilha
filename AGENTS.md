# Instruções obrigatórias do repositório

## Questões oficiais — fidelidade absoluta à fonte

Antes de trabalhar em qualquer código, dado, automação, workflow, script, migration, Edge Function, serviço, agente, teste, painel ou documentação que envolva questões, leia e siga `docs/QUESTION_TRANSCRIPTION_POLICY.md`.

Regra inegociável: **transcrição fiel do PDF oficial para todo o banco de questões oficiais**. Não parafrasear, corrigir erros impressos, normalizar, completar por contexto ou alterar silenciosamente enunciados e alternativas. Conferir cada questão e todas as alternativas diretamente com o PDF oficial, inclusive visualmente quando necessário. Preservar pontuação, acentos, grafia, numeração, ordem e elementos visuais.

Se não houver fonte oficial acessível ou houver qualquer dúvida, manter em revisão manual e não publicar. OCR, parser, testes estruturais e IA são auxiliares, não prova de fidelidade. Nunca alterar gabarito sem publicação oficial identificável. A autopublicação continua ativa como padrão somente para questões cuja extração textual nativa, numeração completa, alternativas, gabarito definitivo, hashes, identificação do parser, páginas da prova e gabarito arquivadas e direitos passem por todos os gates. Hash não prova fidelidade isoladamente. Revisão humana exige evidências arquivadas e anotação descritiva de pelo menos 80 caracteres. OCR isolado, baixa confiança, elementos visuais, ausência/anulação, divergência ou incerteza encaminham o item para revisão humana; divergência global de numeração/cobertura bloqueia o caderno. Qualquer alteração de fonte ou conteúdo invalida a evidência anterior. Preserve a trilha de auditoria automática ou humana após publicar.

Questões autorais devem continuar claramente separadas de questões oficiais e nunca ser apresentadas como transcrições. Respeitar licenças e direitos autorais.

Toda mudança relacionada a questões deve adicionar/ajustar testes para impedir perda de espaços, caracteres, pontuação, alternativas, proveniência e controles de publicação.

## Governança obrigatória de Pull Requests

Toda Pull Request criada ou retomada neste repositório DEVE conter checklists explícitos em sua descrição. Esta regra é permanente e se aplica a todas as camadas, tipos de mudança, autores e automações; não depende de instruções repetidas em conversas.

### Checklist mínimo obrigatório

A descrição de cada PR deve incluir os itens abaixo, adaptados ao escopo real:

- [ ] **Implementação:** escopo e alterações concluídos.
- [ ] **Compatibilidade:** contratos, funcionalidades existentes e regras de negócio preservados.
- [ ] **Testes:** testes automatizados relevantes executados; informar os comandos e resultados.
- [ ] **Qualidade:** lint, formatação e análise estática aprovados, quando aplicáveis.
- [ ] **Segurança:** verificações de segurança pertinentes concluídas.
- [ ] **CI:** workflows e verificações obrigatórias aprovados.
- [ ] **Revisão:** diff revisado e sem pendências conhecidas.
- [ ] **Documentação:** changelog e documentação pertinente atualizados.
- [ ] **Merge:** integração na branch de destino confirmada.

### Regras de preenchimento

1. Criar a PR já com o checklist completo em sua descrição; nunca deixar para adicioná-lo depois.
1. Ao retomar uma PR existente para alterações relevantes, atualizar sua descrição e incluir o checklist mínimo e os itens específicos da mudança.
1. Acrescentar itens específicos da camada e do risco: por exemplo, migrações e RLS no Supabase; lifecycle, permissões e testes instrumentados no Android; acessibilidade, offline e testes de interface no frontend; proveniência e fidelidade à fonte em questões; cobertura e determinismo em automações.
1. Marcar um item como `[x]` somente quando houver evidência verificável. Itens não executados, bloqueados ou sem evidência permanecem `[ ]`; nunca declarar sucesso antecipadamente.
1. O item **Merge** permanece `[ ]` até que a integração na branch de destino esteja confirmada. Após o merge, registrar o resultado real e o commit de integração na descrição.
1. Não remover itens aplicáveis para fazer a PR parecer concluída. Explicar explicitamente itens não aplicáveis ou bloqueados.
1. Antes de concluir ou integrar uma PR, conferir se a descrição reflete o estado final real de implementação, testes, CI, revisão e documentação.

A ausência desses checklists é uma pendência de governança: corrigir a descrição antes de considerar a PR pronta para merge.

