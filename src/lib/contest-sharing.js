import { buildAppRoute } from "./navigation.js";
import { isPreliminaryContest } from "./catalog-filters.js";
import { isTrustedOfficialUrl } from "./official-sources.js";

const cleanText = (value) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();

export function buildContestSharePayload(contest, location) {
  const contestId = cleanText(contest?.id);
  const origin = cleanText(location?.origin);
  const pathname =
    typeof location?.pathname === "string" && location.pathname.startsWith("/")
      ? location.pathname
      : "/";

  if (!contestId || !origin) return null;

  let shareUrl;
  try {
    const base = new URL(origin);
    const isLocalDevelopment =
      base.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(base.hostname);
    if (base.protocol !== "https:" && !isLocalDevelopment) return null;
    base.pathname = pathname;
    base.search = "";
    base.hash = buildAppRoute({
      page: "detalhes",
      contestId,
      detailOrigin: "concursos",
    });
    shareUrl = base.toString();
  } catch {
    return null;
  }

  const cargo = cleanText(contest?.cargo) || "Concurso público";
  const orgao = cleanText(contest?.orgao);
  const title = orgao ? `${cargo} — ${orgao}` : cargo;
  const text = [
    `Situação: ${cleanText(contest?.status) || "Não informada"}`,
    ...(isPreliminaryContest(contest)
      ? ["Registro preliminar: confirme as informações na fonte oficial."]
      : []),
    ...(() => {
      const officialLinks = [
        contest?.sourceUrl,
        contest?.inscricaoUrl,
      ].filter(isTrustedOfficialUrl);
      return officialLinks.length
        ? ["", "Fonte(s) oficial(is):", ...new Set(officialLinks)]
        : [];
    })(),
  ].join("\n");

  return { title, text, url: shareUrl };
}

export async function shareContestPayload(
  payload,
  { share, writeText } = {},
) {
  if (
    !payload ||
    typeof payload.title !== "string" ||
    typeof payload.text !== "string" ||
    typeof payload.url !== "string"
  ) {
    return "unavailable";
  }

  if (typeof share === "function") {
    try {
      await share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return "shared";
    } catch (error) {
      if (error?.name === "AbortError") return "cancelled";
    }
  }

  if (typeof writeText === "function") {
    const clipboardText = [payload.title, payload.text, payload.url]
      .filter(Boolean)
      .join("\n\n");
    try {
      await writeText(clipboardText);
      return "copied";
    } catch {
      return "unavailable";
    }
  }

  return "unavailable";
}
