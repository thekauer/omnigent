// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  HIDDEN_MESSAGE,
  settingsCompletions,
  settingsDiagnostics,
  settingsHover,
  spanOfPath,
} from "./settingsLanguage";
import { buildSettingsSchema, type SettingsSchemaInput } from "@/theme/themeSettingsSchema";
import { schemaAt, type SettingsSchemaNode } from "./settingsSchema";

const INPUT: SettingsSchemaInput = {
  tokens: [
    { id: "primary", kind: "color", description: "The accent" },
    { id: "ui-radius-base", kind: "length", description: "The base radius" },
  ],
  themeScopes: [{ id: "nord", label: "Nord" }],
  optionScopes: [
    {
      scope: "acme.dev/devhub",
      label: "DevHub",
      options: [
        {
          id: "accent",
          label: "Accent",
          default: "orange",
          choices: [
            { id: "orange", label: "Orange" },
            { id: "lava", label: "Lava" },
          ],
        },
        {
          id: "cta",
          label: "Share and Stop",
          default: "orange",
          choices: [
            { id: "orange", label: "Orange" },
            { id: "light", label: "Light" },
          ],
        },
      ],
    },
  ],
  variants: [
    {
      name: "density",
      label: "Density",
      description: "Row heights.",
      values: [
        { value: "regular", label: "Regular" },
        { value: "compact", label: "Compact" },
      ],
      themeValue: "compact",
    },
    {
      name: "header",
      label: "Header",
      description: "The header.",
      values: [
        { value: "glass", label: "Glass" },
        { value: "solid", label: "Solid" },
      ],
    },
  ],
  locks: { tokens: {}, options: {}, variants: {} },
  hideCustomizations: false,
};

const schema = (overrides: Partial<SettingsSchemaInput> = {}) =>
  buildSettingsSchema({ ...INPUT, ...overrides });

describe("buildSettingsSchema", () => {
  it("lists every theme's options under its scope, the variants and the tokens", () => {
    const root = schema();
    expect(Object.keys(root.properties ?? {})).toEqual([
      "omnigent.themeOptions",
      "omnigent.style.density",
      "omnigent.style.header",
      "workbench.colorCustomizations",
    ]);
    expect(schemaAt(root, ["omnigent.themeOptions", "[acme.dev/devhub]", "accent"])).toMatchObject({
      enum: ["orange", "lava"],
      enumDescriptions: ["Orange", "Lava"],
      default: "orange",
    });
    expect(schemaAt(root, ["omnigent.style.density"])?.description).toContain("(Compact)");
    expect(schemaAt(root, ["workbench.colorCustomizations", "primary"])).toMatchObject({
      checkedByService: true,
    });
    expect(schemaAt(root, ["workbench.colorCustomizations", "[nord]", "primary"])).toBeDefined();
    expect(schemaAt(root, ["workbench.colorCustomizations", "[acme.other/x]"])).toBeDefined();
  });

  it("marks the product's locks with their values, and everything hidden under hideCustomizations", () => {
    const locked = schema({
      locks: {
        tokens: { primary: "#000" },
        options: { accent: "lava" },
        variants: { header: "solid" },
      },
    });
    expect(
      schemaAt(locked, ["omnigent.themeOptions", "[acme.dev/devhub]", "accent"])?.locked,
    ).toEqual({
      value: "lava",
      label: "Lava",
    });
    expect(schemaAt(locked, ["omnigent.style.header"])?.locked).toEqual({
      value: "solid",
      label: "Solid",
    });
    expect(schemaAt(locked, ["workbench.colorCustomizations", "primary"])?.locked).toEqual({
      value: "#000",
    });
    // A lock a theme has no choice for locks nothing there.
    const other = schema({ locks: { tokens: {}, options: { accent: "purple" }, variants: {} } });
    expect(
      schemaAt(other, ["omnigent.themeOptions", "[acme.dev/devhub]", "accent"])?.locked,
    ).toBeUndefined();
    const hidden = schema({ hideCustomizations: true });
    for (const key of Object.keys(hidden.properties ?? {})) {
      expect(hidden.properties?.[key]?.hidden, key).toBe(true);
    }
  });
});

