import asyncio
import json
import logging
import time
import uuid
from dataclasses import dataclass, field
from typing import AsyncIterator, Awaitable, Literal

logger = logging.getLogger("studiocast.jobs")

Stage = Literal["analyze", "direct", "qc"]
JobStatus = Literal["pending", "running", "done", "error"]

_DONE = object()
MAX_JOBS = 500
JOB_TTL_S = 300.0
STREAM_IDLE_S = 15.0


@dataclass
class Job:
    id: str
    stage: Stage
    status: JobStatus = "pending"
    result: dict | None = None
    error: str | None = None
    created_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    queue: asyncio.Queue = field(default_factory=asyncio.Queue)


class JobStore:
    def __init__(self) -> None:
        self._jobs: dict[str, Job] = {}
        self._tasks: set[asyncio.Task] = set()

    def _evict(self) -> None:
        now = time.time()
        stale = [
            jid
            for jid, j in self._jobs.items()
            if j.finished_at is not None and now - j.finished_at > JOB_TTL_S
        ]
        for jid in stale:
            self._jobs.pop(jid, None)
        if len(self._jobs) > MAX_JOBS:
            finished = sorted(
                (j for j in self._jobs.values() if j.finished_at is not None),
                key=lambda j: j.finished_at or 0.0,
            )
            for j in finished[: len(self._jobs) - MAX_JOBS]:
                self._jobs.pop(j.id, None)

    def create(self, stage: Stage) -> Job:
        self._evict()
        job = Job(id=uuid.uuid4().hex, stage=stage)
        self._jobs[job.id] = job
        return job

    def get(self, job_id: str) -> Job | None:
        return self._jobs.get(job_id)

    def spawn(self, job: Job, coro: Awaitable[None]) -> None:
        task = asyncio.create_task(self._run(job, coro))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _run(self, job: Job, coro: Awaitable[None]) -> None:
        try:
            await coro
        except Exception:
            logger.exception("pipeline task failed for job %s (%s)", job.id, job.stage)
            if job.status not in ("done", "error"):
                await self.fail(job, "internal error while processing this stage")

    async def emit(self, job: Job, event_type: str, payload: dict) -> None:
        await job.queue.put({"type": event_type, "payload": payload})

    async def finish(self, job: Job, result: dict) -> None:
        job.result = result
        job.status = "done"
        job.finished_at = time.time()
        await job.queue.put({"type": "result", "payload": result})
        await job.queue.put(_DONE)

    async def fail(self, job: Job, message: str) -> None:
        job.error = message
        job.status = "error"
        job.finished_at = time.time()
        await job.queue.put({"type": "error", "payload": {"message": message}})
        await job.queue.put(_DONE)

    @staticmethod
    def _frame(event_type: str, payload: dict) -> str:
        return f"event: {event_type}\ndata: {json.dumps(payload)}\n\n"

    async def stream(self, job: Job) -> AsyncIterator[str]:
        # Reconnect / late-subscriber recovery: replay the terminal event.
        if job.status == "done" and job.result is not None:
            yield self._frame("result", job.result)
            return
        if job.status == "error":
            yield self._frame("error", {"message": job.error or "stream error"})
            return
        while True:
            try:
                item = await asyncio.wait_for(job.queue.get(), timeout=STREAM_IDLE_S)
            except asyncio.TimeoutError:
                if job.status in ("done", "error"):
                    break
                yield ": keep-alive\n\n"
                continue
            if item is _DONE:
                break
            yield self._frame(item["type"], item["payload"])


store = JobStore()
