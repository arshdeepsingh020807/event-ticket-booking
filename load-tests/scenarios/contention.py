"""Seat contention: every user fights over the same few seats; run with CONTENDED_SEATS=4."""
from shapes import StagedShape


class Contention(StagedShape):
    stages = [(60, 200, 50), (240, 200, 50)]
