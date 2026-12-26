package br.com.editalradar.app

import org.json.JSONObject
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeContestSharingTest {
    @Test
    fun createsEncodedDeepLinkAndIncludesOnlyVerifiedOfficialSources() {
        val detail =
            requireNotNull(
                NativeCatalogPayloadParser.parseDetail(
                    JSONObject()
                        .put("id", "rf/analista tributario")
                        .put("cargo", "Analista-Tributário")
                        .put("orgao", "Receita Federal")
                        .put("status", "Inscrições abertas")
                        .put("sourceUrl", "https://www.gov.br/receitafederal/edital")
                        .put("registrationUrl", "https://conhecimento.fgv.br/concursos/rfb26")
                        .put("salarySourceUrl", "https://attacker.example/fake"),
                ),
            )

        val message =
            buildNativeContestShareText(
                detail,
                "https://dagamavasco170-lang.github.io/editalradar/",
            )

        assertTrue(message.contains("Analista-Tributário — Receita Federal"))
        assertTrue(message.contains("Situação: Inscrições abertas"))
        assertTrue(message.contains("#concurso/rf%2Fanalista%20tributario?origem=concursos"))
        assertTrue(message.contains("https://www.gov.br/receitafederal/edital"))
        assertTrue(message.contains("https://conhecimento.fgv.br/concursos/rfb26"))
        assertFalse(message.contains("attacker.example"))
    }

    @Test
    fun identifiesPreliminaryRecordsAndRejectsNonHttpsAppUrls() {
        val detail =
            requireNotNull(
                NativeCatalogPayloadParser.parseDetail(
                    JSONObject()
                        .put("id", 42)
                        .put("cargo", "Auditor")
                        .put("orgao", "Banco Central")
                        .put("status", "Em acompanhamento")
                        .put("preliminar", true),
                ),
            )

        val message =
            buildNativeContestShareText(
                detail,
                "https://dagamavasco170-lang.github.io/editalradar/",
            )
        assertTrue(message.contains("Registro preliminar: confirme as informações na fonte oficial."))

        val invalidBaseResult =
            runCatching {
                buildNativeContestShareText(detail, "http://dagamavasco170-lang.github.io/editalradar/")
            }
        assertTrue(invalidBaseResult.exceptionOrNull() is IllegalArgumentException)
    }
}