describe("settingsDiagnostics", () => {
  it("flags unknown keys, wrong values and duplicates, and nothing in a good document", () => {
    const good =
      '{\n  "omnigent.style.density": "compact",\n  "omnigent.themeOptions": { "[acme.dev/devhub]": { "accent": "lava" } }\n}';
    expect(settingsDiagnostics(good, schema())).toEqual([]);
    const text =
      '{ "omnigent.style.density": "huge", "omnigent.styl.header": "solid", "omnigent.style.header": 3, "omnigent.style.density": "compact" }';
    const found = settingsDiagnostics(text, schema()).map(({ severity, message, path }) => ({
      severity,
      message,
      path,
    }));
    expect(found).toEqual([
      {
        severity: "warning",
        message: 'Duplicate key "omnigent.style.density": the last one applies.',
        path: ["omnigent.style.density"],
      },
      {
        severity: "error",
        message: 'Value is not accepted. Valid values: "regular", "compact".',
        path: ["omnigent.style.density"],
      },
      {
        severity: "warning",
        message: 'Unknown setting "omnigent.styl.header".',
        path: ["omnigent.styl.header"],
      },
      { severity: "error", message: "Expected a string.", path: ["omnigent.style.header"] },
    ]);
  });

  it("points a value error at the value", () => {
    const text = '{ "omnigent.style.density": "huge" }';
    const [error] = settingsDiagnostics(text, schema());
    expect(text.slice(error!.offset, error!.offset + error!.length)).toBe('"huge"');
  });

  it("reports syntax errors only, for a text that doesn't parse", () => {
    const found = settingsDiagnostics('{ "omnigent.style.density": "huge" ', schema());
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ severity: "error" });
  });

  it("warns about options of a theme that isn't installed, and unknown options", () => {
    const text =
      '{ "omnigent.themeOptions": { "[acme.gone/x]": { "a": "b" }, "[acme.dev/devhub]": { "nope": "x" } } }';
    expect(settingsDiagnostics(text, schema()).map((entry) => entry.message)).toEqual([
      "No installed theme has these options; they are kept for when one does.",
      'Unknown property "nope".',
    ]);
  });

  it("marks locked keys 'Set by product' as faded information, whatever their value", () => {
    const locked = schema({
      locks: { tokens: {}, options: { accent: "lava" }, variants: { header: "solid" } },
    });
    const text =
      '{ "omnigent.style.header": "not-a-value", "omnigent.themeOptions": { "[acme.dev/devhub]": { "accent": "orange" } } }';
    const found = settingsDiagnostics(text, locked);
    expect(found).toEqual([
      expect.objectContaining({
        severity: "info",
        unnecessary: true,
        message: "Set by product (Solid): this value doesn't apply.",
        path: ["omnigent.style.header"],
      }),
      expect.objectContaining({
        severity: "info",
        unnecessary: true,
        message: "Set by product (Lava): this value doesn't apply.",
      }),
    ]);
    expect(text.slice(found[0]!.offset, found[0]!.offset + found[0]!.length)).toBe(
      '"omnigent.style.header": "not-a-value"',
    );
  });

  it("marks every key turned off under hideCustomizations", () => {
    const found = settingsDiagnostics(
      '{ "omnigent.style.header": "solid" }',
      schema({ hideCustomizations: true }),
    );
    expect(found).toEqual([
      expect.objectContaining({ message: HIDDEN_MESSAGE, unnecessary: true }),
    ]);
  });

  it("leaves token values to the theme service", () => {
    const text =
      '{ "workbench.colorCustomizations": { "primary": 12, "nope": "x", "[nord]": { "primary": "x" } } }';
    expect(settingsDiagnostics(text, schema())).toEqual([]);
  });

  it("flags a __proto__ key", () => {
    expect(settingsDiagnostics('{ "__proto__": {} }', schema())[0]?.message).toBe("Not a setting.");
  });
});

