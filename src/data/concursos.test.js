import { describe, expect, it } from "vitest";
import { concursos, sourceUpdated } from "./concursos.js";

describe("Atualização temporal do catálogo", () => {
  it.each([
    [517, "PMPE"],
    [518, "CBMPE"],
  ])("%s (%s) não permanece aberto após o prazo de 23/11/2026", (id, sigla) => {
    const contest = concursos.find((item) => item.id === id);
    expect(contest).toBeDefined();
    expect(contest.sigla).toBe(sigla);
    expect(contest.status).toMatch(
      /inscrições encerradas em 23\/11\/2026 às 14h/i,
    );
    expect(contest.status).not.toMatch(/inscrições abertas/i);
  });

  it("mantém as 60 vagas da CGU distribuídas entre as quatro fichas estáticas", () => {
    const cgu = concursos.filter(
      (item) => item.orgao === "Controladoria-Geral da União",
    );
    expect(cgu).toHaveLength(4);
    expect(
      cgu.reduce((total, item) => total + Number(item.vagas || 0), 0),
    ).toBe(60);
  });

  it("cadastra o PSS temporário do IBGE separadamente de concurso efetivo", () => {
    const selection = concursos.find((item) => item.id === 519);
    expect(selection).toBeDefined();
    expect(selection.orgao).toBe(
      "Instituto Brasileiro de Geografia e Estatística",
    );
    expect(selection.vinculo).toMatch(
      /processo seletivo simplificado.*temporária/i,
    );
    expect(selection.estado).toBe("Alagoas");
    expect(selection.vagas).toBe(421);
    expect(selection.status).toMatch(
      /inscrições abertas até 25\/11\/2026 às 23h59/i,
    );
    expect(selection.sourceUrl).toBe(
      "https://ftp.ibge.gov.br/edital/PSS_Censo_Agro/2026_03/EDITAL_03_2026_PSS_RECENSEADOR_IBGE.pdf",
    );
    expect(selection.inscricaoUrl).toBe(
      "https://concursos.cesgranrio.org.br/portal/avaliacoes/33",
    );
    expect(selection.documentos).toHaveLength(1);
  });

  it("cadastra o concurso efetivo de São Miguel dos Milagres com a fonte oficial e a faixa contextualizada", () => {
    const contest = concursos.find((item) => item.id === 520);
    expect(contest).toBeDefined();
    expect(contest.orgao).toBe(
      "Prefeitura Municipal de São Miguel dos Milagres",
    );
    expect(contest.vinculo).toMatch(/concurso público municipal/i);
    expect(contest.area).toBe("Municipal");
    expect(contest.estado).toBe("Alagoas");
    expect(contest.localidade).toBe("São Miguel dos Milagres");
    expect(contest.nivel).toBe("Diversos níveis");
    expect(contest.vagas).toBe(232);
    expect(contest.cargo).toMatch(/82 cargos/);
    expect(contest.status).toMatch(/inscrições abertas até 23\/12\/2026/i);
    expect(contest.sourceUrl).toBe(
      "https://inbraedem.selecao.net.br/informacoes/4/",
    );
    expect(contest.inscricaoUrl).toBe(
      "https://inbraedem.selecao.net.br/area-candidato/concurso/4/inscricao",
    );
    expect(contest.documentos[0].url).toBe(
      "https://anexos-r2.selecao.net.br/uploads/875/concursos/4/anexos/77cdccb3-3cc7-45b9-8c81-c58081cbd4b2.pdf",
    );
    expect(contest.remuneracao.valor).toBe(1621);
    expect(contest.remuneracao.natureza).toContain("chegam a R$ 10.000,00");
  });

  it("mantém o CRO/PR atualizado com o edital consolidado e a primeira retificação oficial da FGV", () => {
    const contest = concursos.find((item) => item.id === 521);
    const consolidatedPdf =
      "https://conhecimento.fgv.br/sites/default/files/concursos/edital-retificado-cro-pr-1-retificacao.pdf";
    const rectificationPdf =
      "https://conhecimento.fgv.br/sites/default/files/concursos/1-retificacao_cro-pr-2026-12-08.pdf";

    expect(contest).toBeDefined();
    expect(contest.orgao).toBe("Conselho Regional de Odontologia do Paraná");
    expect(contest.vagas).toBe(12);
    expect(contest.vagasTotais).toBe(12);
    expect(contest.vagasImediatas).toBe(12);
    expect(contest.atoOficial).toMatch(/1ª retificação.*08\/12\/2026/i);
    expect(contest.status).toMatch(
      /inscrições abertas até 29\/12\/2026 às 16h.*retificado/i,
    );
    expect(contest.periodoInscricao.fim).toBe("2026-12-29");
    expect(contest.periodoInscricao.fimHoraLocal).toBe("16:00");
    expect(contest.periodoInscricao.fonteUrl).toBe(consolidatedPdf);
    expect(contest.periodoInscricao.verificadoEm).toBe("2026-12-24");
    expect(contest.sourceUrl).toBe(
      "https://conhecimento.fgv.br/concursos/cropr",
    );
    expect(contest.documentos).toHaveLength(2);
    expect(contest.documentos[0].url).toBe(consolidatedPdf);
    expect(contest.documentos[1].url).toBe(rectificationPdf);
    expect(contest.documentos[1].description).toMatch(
      /30\/11\/2026.*08\/12\/2026/,
    );
    expect(contest.remuneracao.natureza).toContain("14.318,45");
    expect(contest.remuneracao.sourceUrl).toBe(consolidatedPdf);
    expect(contest.remuneracao.verificadoEm).toBe("2026-12-24");
    expect(contest.observacao).toMatch(/CLT.*medula óssea/i);
    expect(JSON.stringify(contest)).not.toContain(
      "/concursos/edital-cro-pr.pdf",
    );
  });

  it("cadastra Custódia com vagas imediatas e cadastro reserva separados", () => {
    const contest = concursos.find((item) => item.id === 522);
    expect(contest).toBeDefined();
    expect(contest.estado).toBe("Pernambuco");
    expect(contest.vagasImediatas).toBe(384);
    expect(contest.cadastroReserva).toBe(819);
    expect(contest.vagasTotais).toBe(1203);
    expect(contest.status).toMatch(/18\/12\/2026/);
    expect(contest.documentos[0].url).toContain("/192/anexos/");
  });

  it("cadastra São Caetano com as 46 vagas do edital", () => {
    const contest = concursos.find((item) => item.id === 523);
    expect(contest).toBeDefined();
    expect(contest.estado).toBe("Pernambuco");
    expect(contest.vagas).toBe(46);
    expect(contest.cargo).toContain("Procurador");
    expect(contest.status).toMatch(/10\/12\/2026/);
    expect(contest.remuneracao.valor).toBe(2051.03);
  });

  it("cadastra IFG com distribuição por nível e diferencia vencimento básico do total", () => {
    const contest = concursos.find((item) => item.id === 524);
    expect(contest).toBeDefined();
    expect(contest.estado).toBe("Goiás");
    expect(contest.vagas).toBe(36);
    expect(contest.nivel).toBe("Médio, Técnico e Superior");
    expect(contest.status).toMatch(/23\/12\/2026/);
    expect(contest.observacao).toMatch(/14\/02\/2027/);
    expect(contest.remuneracao.natureza).toContain("R$ 2.607,70");
    expect(contest.remuneracao.natureza).toContain("R$ 5.215,39");
    expect(contest.remuneracao.observacao).toContain("R$ 10.318,93");
  });

  it("cadastra SEDUC-SP com apenas as 5.000 vagas efetivas e inscrição futura", () => {
    const contest = concursos.find((item) => item.id === 525);
    expect(contest).toBeDefined();
    expect(contest.orgao).toBe("Secretaria da Educação do Estado de São Paulo");
    expect(contest.vagas).toBe(5000);
    expect(contest.vagasTotais).toBe(5000);
    expect(contest.status).toMatch(
      /inscrições começam em 26\/11\/2026 às 16h/i,
    );
    expect(contest.sourceUrl).toBe(
      "https://conhecimento.fgv.br/concursos/concursoseducsp27",
    );
    expect(contest.documentos[0].url).toBe(
      "https://conhecimento.fgv.br/sites/default/files/concursos/edital_pefm_2027_retificado.pdf",
    );
    expect(contest.remuneracao.natureza).toContain("R$ 3.478,13");
    expect(contest.remuneracao.natureza).toContain("R$ 5.565,00");
    expect(contest.observacao).toMatch(
      /lista separada para contratação temporária/,
    );
    expect(contest.observacao).toMatch(
      /não representa vagas efetivas adicionais/,
    );
  });

  it("mantém TJPB no catálogo como inscrições encerradas e preserva benefícios separados", () => {
    const contest = concursos.find((item) => item.id === 526);
    expect(contest).toBeDefined();
    expect(contest.vagas).toBe(50);
    expect(contest.status).toMatch(/encerradas em 18\/11\/2026/);
    expect(contest.remuneracao.valor).toBe(7526.14);
    expect(contest.remuneracao.observacao).toContain("auxílio-alimentação");
    expect(contest.documentos[0].url).toContain("edital-retificado-tjpb");
  });

  it("mantém TRF5 com 11 vagas e prazo encerrado, sem inferir cadastro reserva numérico", () => {
    const contest = concursos.find((item) => item.id === 527);
    expect(contest).toBeDefined();
    expect(contest.vagas).toBe(11);
    expect(contest.status).toMatch(/encerradas em 28\/09\/2026/);
    expect(contest.remuneracao.valor).toBe(37765.55);
    expect(contest.observacao).toContain("ENAM");
    expect(contest.cadastroReserva).toBeUndefined();
  });

  it("cadastra Salvador Guarda Municipal com 50 vagas e prova futura", () => {
    const contest = concursos.find((item) => item.id === 528);
    expect(contest).toBeDefined();
    expect(contest.estado).toBe("Bahia");
    expect(contest.vagas).toBe(50);
    expect(contest.status).toMatch(/encerradas em 30\/10\/2026/);
    expect(contest.observacao).toMatch(/17\/01\/2027/);
    expect(contest.remuneracao.valor).toBe(3546.42);
    expect(contest.remuneracao.observacao).toContain("R$ 1.773,21");
  });

  it(
    "mantém a Receita Federal atualizada após a publicação do edital e abre o link oficial de inscrição",
    () => {
      const analyst = concursos.find((item) => item.id === 201);
      const auditor = concursos.find((item) => item.id === 202);
      const editalUrl =
        "https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2026/dezembro/comunicado-receita-federal-publica-edital-de-concurso-para-a-carreira-tributaria-e-aduaneira/receita_federal_concurso_edital.pdf";

      expect(analyst).toBeDefined();
      expect(auditor).toBeDefined();
      for (const contest of [analyst, auditor]) {
        expect(contest.status).toMatch(
          /inscrições abertas até 04\\/02\\/2027 às 16h/i,
        );
        expect(contest.atoOficial).toMatch(/Edital nº 1\\/2026/);
        expect(contest.sourceUrl).toContain("gov.br/receitafederal");
        expect(contest.inscricaoUrl).toBe(
          "https://conhecimento.fgv.br/concursos/rfb26",
        );
        expect(contest.periodoInscricao.inicio).toBe("2026-12-21");
        expect(contest.periodoInscricao.fim).toBe("2027-02-04");
        expect(contest.periodoInscricao.fimHoraLocal).toBe("16:00");
        expect(contest.periodoInscricao.fonteUrl).toBe(editalUrl);
        expect(contest.periodoInscricao.verificadoEm).toBe("2026-12-26");
        expect(contest.documentos).toHaveLength(1);
        expect(contest.documentos[0].url).toBe(editalUrl);
      }
      expect(analyst.vagas).toBe(116);
      expect(auditor.vagas).toBe(30);
      expect(analyst.vagas + auditor.vagas).toBe(146);
    },
  );

  it("registra a data da atualização do conjunto estático", () => {
    expect(sourceUpdated).toBe("Atualizado em 25/11/2026");
  });
});
