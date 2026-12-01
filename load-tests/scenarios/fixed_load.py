"""Baseline and auto-scaling comparison: the identical steady workload is run twice (ASG pinned at 1, then free)."""
import os

from shapes import StagedShape

USERS = int(os.environ.get("USERS", "400"))


class FixedLoad(StagedShape):
    stages = [(120, USERS // 4, 10), (900, USERS, 10), (960, 0, 50)]
