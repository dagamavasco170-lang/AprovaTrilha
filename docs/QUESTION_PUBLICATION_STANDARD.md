# Padrão operacional de aprovação e publicação de questões

**Versão:** 1.0  
**Atualizado em:** 20/12/2026  
**Escopo principal:** questões provenientes de provas oficiais (`origin=exam_import`)

## 1. Objetivo e regra central

Este documento padroniza a entrada, a conferência, a aprovação, a publicação e a manutenção do acervo para evitar duplicidade e retrabalho.

> **Regra de ouro: uma questão já identificada, aprovada e publicada não volta ao início do fluxo só porque o arquivo foi reenviado ou o processo de importação foi executado novamente.** O registro publicado é a referência canônica. Só deve ser reaberto diante de uma evidência nova, específica e documentada.

Este padrão consolida o procedimento operacional. Ele não substitui as políticas técnicas de transcrição, ingestão, qualidade, direitos ou segurança listadas ao final.

## 2. Conceitos que não podem ser confundidos

| Conceito                 | Significado operacional                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Candidato/importação     | Extração ainda não liberada para estudantes. Pode estar pendente ou em quarentena.                           |
| Revisão/aprovação humana | Conferência registrada com evidências. A aprovação gera um evento auditável vinculado ao conteúdo conferido. |
| Publicação               | Questão efetivamente disponível no catálogo, com gabarito registrado e vínculo com a importação.             |
| Duplicata                | Novo candidato que corresponde a uma questão já existente. Não deve gerar uma segunda questão pública.       |
| Remediação               | Correção controlada de um item em quarentena, com snapshot do estado anterior. Não equivale a publicar.      |

**Aprovada não significa necessariamente publicada.** Na fila de exceções, a aprovação humana registra um evento imutável e vinculado a um digest do conteúdo. A publicação só deve ser considerada concluída depois da validação do servidor e da confirmação do estado publicado no catálogo. Uma mensagem no chat, uma nota de qualidade ou o clique de aprovação, isoladamente, não comprovam publicação.

## 3. Identidade e deduplicação antes de importar

A busca por uma questão existente é a primeira etapa, antes de criar ou revisar um novo registro. Pesquise o catálogo e as importações anteriores usando, em conjunto:

- banca, concurso/prova, ano, cargo e tipo/cor do caderno, quando aplicável;
- SHA-256 do PDF oficial;
- página e número original da questão;
- fingerprint do enunciado e das alternativas;
- ID da questão publicada e ID da importação, quando já existirem.

O fingerprint normalizado ajuda a localizar conteúdo igual, mas **não substitui** o hash do documento, a página, o número, a proveniência ou a conferência visual. Uma coincidência isolada é indício de duplicidade, não prova suficiente para mesclar registros.

### Decisão obrigatória ao encontrar correspondência

| Resultado da busca                                                             | Conduta                                                                                                                                           |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mesmo PDF (mesmo SHA-256), página, número e fingerprint; registro já publicado | Não criar, reimportar, reaprovar nem editar. Reutilizar o ID canônico e encerrar o processamento desse item.                                      |
| Mesmo PDF, página e número; importação ainda pendente                          | Continuar a análise no registro existente. Não criar outra importação.                                                                            |
| Mesmo PDF, página e número; item em quarentena                                 | Continuar a recuperação/remediação no registro existente, preservando seu histórico.                                                              |
| Mesmo concurso e fingerprint, mas PDF, página ou proveniência diferentes       | Tratar como possível duplicata ou nova ocorrência. Comparar as fontes e registrar a decisão; não mesclar nem sobrescrever automaticamente.        |
| Mesma identidade documental, mas fingerprint/conteúdo divergente               | Interromper a publicação do item e reconciliar a divergência com o PDF e o gabarito oficiais. Não substituir o conteúdo anterior silenciosamente. |
| Nenhuma correspondência confiável                                              | Criar um único candidato e seguir o fluxo normal.                                                                                                 |

O banco já possui restrições de unicidade para a identidade documental (hash do PDF + página + número) e para fingerprints de questões importadas. Essas restrições são uma última barreira contra duplicatas; não substituem a busca prévia nem autorizam contornar conflitos alterando texto, hash ou metadados.

Quando uma nova importação colidir com uma questão já existente, registre a referência ao registro canônico sempre que o fluxo permitir e mantenha a importação duplicada identificada. Nunca apague a questão original para fazer a nova importação passar.

## 4. Fluxo padrão de primeira publicação

### Etapa A — Identificar a fonte uma vez

