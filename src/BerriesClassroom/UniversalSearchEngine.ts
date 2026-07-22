import type { ClassroomMaterial, TeachingToolKind } from "./ClassroomTypes";
import { TEACHING_TOOLS } from "./TeachingTools";
import { WebSearchProvider, type WebSearchTarget } from "./WebSearchProvider";
import { ClassroomGameProvider } from "./ClassroomGameProvider";

export type UniversalSearchResult =
  | { id: string; type: "material"; title: string; subtitle: string; material: ClassroomMaterial }
  | { id: string; type: "tool"; title: string; subtitle: string; tool: TeachingToolKind; icon: string; color: string }
  | { id: string; type: "web"; title: string; subtitle: string; target: WebSearchTarget; icon: string }
  | { id: string; type: "game"; title: string; subtitle: string; target: WebSearchTarget; icon: string; color: string };

export class UniversalSearchEngine {
  private readonly web = new WebSearchProvider();
  private readonly games = new ClassroomGameProvider();

  search(materials: ClassroomMaterial[], query: string): UniversalSearchResult[] {
    const needle = query.trim().toLocaleLowerCase();
    const score = (value: string) => {
      const text = value.toLocaleLowerCase();
      if (!needle) return 1;
      if (text === needle) return 100;
      if (text.startsWith(needle)) return 60;
      if (text.includes(needle)) return 30;
      return 0;
    };

    const materialResults: UniversalSearchResult[] = materials
      .map((material) => ({ material, rank: score(`${material.title} ${material.description || ""} ${material.kind} ${material.mimeType}`) }))
      .filter((item) => item.rank > 0)
      .sort((a, b) => b.rank - a.rank || b.material.updatedAt.localeCompare(a.material.updatedAt))
      .map(({ material }) => ({ id: `material:${material.id}`, type: "material", title: material.title, subtitle: `${material.kind.toUpperCase()} · ${material.scope === "classroom" ? "Class shelf" : "My shelf"}`, material }));

    const toolResults: UniversalSearchResult[] = TEACHING_TOOLS
      .map((tool) => ({ tool, rank: score(`${tool.title} ${tool.category}`) }))
      .filter((item) => item.rank > 0)
      .sort((a, b) => b.rank - a.rank || a.tool.title.localeCompare(b.tool.title))
      .map(({ tool }) => ({ id: `tool:${tool.key}`, type: "tool", title: tool.title, subtitle: `${tool.category.replace(/_/g, " ")} · Teaching tool`, tool: tool.key, icon: tool.icon, color: tool.color }));

    const gameResults: UniversalSearchResult[] = this.games.search(query).map((target) => ({ id: `game:${target.engine}:${target.query}`, type: "game", title: target.title, subtitle: target.subtitle, target, icon: target.icon, color: target.color || "#7c3aed" }));
    const webResults: UniversalSearchResult[] = this.web.search(query).map((target) => ({ id: `web:${target.engine}:${target.query}`, type: "web", title: target.title, subtitle: target.subtitle, target, icon: target.icon }));

    return [...materialResults, ...toolResults, ...gameResults, ...webResults].slice(0, 50);
  }
}
