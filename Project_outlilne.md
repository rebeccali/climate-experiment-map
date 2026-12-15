# Climate Experiment Map outline

## Topics

- **Atmosphere and albedo** covers observations of reflected sunlight and related atmospheric measurements such as aerosol extinction, particle properties, and temperature. Label flux, optical depth, and albedo distinctly.
- **Ocean and ice** covers Greenland ice-sheet melt, Antarctic ice-sheet melt, and marine enhanced rock weathering experiments. Keep Greenland and Antarctica separate so each can show its own observing coverage and products.

## Map

Arrange the evidence in four columns for observing platforms, measurements, experiments and natural events, and datasets. Use directional arrows for sourced connections. Direct dataset links can bypass the event column. Dashed arrows show study context, such as a dataset used to analyse an event. Give each measurement method its own node so that different radar or optical techniques can be distinguished.

Selecting a box opens a side panel. A platform shows its service dates, contributors, and papers. A measurement explains how it works, what it can measure, and where to learn more. A dataset shows a one-sentence summary, the product website, and papers. An event describes the evidence and links to its papers.

Filter the diagram by one or several topic tags. Admins use + to add a record, − to remove a selected record, and Connect or an arrow handle to draw links. The server stores shared edits and their revision history.

## Content structure

- Use stable IDs for topics, platforms, measurement methods, products, experiments, and references.
- Store platform-to-measurement and measurement-to-product relationships as directional links. Keep time coverage, product version, and evidence notes with the relevant records.
- Store public paper links once and reference them by ID. Use campaign dates only as operating periods for that campaign. Mark missing service dates or product links as unavailable.

## Candidate site

The static site uses a small cross-section of the existing research brief and works without a build step. The atmosphere view demonstrates shortwave flux, aerosol extinction, temperature and water vapour sounding, weather radar, and aircraft particle sampling. The ice and marine rock weathering sections are visible with empty states until repository evidence is available. Bedmap and BedMachine are examples for a future sourced ice-sheet path.

Serve the static files for a read-only view, or run the admin-enabled server described in the README. The seed graph lives in `seed-graph.json` and its paper catalog lives in `map-data.js`. Keep local research exports out of Git and use public scholarly links in the website.
