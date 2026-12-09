// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from "../../store";

export function UpdateLink() {
  const update = useStore((s) =>
    s.view === "firstrun" ? null : s.availableUpdate,
  );
  const restart = useStore((s) => s.restartToUpdate);
  const restarting = useStore((s) => s.updateRestarting);
  if (!update) return null;
  if (update.ready)
    return (
      <button
        type="button"
        id="tbRestart"
        className={`tb-btn tb-update${restarting ? " busy" : ""}`}
        aria-disabled={restarting}
        onClick={() => void (restarting || restart())}
        data-tip={`ShanFlow ${update.version} is ready`}
      >
        {restarting ? (
          <span className="ru-spin" aria-hidden="true" />
        ) : (
          <svg className="ru-ic" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
            <path d="M21 3v5h-5" />
            <path d="M12 8v6M9.5 11.5 12 14l2.5-2.5" />
          </svg>
        )}
        {restarting ? "Restarting…" : "Restart to update"}
      </button>
    );
  return (
    <a
      id="tbUpdate"
      className="tb-btn tb-update"
      href={update.url}
      target="_blank"
      rel="noreferrer"
      data-tip={`ShanFlow ${update.version} · opens shanflow.dev`}
    >
      New version
      <svg className="ext" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M3 2h5v5M8 2 2.5 7.5" />
      </svg>
    </a>
  );
}
