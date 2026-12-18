# Climate Experiment Map

The public map supports topic tags, filters, record details, and path highlighting. Admins can edit the shared map and undo saved edits. The bundled catalog can also be served with any static HTTP server for read-only use.

Publication year matches any cited paper within the selected bounds. Launch year uses the date a platform started, an event occurred, or dataset coverage began. Filters combine with the topic and status selections. Measurements stay visible under year and status filters when they match the topic selection. A dataset is maintained when an update is planned or its latest verified update is less than two years old. It is retired when the last update was at least two years ago and no updates are planned. Missing maintenance evidence leaves status unknown.

## Run the admin-enabled local preview

Use Python 3.10 or later. Pick a private directory outside the checkout for credentials and the map database.

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
state_dir="$HOME/Library/Application Support/Climate Experiment Map"
.venv/bin/python server.py --state-dir "$state_dir" init-admin
.venv/bin/python server.py --state-dir "$state_dir" serve
```

Open [the local preview](http://127.0.0.1:8769/). The server listens on loopback. To publish it, put it behind an HTTPS reverse proxy that preserves the public Host and set `serve --origin https://your-site.example` to that site's origin. Keep the backend port local and apply request limits at the proxy if exposing the site publicly.

## Edits and recovery

Every successful change records a revision in the private SQLite database. **Undo** restores the previous revision and preserves the history. Concurrent edits from stale browser tabs are rejected until the tab has the current map. If an admin has edits from the original browser-only prototype, they can explicitly import them as one undoable change.

To take a separate SQLite backup while the site is running:

```sh
.venv/bin/python server.py --state-dir "$state_dir" backup "$state_dir/climate-map-backup.sqlite3"
```

Copy backups somewhere separate from the host to protect against disk loss. Keep the database and all credential files private. The public server only serves its listed site assets and API routes.

## Research evidence

Build a SQLite reference database from the reviewed albedo and observing-platform records. Use a new local output path for each build.

```sh
sqlite3 -bail "$state_dir/climate-evidence.sqlite3" ".read research/albedo.sql" ".read research/platforms.sql"
```

Each finding has a stable ID, a claim type, scope, and any interpretation limits. Evidence links a finding to a public source and the figure, section, or table supporting it. Map targets use the graph's node IDs. A second ID identifies an arrow supported by the finding. The database records research findings separately from editable map revisions.

```sql
SELECT f.kind, f.statement, f.scope, f.qualification, e.locator, s.doi, s.url
FROM findings AS f
JOIN evidence AS e ON e.finding_id = f.id
JOIN sources AS s ON s.id = e.source_id
WHERE f.topic = 'albedo'
ORDER BY f.id, s.id;
```
