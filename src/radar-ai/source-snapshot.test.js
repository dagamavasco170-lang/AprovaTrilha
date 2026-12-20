import { describe, expect, it } from "vitest";
import { canonicalJson, hashSourceSnapshot } from "./source-snapshot.js";

describe("Radar AI source snapshots", () => {
  it("canonicalizes nested object keys without changing values", () => {
    expect(
      canonicalJson({
        z: 1,
        nested: { b: true, a: "evidence" },
        a: null,
      }),
    ).toBe('{"a":null,"nested":{"a":"evidence","b":true},"z":1}');
  });

  it("preserves array order while sorting object keys", () => {
    expect(canonicalJson([{ b: 2, a: 1 }, "second"])).toBe(
      '[{"a":1,"b":2},"second"]',
    );
    expect(canonicalJson(["second", { a: 1, b: 2 }])).not.toBe(
      canonicalJson([{ b: 2, a: 1 }, "second"]),
    );
  });

  it("produces the same SHA-256 for equivalent objects with different key order", () => {
    const first = hashSourceSnapshot({
      question: { answer: "B", id: 42 },
      version: 1,
    });
    const reordered = hashSourceSnapshot({
      version: 1,
      question: { id: 42, answer: "B" },
    });

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(reordered).toBe(first);
  });

  it("changes the hash when snapshot evidence changes", () => {
    expect(hashSourceSnapshot({ id: "question-1", answer: "A" })).not.toBe(
      hashSourceSnapshot({ id: "question-1", answer: "B" }),
    );
  });

  it("supports JSON primitive and null snapshots", () => {
    expect(canonicalJson(null)).toBe("null");
    expect(canonicalJson("evidence")).toBe('"evidence"');
    expect(canonicalJson(0)).toBe("0");
  });

  it.each([
    ["undefined object values", () => canonicalJson({ value: undefined })],
    ["undefined array values", () => canonicalJson([undefined])],
    ["non-finite numbers", () => canonicalJson({ value: Number.NaN })],
    ["bigint values", () => canonicalJson(1n)],
    ["function values", () => canonicalJson(() => "not JSON")],
    ["symbol values", () => canonicalJson(Symbol("not JSON"))],
    [
      "non-plain objects",
      () => canonicalJson(new Date("2026-12-01T00:00:00.000Z")),
    ],
  ])("rejects ambiguous non-JSON data: %s", (_label, serialize) => {
    expect(serialize).toThrow(TypeError);
  });

  it("rejects circular references instead of recursing indefinitely", () => {
    const circular = {};
    circular.self = circular;

    expect(() => canonicalJson(circular)).toThrow(
      "Canonical JSON does not support circular references.",
    );
  });

  it("rejects sparse arrays and enumerable accessor properties", () => {
    const sparse = [];
    sparse.length = 1;
    const accessor = {};
    Object.defineProperty(accessor, "value", {
      enumerable: true,
      get: () => "unstable",
    });

    const accessorArray = [];
    let getterCalled = false;
    Object.defineProperty(accessorArray, "0", {
      enumerable: true,
      get: () => {
        getterCalled = true;
        return "unstable";
      },
    });

    expect(() => canonicalJson(sparse)).toThrow("sparse arrays");
    expect(() => canonicalJson(accessor)).toThrow("accessor properties");
    expect(() => canonicalJson(accessorArray)).toThrow("accessor properties");
    expect(getterCalled).toBe(false);
  });

  it("keeps finite JSON numbers deterministic", () => {
    expect(canonicalJson({ negativeZero: -0, value: 1.25 })).toBe(
      '{"negativeZero":0,"value":1.25}',
    );
  });
});