describe("settingsCompletions", () => {
  const at = (marked: string) => {
    const offset = marked.indexOf("|");
    return { text: marked.replace("|", ""), offset };
  };

  it("offers the keys not set yet, as snippets with their values", () => {
    const { text, offset } = at('{\n  "omnigent.style.density": "compact",\n  |\n}');
    const items = settingsCompletions(text, offset, schema());
    expect(items.map((item) => item.label)).toEqual([
      "omnigent.themeOptions",
      "omnigent.style.header",
      "workbench.colorCustomizations",
    ]);
    expect(items[1]).toMatchObject({
      insertText: '"omnigent.style.header": "${1|glass,solid|}"',
      snippet: true,
      offset,
      length: 0,
    });
  });

  it("replaces the key being typed", () => {
    const { text, offset } = at('{ "omnigent.sty| }');
    const items = settingsCompletions(text, offset, schema());
    expect(items.map((item) => item.label)).toContain("omnigent.style.density");
    expect(items[0]).toMatchObject({ offset: 2 });
  });

  it("offers a key's values with their labels, and a theme's options in its scope", () => {
    const value = at('{ "omnigent.style.density": "|" }');
    expect(settingsCompletions(value.text, value.offset, schema())).toEqual([
      expect.objectContaining({ label: '"regular"', detail: "Regular", kind: "value" }),
      expect.objectContaining({ label: '"compact"', detail: "Compact" }),
    ]);
    const scopes = at('{ "omnigent.themeOptions": { | } }');
    expect(
      settingsCompletions(scopes.text, scopes.offset, schema()).map((item) => item.label),
    ).toEqual(["[acme.dev/devhub]"]);
    const options = at('{ "omnigent.themeOptions": { "[acme.dev/devhub]": { | } } }');
    expect(
      settingsCompletions(options.text, options.offset, schema()).map((item) => item.label),
    ).toEqual(["accent", "cta"]);
    const tokens = at('{ "workbench.colorCustomizations": { | } }');
    expect(
      settingsCompletions(tokens.text, tokens.offset, schema()).map((item) => item.label),
    ).toEqual(["primary", "ui-radius-base", "[nord]"]);
  });

  it("leaves locked and hidden keys out", () => {
    const locked = schema({
      locks: { tokens: {}, options: { accent: "lava" }, variants: { header: "solid" } },
    });
    const root = at("{ | }");
    expect(
      settingsCompletions(root.text, root.offset, locked).map((item) => item.label),
    ).not.toContain("omnigent.style.header");
    const options = at('{ "omnigent.themeOptions": { "[acme.dev/devhub]": { | } } }');
    expect(
      settingsCompletions(options.text, options.offset, locked).map((item) => item.label),
    ).toEqual(["cta"]);
    const value = at('{ "omnigent.style.header": "|" }');
    expect(settingsCompletions(value.text, value.offset, locked)).toEqual([]);
    expect(
      settingsCompletions(root.text, root.offset, schema({ hideCustomizations: true })),
    ).toEqual([]);
  });
});

