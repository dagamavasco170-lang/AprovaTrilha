package br.com.editalradar.app

import java.net.URI
import java.net.URLEncoder

internal fun buildNativeContestShareText(
    detail: NativeContestDetail,
    appBaseUrl: String,
): String {
    val normalizedBaseUrl = appBaseUrl.trim()
    val parsedBaseUrl = runCatching { URI(normalizedBaseUrl) }.getOrNull()
    require(
        parsedBaseUrl != null &&
            parsedBaseUrl.scheme.equals("https", ignoreCase = true) &&
            !parsedBaseUrl.host.isNullOrBlank() &&
            parsedBaseUrl.rawUserInfo == null &&
            parsedBaseUrl.rawQuery == null &&
            parsedBaseUrl.rawFragment == null,
    ) {
        "O endereço do aplicativo precisa ser uma URL HTTPS válida."
    }

    val contestId = detail.id.trim()
    require(contestId.isNotBlank()) { "O concurso precisa ter um identificador válido." }

    val encodedContestId = URLEncoder.encode(contestId, "UTF-8").replace("+", "%20")
    val detailsUrl = "${normalizedBaseUrl.trimEnd('/')}/#concurso/$encodedContestId?origem=concursos"
    val officialLinks =
        listOfNotNull(
            detail.sourceUrl?.let(NativeOfficialSourcePolicy::trustedHttpsUrl),
            detail.registrationUrl?.let(NativeOfficialSourcePolicy::trustedHttpsUrl),
        ).distinct()

    return buildString {
        append(detail.cargo)
        if (detail.orgao.isNotBlank()) append(" — ${detail.orgao}")
        appendLine()
        appendLine("Situação: ${detail.status}")
        if (detail.preliminar) {
            appendLine("Registro preliminar: confirme as informações na fonte oficial.")
        }
        appendLine()
        appendLine("Veja a ficha no Cerne Concursos:")
        appendLine(detailsUrl)
        if (officialLinks.isNotEmpty()) {
            appendLine()
            appendLine("Fonte(s) oficial(is):")
            officialLinks.forEach(::appendLine)
        }
    }
}