1. Obter o caderno e o gabarito no endereço oficial da banca ou do órgão.
2. Registrar a identificação da prova, URL, hashes SHA-256, ano, banca, cargo, tipo/cor do caderno e demais metadados disponíveis.
3. Verificar a base de reutilização no nível da fonte. Não repetir a mesma avaliação de fonte para cada questão do mesmo caderno quando o fundamento e as condições forem os mesmos.
4. Conferir separadamente imagens, charges, tabelas, mapas, textos ou anexos de terceiros quando fizerem parte do item.
5. Preservar atribuição, licença e condições de compartilhamento aplicáveis. Em conteúdo CC BY-SA, manter a atribuição e as condições de compartilhamento pela mesma licença.

### Etapa B — Validar cada questão

Antes de liberar um item, confirmar:

- enunciado completo e fiel ao PDF, sem paráfrase, correção editorial ou preenchimento por inferência;
- todas as alternativas, identificadores, ordem, pontuação, acentos e símbolos;
- imagens, tabelas, fórmulas ou outros elementos visuais necessários;
- página e número original, vínculo com o caderno correto e ausência de duplicidade;
- gabarito definitivo da versão/cor correta, incluindo retificações e anulações;
- origem, hashes e evidências arquivadas, com rastreabilidade suficiente;
- fundamento de reutilização aprovado para a fonte e eventuais restrições específicas.

O score de OCR, IA ou qualidade é apenas um sinal auxiliar. Quando um fluxo estabelecer nota mínima, respeite o limite específico desse fluxo; a rotina SQL de autopublicação exige nota 100/100, além das evidências determinísticas obrigatórias. A nota nunca substitui a fonte oficial, a integridade do conteúdo, a correspondência do gabarito ou os controles de direitos.

### Etapa C — Encaminhar pelo caminho correto

- **Elegibilidade automática confirmada explicitamente pelo worker/backend:** seguir a via automática somente quando todos os gates determinísticos do fluxo ativo forem aprovados. A ausência de alertas, isoladamente, não autoriza autopublicação.
- **Revisão/quarentena obrigatória:** quando o `qualityReview` indicar `autoPublishAllowed=false` ou `humanReviewRequired=true`, ou houver OCR incerto, conteúdo visual, gabarito conflitante, item incompleto, anulado, fonte duvidosa ou outra pendência, manter somente o item afetado em revisão. Não contornar os sinalizadores nem bloquear itens independentes que estejam íntegros.
- **Revisão humana de exceção:** abrir as páginas arquivadas do PDF e do gabarito, conferir o enunciado e cada alternativa, validar a resposta e registrar uma justificativa descritiva de pelo menos 80 caracteres. A justificativa deve dizer o que foi comparado e apontar a evidência; frases genéricas como “conferido” não bastam.

A revisão por exceção deve ser feita no registro existente. Não reimportar o caderno inteiro para resolver uma pendência isolada.

### Etapa D — Confirmar a publicação

A publicação só está concluída quando o sistema confirmar o registro da questão no catálogo, o gabarito associado, o indicador de publicação e o vínculo com a importação. Guarde como referência operacional:

- ID canônico da questão;
- ID da importação;
- banca/prova/ano, página e número original;
- SHA-256 do PDF e fingerprint;
- status final e data da publicação;
- método de liberação (automático ou revisão humana) e evento de aprovação, quando aplicável.

A gravação da questão, do gabarito e da conclusão da importação deve permanecer atômica, conforme o mecanismo de publicação existente. Não marque manualmente um item como publicado para contornar uma validação do servidor.

## 5. Regra de preservação depois da publicação

Quando uma questão já estiver publicada e uma nova rotina encontrar o mesmo conteúdo:

1. reconhecer o registro canônico pela identidade e proveniência;
2. manter o ID, a resposta, as evidências e o histórico existentes;
3. não recriar a questão nem seu gabarito;
4. não retornar o item à fila pendente ou repetir aprovação;
5. não alterar timestamps, hashes, notas ou metadados apenas para “atualizar” o registro;
6. encerrar o processamento daquele item como já existente.

Uma execução repetida deve processar somente itens novos ou exceções reais. A existência de um arquivo importado novamente não é, por si só, uma exceção.

## 6. Quando uma questão publicada pode ser reaberta

Reabrir apenas diante de evidência nova e verificável, por exemplo:

- retificação oficial do enunciado ou do gabarito;
- identificação comprovada de erro de transcrição, alternativa ou elemento visual;
- divergência entre o registro e o PDF/gabarito oficial arquivado;
- alteração comprovada da fonte ou do fundamento de reutilização;
- relato de estudante acompanhado de evidência que justifique investigação.

Procedimento:

