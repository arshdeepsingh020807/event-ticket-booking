"""Short local check that the scenario wiring works: 20 users for 45 seconds."""
from shapes import StagedShape


class Smoke(StagedShape):
    stages = [(45, 20, 10)]
