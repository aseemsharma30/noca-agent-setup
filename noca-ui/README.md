# NOCA Local UI

Small local web UI for the NOCA CLI. It intentionally uses the existing CLI as the integration boundary and requests JSON output, so it does not duplicate NOCA's lifecycle logic or credential handling.

## Run

The UI requires Node.js 20+ and a built/installed `noca` binary on `PATH`.

```bash
npm start
```

If the CLI is not on `PATH`, point the UI at it explicitly. The path must be an executable NOCA binary, not the repository directory:

```bash
NOCA_CLI=/absolute/path/to/noca npm start
```

Check the configured executable with:

```bash
curl http://127.0.0.1:4173/api/health
```

Open http://127.0.0.1:4173.

The server binds to loopback only. The first MVP includes gateway controls and VM/sandbox/router status. The next layer should add task launch/log streaming, screenshots, and confirmation dialogs for destructive operations.
