#!/bin/sh
# WorkTime App Platform entrypoint: gunicorn (foreground) + SPU headcount scheduler (background).
# Scheduler failures must never stop the API. Job: wt_spu_headcount_finalize_job.py --apply.
set -eu

SCHED_DISABLE="${WT_SPU_HEADCOUNT_SCHEDULER:-0}"

if [ "$SCHED_DISABLE" != "0" ] && [ "$SCHED_DISABLE" != "false" ] && [ "$SCHED_DISABLE" != "off" ]; then
  # Background; stdout/stderr → container logs. Do not wait / do not set -e on child.
  (
    while true; do
      python /app/server/wt_spu_headcount_scheduler.py || true
      # If the scheduler process exits unexpectedly, respawn after a pause.
      sleep 60
    done
  ) &
  echo "wt_entrypoint: spu headcount scheduler started (pid $!)" >&2
else
  echo "wt_entrypoint: spu headcount scheduler disabled (WT_SPU_HEADCOUNT_SCHEDULER=$SCHED_DISABLE)" >&2
fi

# Replace shell with gunicorn (or whatever CMD). Healthcheck / Caddy stay on this PID tree.
exec "$@"
