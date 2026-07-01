// src/BerriesNavigation/BerriesMapPaddingProvider.ts
// BERRIES MAP PADDING PROVIDER
// One source of truth for the safe visible map area.
// Notifications are async/coalesced so React never receives setState during render.

export type BerriesEdgeInsets = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type BerriesPaddingSource = {
  id: string;
  owner: string;
  insets: Partial<BerriesEdgeInsets>;
  priority?: number;
  active?: boolean;
};

type Listener = (insets: BerriesEdgeInsets) => void;

const ZERO_INSETS: BerriesEdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

function cleanNumber(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function cleanInsets(insets?: Partial<BerriesEdgeInsets> | null): BerriesEdgeInsets {
  return {
    top: cleanNumber(insets?.top),
    right: cleanNumber(insets?.right),
    bottom: cleanNumber(insets?.bottom),
    left: cleanNumber(insets?.left),
  };
}

function sameInsets(a: BerriesEdgeInsets, b: BerriesEdgeInsets) {
  return a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;
}

export class BerriesMapPaddingProvider {
  private sources = new Map<string, BerriesPaddingSource>();
  private listeners = new Set<Listener>();
  private cachedInsets: BerriesEdgeInsets = { ...ZERO_INSETS };
  private emitTimer: ReturnType<typeof setTimeout> | null = null;

  add(source: BerriesPaddingSource) {
    if (!source?.id) throw new Error("BerriesMapPaddingProvider.add requires source.id");
    this.sources.set(source.id, {
      ...source,
      active: source.active !== false,
      insets: cleanInsets(source.insets),
    });
    return this.emitIfChanged();
  }

  update(id: string, insets: Partial<BerriesEdgeInsets>, active = true) {
    const previous = this.sources.get(id);
    if (!previous) return this.add({ id, owner: id, insets, active });
    this.sources.set(id, { ...previous, active, insets: cleanInsets(insets) });
    return this.emitIfChanged();
  }

  remove(id: string) {
    if (!this.sources.has(id)) return this.getInsets();
    this.sources.delete(id);
    return this.emitIfChanged();
  }

  removeByOwner(owner: string) {
    let changed = false;
    Array.from(this.sources.values()).forEach((source) => {
      if (source.owner === owner) {
        this.sources.delete(source.id);
        changed = true;
      }
    });
    return changed ? this.emitIfChanged() : this.getInsets();
  }

  reset() {
    if (!this.sources.size) return this.getInsets();
    this.sources.clear();
    return this.emitIfChanged();
  }

  getInsets(): BerriesEdgeInsets {
    return { ...this.cachedInsets };
  }

  getSources() {
    return Array.from(this.sources.values()).map((source) => ({ ...source }));
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    const initial = this.getInsets();
    const timer = setTimeout(() => {
      if (this.listeners.has(listener)) listener(initial);
    }, 0);
    return () => {
      clearTimeout(timer);
      this.listeners.delete(listener);
    };
  }

  private calculate(): BerriesEdgeInsets {
    const activeSources = Array.from(this.sources.values())
      .filter((source) => source.active !== false)
      .sort((a, b) => (a.priority || 0) - (b.priority || 0));

    return activeSources.reduce<BerriesEdgeInsets>((total, source) => {
      const next = cleanInsets(source.insets);
      return {
        top: Math.max(total.top, next.top),
        right: Math.max(total.right, next.right),
        bottom: Math.max(total.bottom, next.bottom),
        left: Math.max(total.left, next.left),
      };
    }, { ...ZERO_INSETS });
  }

  private emitIfChanged() {
    const next = this.calculate();
    if (sameInsets(next, this.cachedInsets)) return this.getInsets();
    this.cachedInsets = next;
    const emitted = this.getInsets();
    if (this.emitTimer) clearTimeout(this.emitTimer);
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.listeners.forEach((listener) => listener(emitted));
    }, 0);
    return emitted;
  }
}

export default BerriesMapPaddingProvider;
