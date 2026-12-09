// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AvailableUpdate } from "@shared/protocol";
import type { MachineIdentity } from "../ports";
import { logger } from "../platform/logger";
import { systemClock, type TimerClock } from "../platform/timer-clock";

const log = logger("updates");

const HOUR = 60 * 60 * 1000;

export const UPDATE_POLICY = {
  checkEveryMs: 24 * HOUR,
  minEveryMs: HOUR,
  maxEveryMs: 24 * HOUR,
  timeoutMs: 10_000,
  linkHosts: ["shanflow.dev", "www.shanflow.dev", "downloads.shanflow.dev"],
} as const;

export interface UpdateCheckConfig {
  apiUrl: string;
  appVersion: string;
  os: string;
  arch: string;
}

export type UpdateFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface UpdateCheckPorts {
  identity: MachineIdentity;
  fetch: UpdateFetch;
}

const parts = (version: string): number[] | null => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return match ? match.slice(1).map(Number) : null;
};

export function isNewer(latest: string, running: string): boolean {
  const a = parts(latest);
  const b = parts(running);
  if (!a || !b) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i]! > b[i]!;
}

const isLink = (url: string): boolean => {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === "https:" &&
      (UPDATE_POLICY.linkHosts as readonly string[]).includes(hostname)
    );
  } catch {
    return false;
  }
};

const fields = (body: unknown): Record<string, unknown> =>
  (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;

export function everyMsOf(body: unknown): number | null {
  const hours = fields(body)["checkEveryHours"];
  if (typeof hours !== "number" || !Number.isFinite(hours)) return null;
  return Math.min(UPDATE_POLICY.maxEveryMs, Math.max(UPDATE_POLICY.minEveryMs, hours * HOUR));
}

function updateOf(body: unknown, running: string): AvailableUpdate | null {
  const { version, url } = fields(body);
  if (typeof version !== "string" || typeof url !== "string" || !isLink(url))
    return null;
  return isNewer(version, running) ? { version, url } : null;
}

export class UpdateCheck {
  private found: AvailableUpdate | null = null;
  private everyMs: number = UPDATE_POLICY.checkEveryMs;
  private cancel = (): void => undefined;

  public constructor(
    private readonly config: UpdateCheckConfig,
    private readonly ports: UpdateCheckPorts,
    private readonly onFound: (update: AvailableUpdate) => void,
    private readonly clock: TimerClock = systemClock,
  ) {}

  public start(): void {
    void this.check();
  }

  public stop(): void {
    this.cancel();
  }

  public current(): AvailableUpdate | null {
    return this.found;
  }

  public async checkNow(): Promise<AvailableUpdate | null> {
    try {
      return await this.latest();
    } finally {
      this.schedule();
    }
  }

  private async check(): Promise<void> {
    try {
      await this.latest();
    } catch (err) {
      log.info("the update check failed; trying again later", err);
    }
    this.schedule();
  }

  private async latest(): Promise<AvailableUpdate | null> {
    const body = await this.ask();
    this.everyMs = everyMsOf(body) ?? this.everyMs;
    const update = updateOf(body, this.config.appVersion);
    if (!update) return null;
    if (update.version !== this.found?.version) log.info(`a newer version is out: ${update.version}`);
    this.found = update;
    this.onFound(update);
    return update;
  }

  private schedule(): void {
    this.cancel();
    this.cancel = this.clock.after(
      this.everyMs,
      () => void this.check(),
    );
  }

  private async ask(): Promise<unknown> {
    const { apiUrl, appVersion, os, arch } = this.config;
    const query = new URLSearchParams({
      v: appVersion,
      os,
      arch,
      machine: await this.ports.identity.id(),
    });
    const reply = await this.ports.fetch(
      `${apiUrl.replace(/\/+$/, "")}/v1/updates?${query}`,
      {
        method: "GET",
        signal: AbortSignal.timeout(UPDATE_POLICY.timeoutMs),
      },
    );
    if (!reply.ok) throw new Error(`the update server answered ${reply.status}`);
    return reply.json();
  }
}
