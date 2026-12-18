package br.com.editalradar.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class NativeOfficialSourcePolicyTest {
    @Test
    fun acceptsOfficialGovernmentAndApprovedExamBoardHosts() {
        assertEquals(
            "https://www.gov.br/concursos",
            NativeOfficialSourcePolicy.trustedHttpsUrl("https://www.gov.br/concursos"),
        )
        assertEquals(
            "https://inscricoes.cebraspe.org.br/edital",
            NativeOfficialSourcePolicy.trustedHttpsUrl("https://inscricoes.cebraspe.org.br/edital"),
        )
        assertEquals(
            "https://conhecimento.fgv.br/concursos",
            NativeOfficialSourcePolicy.trustedHttpsUrl("https://conhecimento.fgv.br/concursos"),
        )
    }

    @Test
    fun acceptsSubdomainsOfApprovedExamBoards() {
        assertEquals(
            "https://inscricoes.cebraspe.org.br/edital",
            NativeOfficialSourcePolicy.trustedHttpsUrl("https://inscricoes.cebraspe.org.br/edital"),
        )
        assertEquals(
            "https://concursos.fgv.br/edital",
            NativeOfficialSourcePolicy.trustedHttpsUrl("https://concursos.fgv.br/edital"),
        )
    }

    @Test
    fun rejectsLookalikeHostsThatOnlyContainAnApprovedDomainAsText() {
        listOf(
            "https://evilcebraspe.org.br/edital",
            "https://cebraspe.org.br.attacker.example/edital",
            "https://cebraspe.org.br@attacker.example/edital",
            "https://evil.fgv.br.attacker.example/edital",
            "https://vunesp.com.br.attacker.example/edital",
            "https://concursosfcc.com.br.attacker.example/edital",
        ).forEach { url ->
            assertNull("Lookalike host must be rejected: $url", NativeOfficialSourcePolicy.trustedHttpsUrl(url))
        }
    }

    @Test
    fun rejectsUntrustedSchemesHostsPortsAndUserInfo() {
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl("http://www.gov.br/concursos"))
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl("javascript:alert(1)"))
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl("https://gov.br.attacker.example/edital"))
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl("https://www..gov.br/edital"))
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl("https://www.gov.br.attacker.example/edital"))
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl("https://www.gov.br@attacker.example/edital"))
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl("https://www.gov.br:444/edital"))
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl("file:///etc/passwd"))
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl("https://attacker.example/edital"))
    }

    @Test
    fun rejectsEmptyAndOversizedUrls() {
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl(null))
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl(" "))
        assertNull(NativeOfficialSourcePolicy.trustedHttpsUrl("https://www.gov.br/" + "a".repeat(600)))
    }
}
