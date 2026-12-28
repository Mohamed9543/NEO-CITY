"""Runs engines in threads with pause, resume, stop and playback speed."""

import hashlib
import json
import logging
import threading
import time

log = logging.getLogger("neo-city-sim")
ACTIVE = ("queued", "running", "paused")


class Run:
    def __init__(self, run_id, engine, speed):
        self.id, self.engine, self.speed = run_id, engine, speed
        self.status, self.progress, self.error = "queued", 0.0, None
        self.frames, self.result, self.result_hash, self.finished = [], None, None, None
        self.signal = threading.Condition()

    def _hold(self, until):
        """Waits for the next frame's turn, and for as long as the run is paused. False once stopped."""
        with self.signal:
            while self.status == "paused" or (self.status == "running" and time.monotonic() < until()):
                self.signal.wait(None if self.status == "paused" else max(0.001, until() - time.monotonic()))
            return self.status == "running"

    def execute(self):
        with self.signal:
            if self.status == "queued":
                self.status = "running"
        try:
            while True:
                began = time.monotonic()
                try:
                    progress, frame = next(self.engine)
                except StopIteration as done:
                    self._finish("completed", result=done.value)
                    return
                if not self._hold(lambda: began + (1 / self.speed if self.speed else 0)):  # noqa: B023
                    return
                self.frames.append(frame)
                self.progress = round(progress, 4)
        except ValueError as error:  # raised by engines for scenarios that cannot be simulated
            self._finish("failed", error=str(error))
        except Exception:
            log.exception("run %s failed", self.id)
            self._finish("failed", error="The engine stopped unexpectedly.")

    def _finish(self, status, result=None, error=None):
        with self.signal:
            if self.status == "stopped":
                return
            if result is not None:
                self.result = result
                self.result_hash = hashlib.sha256(json.dumps([result, self.frames], sort_keys=True).encode()).hexdigest()
            self.status, self.error, self.finished = status, error, time.monotonic()

    def command(self, name, speed=None):
        with self.signal:
            if self.status in ACTIVE:
                if name == "pause":
                    self.status = "paused"
                elif name == "resume" and self.status == "paused":
                    self.status = "running"
                elif name == "stop":
                    self.status, self.finished = "stopped", time.monotonic()
                elif name == "speed":
                    self.speed = speed
            self.signal.notify_all()
            return self.status


class Runner:
    def __init__(self, limit, keep_seconds):
        self.limit, self.keep, self.runs, self.lock = limit, keep_seconds, {}, threading.Lock()

    @property
    def active(self):
        return sum(r.status in ACTIVE for r in self.runs.values())

    def start(self, run_id, engine, speed):
        """Returns None when the service is at capacity or the run is already active."""
        with self.lock:
            now = time.monotonic()
            self.runs = {k: r for k, r in self.runs.items() if r.finished is None or now - r.finished < self.keep}
            current = self.runs.get(run_id)
            if self.active >= self.limit or (current and current.status in ACTIVE):
                return None
            run = self.runs[run_id] = Run(run_id, engine, speed)
        threading.Thread(target=run.execute, name=f"run-{run_id}", daemon=True).start()
        return run
