const PATH_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function validateBasePath(value) {
  if (value === "/") return value;
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    !value.endsWith("/") ||
    value.includes("//") ||
    value.includes("\\") ||
    /[?#]/.test(value)
  ) {
    throw new Error(
      "VITE_BASE_PATH deve ser um caminho absoluto terminado em /.",
    );
  }

  const segments = value.slice(1, -1).split("/");
  if (
    segments.some(
      (segment) =>
        !PATH_SEGMENT_PATTERN.test(segment) ||
        segment === "." ||
        segment === "..",
    )
  ) {
    throw new Error("VITE_BASE_PATH contém um segmento inválido.");
  }

  return value;
}

export function resolveGitHubPagesBasePath({
  githubActions = process.env.GITHUB_ACTIONS === "true",
  repository = process.env.GITHUB_REPOSITORY,
  override = process.env.VITE_BASE_PATH,
} = {}) {
  if (override) return validateBasePath(override);
  if (!githubActions) return "/";

  if (typeof repository !== "string") {
    throw new Error("GITHUB_REPOSITORY é obrigatório no GitHub Actions.");
  }

  const parts = repository.split("/");
  if (
    parts.length !== 2 ||
    parts.some((part) => !PATH_SEGMENT_PATTERN.test(part))
  ) {
    throw new Error("GITHUB_REPOSITORY possui formato inválido.");
  }

  return `/${parts[1]}/`;
}
