# ForgeTrack — Industrial 3D printing operations prototype

An independent web application demonstrating how software could support a robotic concrete-printing fleet. All machine readings, project records and operating thresholds are illustrative, not Simpliforge operational data. No hardware is controlled.

## Live Demo

[![Live Demo](https://img.shields.io/badge/Live-Demo-success)](https://forgetrack077.netlify.app)

**[Launch ForgeTrack ↗](https://forgetrack077.netlify.app)**

The hosted demo runs simulated printer telemetry in the browser.

Install Python 3.10+ and run:
```sh
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn backend.server:app --host 127.0.0.1 --port 8000
```
Open http://127.0.0.1:8000. The first browser initializes a demo plant; the Python server then streams synthetic telemetry over a WebSocket every two seconds and persists state in SQLite. API docs: http://127.0.0.1:8000/docs. The server is a single-operator demo without authentication: **keep it bound to loopback.**

To run with no Python dependencies and no backend, serve the `dist` folder:
```sh
python -m http.server 8080 --directory dist
```
Open http://127.0.0.1:8080. This mode runs the same simulation in the browser and stores state in localStorage. The hosted static site uses browser mode, not WebSockets or SQLite.

## Demo For running
1. Open Command Center, select FT-01.
2. Observe live pressure, temperature, project progress, and digital twin.
3. Click **Simulate fault → Nozzle blockage**. Pressure rises above its synthetic threshold, flow drops, the health score falls, the twin turns red, and a critical alert is created.
4. Open Alert Center, acknowledge the alert. Open Anomaly Detection, inspect affected values and explanation.
5. Clear the fault, verify recovery and incident resolution.
6. Create a test project, assign an idle printer, start it, pause it, or inspect its progress. Export a CSV operational report.

## Features
- Command Center: fleet metrics, simulated OEE proxy, activity and projects
- Fleet: nine sensor values, live plots, machine status and health
- Digital twin: interactive perspective-projected 3D robot and layer animation; drag to orbit, scroll to zoom
- Rule-based anomaly detection: four synthetic faults, customizable limits, deduplicated alerts, acknowledgment/resolution
- Projects: create, assign, start/pause, progress, simulated ETA, material costs, optional model filename metadata
- Materials: budget versus actual, inventory, estimated cost
- Maintenance: schedule and complete records
- Analytics: health/utilization proxy, progress, report export and browser print
- Local persistence and optional FastAPI/WebSocket/SQLite server

## Architecture
```mermaid
flowchart LR
  A[Synthetic telemetry generator] --> B[Rules and health score]
  B --> C[WebSocket state stream]
  C --> D[Browser dashboard]
  D --> E[Digital twin and graphs]
  D --> F[Alerts and project management]
  C --> G[(SQLite snapshot)]
```
Hosted mode uses the browser's JS simulation engine and localStorage. Server mode uses Python for recurring simulated sensor updates; changes from one local operator are sent over the WebSocket and written to SQLite. This compact prototype deliberately uses HTML/CSS/JS and native Canvas instead of a build tool or large graphics dependency.

## Test
```sh
node tests/engine.test.cjs
```

## Technical limitations
- No real sensors or hardware commands, no production-grade authentication or multi-user concurrency.
- The displayed OEE is an illustrative instantaneous proxy, not formal shift-based OEE. Machine health is deterministic threshold scoring, not validated predictive AI.
- Model uploads store filename metadata; a CAD model parser/importer is not implemented.
- The twin is lightweight projected geometry, not a real robot kinematics engine.
- Browser print is the PDF-saving route; CSV export is implemented directly.
- Production requires vetted sensor limits, authenticated APIs, an industrial telemetry protocol, proper per-event storage, hardened security, and safety validation.
