# Browser acceptance connection exhaustion — 2026-11-29

Third full local browser run: first 12 cases passed, including pairing and
managed teaching; 15/42 overall passed, five failures, 22 errors. PostgreSQL
logs repeatedly report FATAL: sorry, too many clients already, at the same
timestamps as HTTP 500s. Three browser containers remained running on the
same disposable PostgreSQL cluster. Disk had 948 GB available; Redis PONG.
No evidence that the rapid-stage reload failure recurred.

Base settings set CONN_MAX_AGE=60, inappropriate for threaded development
runserver. Exact idle/active connection breakdown not yet collected.
Stop only the three known disposable browser containers, retain their files,
inspect pg_stat_activity and max_connections, and run only one browser
server at a time. Explicit keop_browser_settings disables persistent
connections for disposable runserver and logs request exceptions with DEBUG
unchanged. Browser CI launches with these settings; production defaults,
backend test configuration, database schema and authorization unchanged.
Do not raise max_connections or prune unrelated Docker resources.
Verify connection behavior in the retained disposable final database before
starting a fresh full acceptance run. The correction is not runtime-tested.