1. identificar a questão pelo ID canônico e localizar a importação e as evidências originais;
2. registrar o motivo, a fonte nova, o trecho/página afetada e o impacto sobre a resposta;
3. comparar o estado publicado com a nova evidência e preservar o snapshot anterior;
4. limitar a análise e eventual correção à questão afetada;
5. invalidar qualquer aprovação anterior cujo conteúdo, gabarito, documento, página, fingerprint ou fundamento tenha mudado;
6. exigir nova conferência e nova aprovação para o conteúdo corrigido;
7. confirmar novamente a publicação apenas depois que o backend validar o novo conteúdo.

**Limite do fluxo atual:** a remediação administrativa existente é destinada a importações em quarentena e questões ainda não publicadas em revisão manual. Ela gera snapshot imutável, recalcula a fingerprint e devolve o item à fila para uma segunda conferência; não publica por si só. Não use esse mecanismo para editar diretamente uma questão já publicada. Quando a correção de uma questão publicada não tiver um fluxo administrativo específico disponível, registre uma tarefa técnica restrita ao ID afetado e não faça alteração direta no banco nem reimporte o lote inteiro.

## 7. Como tratar sinalizações dos estudantes

Toda sinalização deve ser relacionada ao ID da questão e classificada (gabarito incorreto, erro no enunciado, alternativa ausente, imagem ausente, conteúdo desatualizado ou outro).

- “Marcar como analisada” encerra a sinalização administrativa; não corrige nem republica a questão.
- “Descartar sinalização” significa que o relato foi considerado inválido ou não aplicável; registre a justificativa quando necessário.
- Uma sinalização só deve provocar reabertura do item quando houver evidência suficiente e verificável.
- Não reprocessar todas as questões de uma prova por causa de um relato isolado.

## 8. Separação por origem do conteúdo

- **Questões oficiais importadas (`exam_import`):** seguir este documento e as políticas de transcrição, proveniência e direitos.
- **Questões autorais/manuais:** manter identificadas como conteúdo original e seguir seu próprio fluxo de licença, fonte e publicação. Não as converter em questões oficiais.
- **Questões geradas por IA (`ai_generated`):** conforme a restrição vigente do projeto, permanecem com `published=false`. Aprovação ou score de IA não libera sua publicação. Para disponibilizar questões oficiais, usar a importação de provas e a proveniência verificável.

A aprovação descrita em `docs/chat-based-publication-approval.md` não deve ser tratada como gatilho operacional até que todo o workflow de autorização, validação de identidade, consumo único e publicação esteja implementado e homologado na branch principal.

## 9. Checklists rápidos

### Antes de criar uma importação

- [ ] Pesquisei o catálogo e as importações por hash, página, número e fingerprint.
- [ ] Confirmei que não existe registro canônico já publicado para o mesmo item.
- [ ] Validei a fonte oficial e os metadados do caderno.
- [ ] Registrei a decisão de reutilização da fonte e suas restrições.

### Antes de aprovar uma exceção

- [ ] Comparei o enunciado e todas as alternativas com o PDF oficial.
- [ ] Conferi imagens, tabelas, fórmulas e páginas arquivadas.
- [ ] Confirmei o gabarito definitivo da versão correta.
- [ ] Verifiquei hashes, página, número, fingerprint e ausência de conflito.
- [ ] Registrei justificativa específica com pelo menos 80 caracteres.
- [ ] Confirmei que a aprovação está vinculada ao conteúdo exato.

### Depois de publicar

- [ ] Confirmei `published=true` e a presença do gabarito associado.
- [ ] Registrei o ID canônico e o ID da importação.
- [ ] Confirmei o vínculo documental, hashes e status final.
- [ ] Marquei o item como concluído para que reexecuções não o revisem novamente.

### Ao encontrar uma questão já publicada

- [ ] Não criei uma nova questão nem reiniciei a aprovação.
- [ ] Comparei identidade, fingerprint e proveniência.
- [ ] Se o conteúdo for idêntico, preservei o registro e encerrei o item.
- [ ] Se houver divergência real, abri revisão somente para a questão afetada.

## 10. Documentos de referência

Este padrão deve ser aplicado em conjunto com:

- [Política de transcrição fiel de questões oficiais](QUESTION_TRANSCRIPTION_POLICY.md)
- [Importação de questões de provas oficiais](official-exam-question-import.md)
- [Política de ingestão equilibrada](balanced-question-ingestion-policy.md)
- [Quality gates da ingestão](exam-ingestion-quality-gates.md)
- [Política de confiança e integridade](official-exam-ingestion-confidence-policy.md)
- [Triagem de recuperação de questões](exam-question-recovery-triage.md)
- [Aprovação de publicação pelo ChatGPT — proposta e estado de implementação](chat-based-publication-approval.md)

Em caso de conflito, prevalecem as restrições de segurança, a política de transcrição fiel e as validações efetivamente aplicadas pelo backend. Este documento orienta a operação; não autoriza ignorar gates, alterar migrations ou executar manutenção direta no banco.