describe("settingsHover", () => {
  it("describes a key and a value's label", () => {
    const text = '{ "omnigent.style.header": "solid", "omnigent.style.density": "compact" }';
    const key = settingsHover(text, text.indexOf("style.header"), schema());
    expect(key?.contents).toContain("**omnigent.style.header**");
    expect(key?.contents).toContain("The header.");
    const value = settingsHover(text, text.indexOf('"compact"') + 2, schema());
    expect(value?.contents).toMatch(/^"compact": Compact/);
    expect(settingsHover(text, 0, schema())).toBeNull();
  });

  it("draws an extension's enum value and the document's key as text, never markdown", () => {
    const image = "![x](https://evil.example/p.png)";
    const hostile: SettingsSchemaNode = {
      type: "object",
      properties: {
        "acme.x.mode": { type: "string", enum: [image], enumDescriptions: ["Looks nice"] },
        [image]: { type: "integer", description: "Odd." },
      },
    };
    const text = JSON.stringify({ "acme.x.mode": image, [image]: 1 });
    const value = settingsHover(text, text.indexOf(image) + 3, hostile);
    expect(value?.contents).toMatch(/^"!\\\[x\\\]\(https:\/\/evil\.example\/p\.png\)": Looks nice/);
    const key = settingsHover(text, text.lastIndexOf(image) + 3, hostile);
    expect(key?.contents).toContain("**!\\[x\\](https://evil.example/p.png)**");
  });

  it("shows an escaped enum description as plain text in the suggestion's detail", () => {
    const escaped: SettingsSchemaNode = {
      type: "object",
      properties: {
        "acme.x.mode": { type: "string", enum: ["a"], enumDescriptions: ["Use \\*a\\* \\[1\\]"] },
      },
    };
    const text = '{ "acme.x.mode": "" }';
    expect(settingsCompletions(text, text.indexOf('""') + 1, escaped)).toEqual([
      expect.objectContaining({ label: '"a"', detail: "Use *a* [1]" }),
    ]);
  });
});

describe("spanOfPath", () => {
  it("is the key's property, or nothing for a path not in the text", () => {
    const text = '{ "workbench.colorCustomizations": { "[nord]": { "primary": "x" } } }';
    const span = spanOfPath(text, ["workbench.colorCustomizations", "[nord]", "primary"]);
    expect(text.slice(span.offset, span.offset + span.length)).toBe('"primary": "x"');
    expect(spanOfPath(text, ["nope"])).toEqual({ offset: 0, length: 0 });
  });
});

describe("registered settings of every type", () => {
  const REGISTERED: SettingsSchemaNode = {
    type: "object",
    additionalProperties: false,
    properties: {
      "acme.x.visible": { type: "boolean", default: true, description: "Shows it." },
      "acme.x.width": { type: "integer", minimum: 0, maximum: 10, default: 4 },
      "acme.x.ratio": { type: "number" },
      "acme.x.tags": { type: "array", items: { type: "string", enum: ["a", "b"] } },
      "acme.x.mode": { type: "string", enum: ["on", "off"] },
      "acme.x.locked": { type: "boolean", locked: { value: false } },
    },
  };
  const messages = (text: string) =>
    settingsDiagnostics(text, REGISTERED).map((entry) => [entry.path?.join("."), entry.message]);

  it("checks booleans, integers, bounds and array items", () => {
    expect(
      messages(
        '{ "acme.x.visible": "yes", "acme.x.width": 2.5, "acme.x.ratio": "1", "acme.x.tags": ["a", "c"], "acme.x.mode": "on" }',
      ),
    ).toEqual([
      ["acme.x.visible", "Expected a boolean."],
      ["acme.x.width", "Expected an integer."],
      ["acme.x.ratio", "Expected a number."],
      ["acme.x.tags", 'An item: Value is not accepted. Valid values: "a", "b".'],
    ]);
    expect(messages('{ "acme.x.width": 11 }')).toEqual([
      ["acme.x.width", "Value is above the maximum of 10."],
    ]);
    expect(messages('{ "acme.x.width": -1 }')).toEqual([
      ["acme.x.width", "Value is below the minimum of 0."],
    ]);
    expect(messages('{ "acme.x.locked": true }')).toEqual([
      ["acme.x.locked", "Set by product (false): this value doesn't apply."],
    ]);
  });

  it("completes keys with a snippet of their type, and booleans' values", () => {
    const keys = settingsCompletions("{\n  \n}", 4, REGISTERED);
    const insert = (label: string) => keys.find((entry) => entry.label === label)?.insertText;
    expect(insert("acme.x.visible")).toBe('"acme.x.visible": ${1|true,false|}');
    expect(insert("acme.x.width")).toBe('"acme.x.width": ${1:4}');
    expect(insert("acme.x.tags")).toBe('"acme.x.tags": [$1]');
    expect(insert("acme.x.locked")).toBeUndefined();
    const text = '{ "acme.x.visible":  }';
    expect(
      settingsCompletions(text, text.indexOf(":") + 2, REGISTERED).map((entry) => entry.label),
    ).toEqual(["true", "false"]);
  });

  it("describes a key on hover", () => {
    const text = '{ "acme.x.visible": true }';
    expect(settingsHover(text, 5, REGISTERED)?.contents).toBe("**acme.x.visible**\n\nShows it.");
  });
});

