"""Live progress of a running specialist-team analysis (workflow multi-agent-v2).

The workstation polls this while an analysis runs, so staff can read each lookup as soon as its record
comes back, before the specialist has written its report and long before the whole run ends. Kept in memory only: nothing is written
to disk, and entries are dropped ten minutes after their last update. One entry per case, because the
backend runs at most one analysis per case at a time.
"""
import copy
import threading
import time

KEEP_SECONDS = 600
_LOCK = threading.Lock()
_RUNS = {}


def _prune(now):
    for case_id in [c for c, run in _RUNS.items() if now - run['updated'] > KEEP_SECONDS]:
        del _RUNS[case_id]


def start(case_id):
    now = time.time()
    with _LOCK:
        _prune(now)
        _RUNS[case_id] = {'case_id': case_id, 'stage': 'routing', 'chosen': [], 'specialists': [], 'started': now, 'updated': now}


def stage(case_id, name, chosen=None):
    with _LOCK:
        run = _RUNS.get(case_id)
        if run is None:
            return
        run['stage'], run['updated'] = name, time.time()
        if chosen is not None:
            run['chosen'] = chosen


def add_specialist(case_id, summary):
    with _LOCK:
        run = _RUNS.get(case_id)
        if run is not None:
            # A specialist is listed once: its early entry (lookups so far, marked partial) is replaced as more arrives.
            run['specialists'] = [s for s in run['specialists'] if s.get('id') != summary.get('id')] + [summary]
            run['updated'] = time.time()


def read(case_id):
    with _LOCK:
        run = _RUNS.get(case_id)
        return copy.deepcopy(run) if run else None
