"""Scale-in: sustained high load, then a sharp drop, held long enough for scale-in cooldowns (about 15 minutes)."""
from shapes import StagedShape


class ScaleIn(StagedShape):
    stages = [(600, 600, 15), (660, 30, 30), (1800, 30, 30)]
