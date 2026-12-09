// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AvailableUpdate, ReleaseChannel } from "@shared/protocol";
import { logger } from "../platform/logger";

const log = logger("updates");

export interface Updater {
  download(): Promise<unknown>;
  onReady(listener: (version: string) => void): void;
  onError(listener: (err: unknown) => void): void;
  install(): boolean;
}

export const updatesItself = (
  platform: NodeJS.Platform,
  channel: ReleaseChannel,
): boolean =>
  (platform === "darwin" || platform === "win32") && channel !== "dev";

export class SelfUpdate {
  private latest: AvailableUpdate | null = null;
  private ready: AvailableUpdate | null = null;
  private restartAsked = false;
  private installing = false;
  private failed = false;

  public constructor(
    private readonly updater: Updater,
    private readonly announce: (update: AvailableUpdate) => void,
  ) {
    updater.onReady((version) => this.readied(version));
    updater.onError((err) => {
      this.failed = true;
      log.info("the update could not be downloaded; the titlebar links to the download and the next check tries again", err);
      if (this.latest) this.announce(this.latest);
    });
  }

  public found(update: AvailableUpdate): void {
    if (update.version === this.latest?.version && !this.failed) return;
    this.latest = update;
    this.ready = null;
    this.restartAsked = false;
    this.failed = false;
    void this.updater.download().catch(() => undefined);
  }

  public current(): AvailableUpdate | null {
    return this.ready;
  }

  public shown(): AvailableUpdate | null {
    return this.ready ?? (this.failed ? this.latest : null);
  }

  public downloading(): boolean {
    return this.latest !== null && this.ready === null && !this.failed;
  }

  public restart(quit: () => void): void {
    if (!this.ready) return;
    this.restartAsked = true;
    quit();
  }

  public quitDismissed(): void {
    this.restartAsked = false;
  }

  public installOnQuit(): boolean {
    if (!this.restartAsked || this.installing) return false;
    this.installing = true;
    log.info(`restarting into ${this.ready?.version}`);
    return this.updater.install();
  }

  private readied(version: string): void {
    if (!this.latest) return;
    this.ready = { ...this.latest, version, ready: true };
    log.info(`version ${version} is downloaded`);
    this.announce(this.ready);
  }
}
