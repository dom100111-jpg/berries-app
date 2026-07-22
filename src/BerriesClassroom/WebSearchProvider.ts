export type WebSearchEngineKey = "google" | "bing" | "duckduckgo" | "youtube";
export type ClassroomResourceProviderKey = WebSearchEngineKey | "wordwall" | "kahoot" | "quizizz" | "baamboozle" | "toytheater" | "pbskids";

export type WebSearchTarget = {
  engine: ClassroomResourceProviderKey;
  title: string;
  subtitle: string;
  icon: string;
  url: string;
  query: string;
  kind?: "web" | "game";
  provider?: string;
  color?: string;
};

const ENGINES: Record<WebSearchEngineKey, { title: string; subtitle: string; icon: string; buildUrl: (query: string) => string }> = {
  google: { title: "Search Google", subtitle: "Web pages, images, and learning resources", icon: "google", buildUrl: (query) => `https://www.google.com/search?q=${encodeURIComponent(query)}` },
  bing: { title: "Search Bing", subtitle: "Web pages, images, and educational resources", icon: "microsoft-bing", buildUrl: (query) => `https://www.bing.com/search?q=${encodeURIComponent(query)}` },
  duckduckgo: { title: "Search DuckDuckGo", subtitle: "Privacy-focused web search", icon: "duck", buildUrl: (query) => `https://duckduckgo.com/?q=${encodeURIComponent(query)}` },
  youtube: { title: "Search YouTube", subtitle: "Educational videos and demonstrations", icon: "youtube", buildUrl: (query) => `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}` },
};

export class WebSearchProvider {
  search(query: string): WebSearchTarget[] {
    const cleaned = query.trim();
    if (cleaned.length < 2) return [];
    return (["google", "bing", "duckduckgo", "youtube"] as WebSearchEngineKey[]).map((engine) => {
      const definition = ENGINES[engine];
      return { engine, title: definition.title, subtitle: definition.subtitle, icon: definition.icon, url: definition.buildUrl(cleaned), query: cleaned };
    });
  }

  normalizeAddress(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
      return parsed.toString();
    } catch {
      return null;
    }
  }
}
