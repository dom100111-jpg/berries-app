// src/BerriesMap/BerriesMapNetworkSupervisor.ts

export type BerriesMapNetworkStatus =
  | "online"
  | "slow"
  | "offline"
  | "unknown";

export class BerriesMapNetworkSupervisor {
  private status: BerriesMapNetworkStatus = "unknown";
  private lastOnlineAt = 0;
  private lastOfflineAt = 0;

  setOnline() {
    this.status = "online";
    this.lastOnlineAt = Date.now();
  }

  setSlow() {
    this.status = "slow";
  }

  setOffline() {
    this.status = "offline";
    this.lastOfflineAt = Date.now();
  }

  getStatus() {
    return this.status;
  }

  isOnline() {
    return this.status === "online" || this.status === "slow";
  }

  isOffline() {
    return this.status === "offline";
  }

  getLastOnlineAt() {
    return this.lastOnlineAt;
  }

  getLastOfflineAt() {
    return this.lastOfflineAt;
  }

  async checkFetch(url: string, timeoutMs = 6000) {
    try {
      const controller = new AbortController();

      const timeout: ReturnType<typeof setTimeout> = setTimeout(() => {
        controller.abort();
      }, timeoutMs);

      const startedAt = Date.now();

      const response = await fetch(url, {
        method: "GET",
        signal: controller.signal,
      });

      clearTimeout(timeout);

      const duration = Date.now() - startedAt;

      if (!response.ok) {
        this.setOffline();
        return this.status;
      }

      if (duration > 3500) {
        this.setSlow();
        return this.status;
      }

      this.setOnline();
      return this.status;
    } catch {
      this.setOffline();
      return this.status;
    }
  }
}