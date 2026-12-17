import { describe, expect, test } from "vitest";

import { redactor } from "./redact";

const { names, redact } = redactor([{ names: ["Ana Pérez", "anaperez"], firstName: "Ana" }]);

describe(redactor, () => {
  test("leaves a text that doesn't name them untouched, spacing and all", () => {
    const text = "Charlas:\n\n\n- Una by Ana Gómez\n- Otra\n";
    expect(redact(text)).toBe(text);
    expect(redact(undefined)).toBeUndefined();
  });

  test("finds the name with or without accents, in any case", () => {
    expect(names("Orador: ANA PEREZ")).toBe(true);
    expect(names("linkedin.com/in/AnaPerezDev")).toBe(true);
    expect(names("Mariana Pérez")).toBe(false);
  });

  test("keeps a talk credited to them, without the credit", () => {
    expect(
      redact(
        "- Vue 101 by Nico\n- Machine learning by Ana Perez @anaperez\n- COVID por Ána Pérez\n- p5.js - Ana Pérez\n**Arquitectura** \\- Ana Pérez"
      )
    ).toBe("- Vue 101 by Nico\n- Machine learning\n- COVID\n- p5.js\n**Arquitectura**");
  });

  test("takes their item out of a list of names", () => {
    expect(redact("Organizan: Juan \\| Ana Pérez \\| Rosa \\| Luis")).toBe("Organizan: Juan \\| Rosa \\| Luis");
    expect(redact("Organizan: Ana Pérez | Juan | Rosa")).toBe("Organizan: Juan | Rosa");
  });

  test("drops every other line that names them, their bio and their empty labels", () => {
    expect(
      redact(
        "Una charla sobre IA.\n\nTendremos como speaker a Ana Pérez\n\nAna es Developer en Acme.\n\nRedes:\nhttps://twitter.com/anaperez\n\nGitHub: -\nTwitter: -\n\n4) TensorFlow\n\nLinkedIn: https://linkedin.com/in/anaperez/\nGitHub: -\n\nOrador: Ana Pérez"
      )
    ).toBe("Una charla sobre IA.\n\nGitHub: -\nTwitter: -\n\n4) TensorFlow");
  });

  test("drops a long bio that only gives their first name", () => {
    expect(
      redact(
        "Charla de IA.\n\nTendremos a Ana Pérez.\n\nAna actualmente trabaja como Developer en Acme Montevideo, además coorganiza MontevideoJS.\n\nLos esperamos."
      )
    ).toBe("Charla de IA.\n\nLos esperamos.");
  });

  test("keeps dividers that were already next to each other", () => {
    expect(redact("Intro\n\\-\\-\\-\n\\-\\-\\-\nCharla by Ana Pérez\n---\n\n---\nFin")).toBe(
      "Intro\n\\-\\-\\-\n\\-\\-\\-\nCharla\n---\n\n---\nFin"
    );
  });

  test("keeps someone else with the same first name", () => {
    expect(redact("Charla de Ana Pérez\nAna Gómez abre la noche.")).toBe("Ana Gómez abre la noche.");
  });

  test("drops their title between two paragraphs about them, and the dividers left over", () => {
    expect(
      redact(
        "**Titulo**: Workers\n\\-\\-\\-\n**Speaker**: Ana Pérez\n\\-\\-\\-\nGoogle Developer Expert\n\\-\\-\\-\n**X**: @anaperez\n**IG**: -\n\\-\\-\\-\\-\\-\\-\n**Segunda charla**"
      )
    ).toBe("**Titulo**: Workers\n\\-\\-\\-\\-\\-\\-\n**Segunda charla**");
  });

  test("returns undefined when nothing is left", () => {
    expect(redact("Ana Pérez")).toBeUndefined();
  });
});
