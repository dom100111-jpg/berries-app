import type { WebSearchTarget } from "./WebSearchProvider";

export type ClassroomGameProviderKey = "wordwall" | "kahoot" | "quizizz" | "baamboozle" | "toytheater" | "pbskids";

export type ClassroomGameDefinition = {
  key: ClassroomGameProviderKey;
  title: string;
  subtitle: string;
  icon: string;
  color: string;
  searchUrl: (query: string) => string;
};

const GAME_PROVIDERS: ClassroomGameDefinition[] = [
  { key: "wordwall", title: "Wordwall", subtitle: "Interactive teacher-made activities", icon: "wall", color: "#7c3aed", searchUrl: (query) => `https://wordwall.net/en-us/community/${encodeURIComponent(query)}` },
  { key: "kahoot", title: "Kahoot!", subtitle: "Live quizzes and classroom challenges", icon: "trophy-outline", color: "#46178f", searchUrl: (query) => `https://create.kahoot.it/discover?query=${encodeURIComponent(query)}` },
  { key: "quizizz", title: "Quizizz", subtitle: "Quizzes, lessons, and practice games", icon: "help-circle-outline", color: "#8854c0", searchUrl: (query) => `https://quizizz.com/search/${encodeURIComponent(query)}` },
  { key: "baamboozle", title: "Baamboozle", subtitle: "Team games for classroom screens", icon: "account-group-outline", color: "#ef4444", searchUrl: (query) => `https://www.baamboozle.com/search?param=${encodeURIComponent(query)}` },
  { key: "toytheater", title: "Toy Theater", subtitle: "Simple learning games and manipulatives", icon: "gamepad-variant-outline", color: "#f59e0b", searchUrl: (query) => `https://toytheater.com/?s=${encodeURIComponent(query)}` },
  { key: "pbskids", title: "PBS Kids Games", subtitle: "Child-friendly educational games", icon: "television-play", color: "#16a34a", searchUrl: (query) => `https://pbskids.org/games/search/?q=${encodeURIComponent(query)}` },
];

export class ClassroomGameProvider {
  search(query: string): WebSearchTarget[] {
    const cleaned = query.trim();
    if (cleaned.length < 2) return [];
    return GAME_PROVIDERS.map((provider) => ({
      engine: provider.key,
      kind: "game",
      provider: provider.key,
      title: `${provider.title}: ${cleaned}`,
      subtitle: provider.subtitle,
      icon: provider.icon,
      color: provider.color,
      url: provider.searchUrl(cleaned),
      query: cleaned,
    }));
  }

  all(): ClassroomGameDefinition[] {
    return GAME_PROVIDERS.map((provider) => ({ ...provider }));
  }
}
