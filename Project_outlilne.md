# Climate Experiment Map outline

## Topics

- **Atmosphere and albedo** covers observations of reflected sunlight and related atmospheric measurements such as aerosol extinction, particle properties, and temperature. Label flux, optical depth, and albedo distinctly.
- **Ocean and ice** covers Greenland ice-sheet melt, Antarctic ice-sheet melt, and marine enhanced rock weathering experiments. Keep Greenland and Antarctica separate so each can show its own observing coverage and products.

## Map

Arrange the evidence in three columns. Observing platforms appear at the left, measurement methods and instruments in the middle, and named datasets or products at the right. Use directional arrows for sourced connections. A measurement without a named product can end in the middle column. Give each method its own node so that different radar or optical techniques can be distinguished.

Selecting a box reveals details in a side panel. A platform shows what it is, its payload, and any known service or campaign dates. A measurement gives a short account of how it works and what it observes. A dataset shows its version, coverage, and stated limitations where the sources give those details. Platforms and datasets link to the relevant papers. On small screens the panel sits below the diagram.

Show experiments and natural events alongside the map. Each entry describes the evidence and links to its sources. Link campaigns to the observing platforms they actually used. Record when a paper uses a product as context instead of implying the product measured the phenomenon directly.

## Content structure

- Use stable IDs for topics, platforms, measurement methods, products, experiments, and references.
- Store platform-to-measurement and measurement-to-product relationships as directional links. Keep time coverage, product version, and evidence notes with the relevant records.
- Store public paper links once and reference them by ID. Use campaign dates only as operating periods for that campaign. Mark missing service dates or product links as unavailable.

## Candidate site

The static site uses a small cross-section of the existing research brief and works without a build step. The atmosphere view demonstrates shortwave flux, aerosol extinction, temperature and water vapour sounding, weather radar, and aircraft particle sampling. The ice and marine rock weathering sections are visible with empty states until repository evidence is available. Bedmap and BedMachine are examples for a future sourced ice-sheet path.

Open `index.html` locally or serve the folder with any static web host. Edit `map-data.js` to extend the catalog. Keep local research exports out of Git and use public scholarly links in the website.
