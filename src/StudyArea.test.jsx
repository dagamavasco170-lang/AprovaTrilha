import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import StudyArea from "./StudyArea.jsx";

function renderStudyArea() {
  return render(
    <StudyArea
      selected={null}
      tasks={[]}
      progress={0}
      onToggleTask={vi.fn()}
      onBackDetails={vi.fn()}
      onClearFocus={vi.fn()}
      userId={null}
      authClient={null}
    />,
  );
}

describe("navegação por teclado das abas da Área de Estudos", () => {
  it("move o foco e a seleção com as setas, incluindo retorno circular", () => {
    renderStudyArea();

    const overview = screen.getByRole("tab", { name: "Visão geral" });
    const plan = screen.getByRole("tab", { name: "Plano de estudos" });
    const focus = screen.getByRole("tab", { name: "Foco" });

    expect(overview).toHaveAttribute("aria-selected", "true");
    expect(overview).toHaveAttribute("tabindex", "0");
    expect(plan).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(overview, { key: "ArrowRight" });

    expect(plan).toHaveAttribute("aria-selected", "true");
    expect(plan).toHaveAttribute("tabindex", "0");
    expect(overview).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(plan);

    fireEvent.keyDown(plan, { key: "ArrowLeft" });

    expect(overview).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(overview);

    fireEvent.keyDown(overview, { key: "ArrowLeft" });

    expect(focus).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(focus);

    fireEvent.keyDown(focus, { key: "ArrowRight" });

    expect(overview).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(overview);
  });

  it("leva o foco ao primeiro e ao último separador com Home e End", () => {
    renderStudyArea();

    const overview = screen.getByRole("tab", { name: "Visão geral" });
    const focus = screen.getByRole("tab", { name: "Foco" });

    fireEvent.keyDown(overview, { key: "End" });

    expect(focus).toHaveAttribute("aria-selected", "true");
    expect(focus).toHaveAttribute("tabindex", "0");
    expect(document.activeElement).toBe(focus);

    fireEvent.keyDown(focus, { key: "Home" });

    expect(overview).toHaveAttribute("aria-selected", "true");
    expect(overview).toHaveAttribute("tabindex", "0");
    expect(document.activeElement).toBe(overview);
  });

  it("não altera a aba ativa para teclas fora do padrão de navegação", () => {
    renderStudyArea();

    const overview = screen.getByRole("tab", { name: "Visão geral" });
    const plan = screen.getByRole("tab", { name: "Plano de estudos" });

    overview.focus();
    expect(document.activeElement).toBe(overview);

    fireEvent.keyDown(overview, { key: "Enter" });

    expect(overview).toHaveAttribute("aria-selected", "true");
    expect(plan).toHaveAttribute("aria-selected", "false");
    expect(document.activeElement).toBe(overview);
  });
});
