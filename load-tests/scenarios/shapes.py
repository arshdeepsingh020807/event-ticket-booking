from locust import LoadTestShape


class StagedShape(LoadTestShape):
    """Runs (end_second, users, spawn_rate) stages in order and stops after the last one, so a run can never overstay."""

    abstract = True
    stages: list[tuple[int, int, int]] = []

    def tick(self):
        t = self.get_run_time()
        cap = getattr(self.runner.environment.parsed_options, "max_users_cap", 1500)
        for end, users, rate in self.stages:
            if t < end:
                if users > cap:
                    raise ValueError(f"Stage wants {users} users, above --max-users-cap {cap}")
                return users, rate
        return None
