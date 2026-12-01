"""Flash sale: a quiet start, then demand jumps in stages and holds long enough for CloudWatch and the ASG to react."""
from shapes import StagedShape


class FlashSale(StagedShape):
    # (seconds from start, users, spawn rate per second)
    stages = [
        (120, 50, 5),
        (300, 100, 5),
        (540, 250, 10),
        (840, 500, 15),
        (1200, 1000, 20),
        (1500, 250, 25),
        (1800, 50, 25),
    ]
