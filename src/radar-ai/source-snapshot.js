import { createHash } from "node:crypto";

/**
 * Canonical JSON accepts only unambiguous JSON data.
 * Object keys are sorted recursively and array order is preserved.
 */
export function canonicalJson(value) {
  const ancestors = new Set();

  function serialize(current) {
    if (current === null) return "null";

    if (typeof current === "string") return JSON.stringify(current);
    if (typeof current === "boolean") return String(current);
    if (typeof current === "number") {
      if (!Number.isFinite(current)) {
        throw new TypeError("Canonical JSON only supports finite numbers.");
      }
      return JSON.stringify(current);
    }
    if (typeof current !== "object") {
      throw new TypeError(
        "Canonical JSON only supports JSON-compatible values.",
      );
    }
    if (ancestors.has(current)) {
      throw new TypeError(
        "Canonical JSON does not support circular references.",
      );
    }
    if (Object.getOwnPropertySymbols(current).length > 0) {
      throw new TypeError("Canonical JSON does not support symbol properties.");
    }

    ancestors.add(current);
    try {
      if (Array.isArray(current)) {
        const items = [];
        for (let index = 0; index < current.length; index += 1) {
          const descriptor = Object.getOwnPropertyDescriptor(
            current,
            String(index),
          );
          if (!descriptor) {
            throw new TypeError(
              "Canonical JSON does not support sparse arrays.",
            );
          }
          if (!Object.hasOwn(descriptor, "value")) {
            throw new TypeError(
              "Canonical JSON does not support accessor properties.",
            );
          }
          items.push(serialize(descriptor.value));
        }
        if (Object.keys(current).length !== current.length) {
          throw new TypeError(
            "Canonical JSON arrays cannot contain extra properties.",
          );
        }
        return `[${items.join(",")}]`;
      }

      const prototype = Object.getPrototypeOf(current);
      if (prototype !== Object.prototype && prototype !== null) {
        throw new TypeError("Canonical JSON only supports plain objects.");
      }

      const entries = Object.keys(current)
        .sort()
        .map((key) => {
          const descriptor = Object.getOwnPropertyDescriptor(current, key);
          if (!descriptor || !Object.hasOwn(descriptor, "value")) {
            throw new TypeError(
              "Canonical JSON does not support accessor properties.",
            );
          }
          return `${JSON.stringify(key)}:${serialize(descriptor.value)}`;
        });
      return `{${entries.join(",")}}`;
    } finally {
      ancestors.delete(current);
    }
  }

  return serialize(value);
}

export function hashSourceSnapshot(snapshot) {
  return createHash("sha256").update(canonicalJson(snapshot)).digest("hex");
}