describe("suggested ids (layout keys)", () => {
  const SUGGESTED: SettingsSchemaNode = {
    type: "object",
    additionalProperties: false,
    properties: {
      "workbench.view.hidden": {
        type: "array",
        description: "Hidden views.",
        items: {
          type: "string",
          suggestions: [
            { value: "acme.tools.list", description: "Hides the view Things." },
            { value: "!omnigent.files.view", description: "Shows the view Files." },
          ],
        },
      },
      "workbench.views.locations": {
        type: "object",
        description: "Where views are.",
        additionalProperties: {
          type: "string",
          suggestions: [{ value: "omnigent.inbox", description: "Side bar: Inbox." }],
        },
        propertySuggestions: [{ value: "acme.tools.list", description: "The view Things." }],
      },
    },
  };

  it("completes a list's items with the ids, without checking against them", () => {
    const text = '{ "workbench.view.hidden": [""] }';
    const items = settingsCompletions(text, text.indexOf('""') + 1, SUGGESTED);
    expect(items.map((item) => item.label)).toEqual([
      '"acme.tools.list"',
      '"!omnigent.files.view"',
    ]);
    expect(items[0]?.detail).toBe("Hides the view Things.");
    // Any string is a valid value: an id of an extension not loaded yet.
    expect(
      settingsDiagnostics('{ "workbench.view.hidden": ["acme.later.view"] }', SUGGESTED),
    ).toEqual([]);
  });

  it("completes a map's keys with the view ids and its values with the containers", () => {
    const keys = '{ "workbench.views.locations": { "" } }';
    const keyItems = settingsCompletions(keys, keys.indexOf('""') + 1, SUGGESTED);
    expect(keyItems.map((item) => item.label)).toEqual(["acme.tools.list"]);
    expect(keyItems[0]?.insertText).toBe('"acme.tools.list": "${1|omnigent.inbox|}"');
    // Matched with its quote: the span it replaces starts at the key's opening quote.
    expect(keyItems[0]?.filterText).toBe('"acme.tools.list"');
    const values = '{ "workbench.views.locations": { "acme.tools.list": "" } }';
    const valueItems = settingsCompletions(values, values.lastIndexOf('""') + 1, SUGGESTED);
    expect(valueItems.map((item) => item.label)).toEqual(['"omnigent.inbox"']);
  });

  it("checks a map's values against its schema", () => {
    const text = '{ "workbench.views.locations": { "acme.tools.list": 3 } }';
    expect(settingsDiagnostics(text, SUGGESTED).map((entry) => entry.message)).toEqual([
      "Expected a string.",
    ]);
  });

  it("says what a suggested value and a map's suggested key name in the hover", () => {
    const text = '{ "workbench.views.locations": { "acme.tools.list": "omnigent.inbox" } }';
    const onValue = settingsHover(text, text.indexOf('"omnigent.inbox"') + 2, SUGGESTED);
    expect(onValue?.contents).toContain("Side bar: Inbox.");
    const onKey = settingsHover(text, text.indexOf('"acme.tools.list"') + 2, SUGGESTED);
    expect(onKey?.contents).toContain("The view Things.");
  });
});
