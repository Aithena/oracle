import { describe, expect, it } from "vitest";
import { parseGdeltFileList, parseTsvLines } from "../../src/collectors/gdelt/GdeltClient";
import { mapGkgRowToRaw } from "../../src/collectors/gdelt/GkgCollector";
import { mapEventRowToRaw } from "../../src/collectors/gdelt/EventCollector";

describe("GdeltClient parsers", () => {
  it("parses lastupdate-style file list", () => {
    const text = [
      "10 aaa http://data.gdeltproject.org/gdeltv2/20260825120000.export.CSV.zip",
      "20 bbb http://data.gdeltproject.org/gdeltv2/20260825120000.gkg.csv.zip",
    ].join("\n");
    const files = parseGdeltFileList(text);
    expect(files).toHaveLength(2);
    expect(files[0]?.kind).toBe("export");
    expect(files[1]?.kind).toBe("gkg");
    expect(files[1]?.timestamp).toBe("20260825120000");
  });

  it("parses tsv rows", () => {
    const rows = parseTsvLines("a\tb\tc\n1\t2\t3\n");
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });
});

describe("GKG / Event mappers", () => {
  it("maps gkg row", () => {
    const row = new Array(16).fill("");
    row[0] = "REC-1";
    row[1] = "20260825114500";
    row[3] = "Example";
    row[4] = "https://example.com/a";
    row[7] = "TECHNOLOGY";
    const raw = mapGkgRowToRaw(row);
    expect(raw?.source).toBe("gdelt_gkg");
    expect(raw?.url).toBe("https://example.com/a");
    expect(raw?.title).toContain("Example");
    expect((raw?.rawPayload as { content?: string }).content).toBe(
      "Themes: TECHNOLOGY"
    );
  });

  it("maps event row", () => {
    const row = new Array(58).fill("");
    row[0] = "100";
    row[1] = "20260825";
    row[6] = "USA";
    row[16] = "CHN";
    row[26] = "193";
    row[57] = "https://example.com/e";
    const raw = mapEventRowToRaw(row);
    expect(raw?.source).toBe("gdelt_events");
    expect(raw?.title).toContain("USA");
    expect(raw?.url).toBe("https://example.com/e");
    expect((raw?.rawPayload as { content?: string }).content).toBe(
      "Actors: USA / CHN | Event: CAMEO:193"
    );
  });
});
