"""Movement owned by one accepted commander mark, in simulation ticks."""
import math

from .engine import DT
from .terrain_routes import xy


PATROL_TICKS = round(15 / DT)
PATROL_RADIUS = .9


def _stop():
    return {"move": [0., 0.], "brake": True}


def _clear(graph, start, end):
    # No ledges, tunnels, bumps or detours on a patrol leg. Field.clear
    # checks the swept footprint but the field boundary is a separate test.
    return (graph.radius <= end[0] <= graph.width - graph.radius
            and graph.radius <= end[1] <= graph.height - graph.radius
            and graph.cost(start, end) == math.dist(start, end)
            and graph.clear(start, end))


def _patrol_line(graph, center):
    """Prefer a full traverse. Beside a wall, return to the mark on each pass."""
    short = None
    for i in range(4):
        dx = PATROL_RADIUS * math.cos(i * math.pi / 4)
        dy = PATROL_RADIUS * math.sin(i * math.pi / 4)
        ends = [(center[0] + sign * dx, center[1] + sign * dy) for sign in (1, -1)]
        safe = [end for end in ends if _clear(graph, center, end) and _clear(graph, end, center)]
        if len(safe) == 2 and _clear(graph, *ends) and _clear(graph, *reversed(ends)):
            return ends
        if safe and short is None:
            short = [safe[0], center]
    return short


class SentryPatrol:
    def __init__(self, graph, center, tick):
        self.until = tick + PATROL_TICKS
        self.line = _patrol_line(graph, center)
        self._pause(tick)

    def movement(self, robot, graph, tick):
        start = xy(robot)
        if not self.line or tick < self.resume_at or not robot["grounded"] or not robot["powered"]:
            return _stop()
        target = self.line[0]
        distance = math.dist(start, target)
        if distance <= .16:
            self.line.reverse()
            self._pause(tick)
            return _stop()
        if distance < self.best - .06:
            self.best, self.progress_at = distance, tick
        if tick - self.progress_at >= round(1 / DT) or not _clear(graph, start, target):
            # A pushed or obstructed sentry holds without the global planner's
            # reverse/retry manoeuvre, which could leave the marked area.
            self.line = None
            return _stop()
        scale = min(.85, distance * 2) / (distance * robot["speed_reference_mps"])
        return {"move": [(b - a) * scale for a, b in zip(start, target)], "brake": False}

    def _pause(self, tick):
        self.resume_at = tick + round(.35 / DT)
        self.best = math.inf
