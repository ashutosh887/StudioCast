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
MAX_EVENTS_PER_JOB = 2000  # backstop: a stage emits tens of events, not thousands


@dataclass
class Job:
    """One stage run.

    Events are kept as an append-only log with a fan-out to every live subscriber, rather than a
    single queue. Two reasons: a single queue *splits* events between concurrent subscribers
    (React re-mounting, or two people watching a hosted instance, would each see half a stage),
    and a client that drops mid-stream could previously recover only the final result — now it
    replays everything it missed.
    """

    id: str
    stage: Stage
    status: JobStatus = "pending"
    result: dict | None = None
    error: str | None = None
    created_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    events: list[dict] = field(default_factory=list)
    subscribers: set[asyncio.Queue] = field(default_factory=set)
    closed: bool = False
    dropped_events: int = 0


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

    def _publish(self, job: Job, item: dict) -> None:
        """Append to the log and fan out to every live subscriber.

        Synchronous on purpose: appending and fanning out must not be interleaved with a
        subscriber attaching, or that subscriber could miss an event or replay it twice.
        """
        if len(job.events) < MAX_EVENTS_PER_JOB:
            job.events.append(item)
        else:
            job.dropped_events += 1
            if job.dropped_events == 1:
                logger.warning("job %s exceeded %d events; log capped", job.id, MAX_EVENTS_PER_JOB)
        for q in job.subscribers:
            q.put_nowait(item)

    def _close(self, job: Job) -> None:
        job.closed = True
        job.finished_at = time.time()
        for q in job.subscribers:
            q.put_nowait(_DONE)

    async def emit(self, job: Job, event_type: str, payload: dict) -> None:
        self._publish(job, {"type": event_type, "payload": payload})

    async def finish(self, job: Job, result: dict) -> None:
        job.result = result
        job.status = "done"
        self._publish(job, {"type": "result", "payload": result})
        self._close(job)

    async def fail(self, job: Job, message: str) -> None:
        job.error = message
        job.status = "error"
        self._publish(job, {"type": "error", "payload": {"message": message}})
        self._close(job)

    @staticmethod
    def _frame(event_type: str, payload: dict) -> str:
        return f"event: {event_type}\ndata: {json.dumps(payload)}\n\n"

    async def stream(self, job: Job) -> AsyncIterator[str]:
        """Serve the job as SSE: everything already emitted, then everything that follows.

        Attaching snapshots the log and registers a queue with no await in between, so an event
        published concurrently lands in exactly one of the two — never both, never neither.
        """
        queue: asyncio.Queue = asyncio.Queue()
        backlog = list(job.events)
        already_closed = job.closed
        job.subscribers.add(queue)
        try:
            for item in backlog:
                yield self._frame(item["type"], item["payload"])
            if already_closed:
                return
            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=STREAM_IDLE_S)
                except asyncio.TimeoutError:
                    if job.closed:
                        break
                    yield ": keep-alive\n\n"
                    continue
                if item is _DONE:
                    break
                yield self._frame(item["type"], item["payload"])
        finally:
            job.subscribers.discard(queue)


store = JobStore()
