# Process Flow Visualizer

A single-page front-end app for turning process documents into visual flow diagrams.

## What It Does

- Import process content by pasting text or uploading `.txt`, `.md`, or `.docx` files.
- Auto-generate a process diagram with nodes and flow connections.
- Edit node labels/types and update connection condition labels.
- Save and reopen diagrams from local browser storage.
- Export the diagram to PNG and copy share-ready metadata.
- Navigate large diagrams with zoom and drag-to-pan controls.

## How To Open

1. Open `index.html` directly in a browser, or use Live Server in VS Code.
2. Use the sample selector or paste your own process text.
3. Click **Generate Diagram**.

No build step or server is required.

## Feature Coverage

- P1: Import and auto-generate process diagram.
- P2: Edit/customize, save, export, and share.
- P3: Zoom and pan for complex diagrams.

## Technical Notes

- Built with semantic HTML, modern CSS, and vanilla JavaScript.
- Uses `mammoth` via CDN for `.docx` text extraction in the browser.
- Data persistence uses `localStorage`.
