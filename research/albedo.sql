PRAGMA foreign_keys = ON;
BEGIN;

CREATE TABLE IF NOT EXISTS sources (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('paper', 'technical_document', 'catalog')),
    title TEXT NOT NULL,
    year INTEGER,
    doi TEXT UNIQUE,
    url TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS findings (
    id TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('instrument', 'processing', 'derived_observation', 'interpretation', 'model_estimate', 'research_use')),
    statement TEXT NOT NULL,
    scope TEXT NOT NULL,
    qualification TEXT
);

CREATE TABLE IF NOT EXISTS evidence (
    finding_id TEXT NOT NULL REFERENCES findings(id),
    source_id TEXT NOT NULL REFERENCES sources(id),
    locator TEXT NOT NULL,
    PRIMARY KEY (finding_id, source_id, locator)
);

CREATE TABLE IF NOT EXISTS map_targets (
    finding_id TEXT NOT NULL REFERENCES findings(id),
    node_id TEXT NOT NULL,
    related_node_id TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (finding_id, node_id, related_node_id)
);

INSERT INTO sources VALUES
    ('loeb-ebaf', 'paper', 'CERES Energy Balanced and Filled Top-of-Atmosphere Edition 4.0 Data Product', 2018, '10.1175/JCLI-D-17-0208.1', 'https://ceres.larc.nasa.gov/documents/pdfs/Loeb_JCLIM_EBAF_ed4_2018_01.pdf'),
    ('ceres-ed421', 'technical_document', 'CERES EBAF Editions 4.2 and 4.2.1 Data Quality Summary', 2025, NULL, 'https://ceres.larc.nasa.gov/documents/DQ_summaries/CERES_EBAF_Ed4.2_DQS.pdf'),
    ('ceres-platforms', 'catalog', 'NASA CERES General Product Information', NULL, NULL, 'https://ceres.larc.nasa.gov/data/general-product-info/'),
    ('ceres-ebaf-toa', 'catalog', 'CERES EBAF TOA Monthly Means Edition 4.2.1', NULL, '10.5067/TERRA-AQUA-NOAA20/CERES/EBAF-TOA_L3B004.2.1', 'https://catalog.data.gov/dataset/ceres-energy-balanced-and-filled-ebaf-toa-monthly-means-data-in-netcdf-edition4-2-1'),
    ('goessling-albedo', 'paper', 'Recent global temperature surge intensified by record-low planetary albedo', 2025, '10.1126/science.ada7280', 'https://epic.awi.de/id/eprint/59831/1/adq7280_Merged_AcceptedVersion_v20241206.pdf'),
    ('chen', 'paper', 'Large Particle Size and Thick Coating Influence Pyrocumulonimbus Smoke Radiative Forcing and Stratospheric Warming: Insights From the 2019–2020 Australian Megafires', 2026, '10.1029/2025GL119099', 'https://agupubs.onlinelibrary.wiley.com/doi/full/10.1029/2025GL119099');

INSERT INTO findings VALUES
    ('terra-ceres', 'albedo', 'instrument', 'Terra carries CERES FM1 and FM2. NASA dates the start of FM1 observations to February 2000.', 'Terra launch in December 1999 and CERES instrument record', 'Instrument observation start differs from the March 2000 start of EBAF monthly coverage.'),
    ('aqua-ceres', 'albedo', 'instrument', 'Aqua carries CERES FM3 and FM4. NASA dates the start of FM3 observations to June 2002.', 'Aqua launch in May 2002 and CERES instrument record', NULL),
    ('noaa20-ceres', 'albedo', 'instrument', 'NOAA-20 carries CERES FM6. NASA dates the start of observations to January 2018.', 'NOAA-20 launch in November 2017 and CERES instrument record', 'FM6 began acquiring data before its contribution to EBAF began.'),
    ('ceres-shortwave-flux', 'albedo', 'processing', 'CERES measures broadband shortwave radiance over 0.3–5 µm. Angular distribution models convert viewing-direction radiance to reflected shortwave flux.', 'CERES Edition 4.0 top-of-atmosphere processing', 'Radiance is the instrument observation. Flux is a derived quantity.'),
    ('ebaf-platform-transition', 'albedo', 'processing', 'The Edition 4.2.1 EBAF series uses Terra and Aqua data in its earlier record and switches to NOAA-20 in April 2022.', 'EBAF monthly top-of-atmosphere flux, global 1° grid', 'The earliest segment uses Terra alone. Platform lineage is edition-specific.'),
    ('planetary-albedo-from-flux', 'albedo', 'processing', 'Planetary albedo is the ratio of reflected shortwave flux to incident solar flux at the top of the atmosphere.', 'Global-mean planetary albedo from CERES fluxes', 'The ratio includes reflection by the surface, clouds and atmosphere.'),
    ('albedo-low-2023', 'albedo', 'derived_observation', 'CERES satellite data and ERA5 reanalysis showed an exceptional reduction in global planetary albedo in 2023.', '2023 global anomaly relative to 2001–2022', 'ERA5 is a separate reanalysis used alongside the satellite record.'),
    ('low-cloud-contribution-2023', 'albedo', 'interpretation', 'The study links much of the 2023 planetary albedo reduction to reduced low cloud cover.', '2023 global anomaly, with pronounced patterns in northern mid-latitudes and the tropics', 'The analysis does not resolve the causes of the cloud changes.'),
    ('absorbed-solar-warming-2023', 'albedo', 'model_estimate', 'A two-layer energy balance model estimates 2023 temperature responses of 0.25 K with CERES absorbed solar radiation and 0.16 K with ERA5.', 'Global 2023 mean, using counterfactual integrations initialized in December 2020', 'These estimates depend on the model and counterfactual baseline.'),
    ('black-summer-ebaf-comparison', 'albedo', 'research_use', 'Chen and colleagues derived shortwave flux anomalies from monthly EBAF Edition 4.1 and compared them with estimated smoke radiative forcing.', '2019–2020 Australian smoke event, CERES Level 3 monthly 1° fields', 'The observed flux anomaly and simulated smoke-only forcing need not match because other atmospheric changes can affect the observations.');

INSERT INTO evidence VALUES
    ('terra-ceres', 'ceres-platforms', 'CERES spacecraft and instrument record table, Terra FM1 and FM2'),
    ('aqua-ceres', 'ceres-platforms', 'CERES spacecraft and instrument record table, Aqua FM3 and FM4'),
    ('noaa20-ceres', 'ceres-platforms', 'CERES spacecraft and instrument record table, J01 FM6'),
    ('ceres-shortwave-flux', 'loeb-ebaf', 'Section 2, CERES observations and radiance-to-flux processing'),
    ('ebaf-platform-transition', 'ceres-ed421', 'Edition 4.2.1 data sources and edition changes'),
    ('ebaf-platform-transition', 'ceres-ebaf-toa', 'Dataset description and DOI'),
    ('planetary-albedo-from-flux', 'goessling-albedo', 'Figure S1i, climatology and definition'),
    ('albedo-low-2023', 'goessling-albedo', 'Figure 1b–c and accompanying text'),
    ('low-cloud-contribution-2023', 'goessling-albedo', 'Figure 2d–f and accompanying text'),
    ('absorbed-solar-warming-2023', 'goessling-albedo', 'Figure 2a and supplementary energy balance model sensitivity analysis'),
    ('black-summer-ebaf-comparison', 'chen', 'Section 2.1 and Figure 3c–d');

INSERT INTO map_targets VALUES
    ('terra-ceres', 'terra', 'ceres-radiometer'),
    ('aqua-ceres', 'aqua', 'ceres-radiometer'),
    ('noaa20-ceres', 'noaa-20', 'ceres-radiometer'),
    ('ceres-shortwave-flux', 'ceres-radiometer', 'ebaf'),
    ('ebaf-platform-transition', 'ebaf', ''),
    ('planetary-albedo-from-flux', 'ceres-radiometer', ''),
    ('albedo-low-2023', 'low-albedo-2023', 'ebaf'),
    ('low-cloud-contribution-2023', 'low-albedo-2023', ''),
    ('absorbed-solar-warming-2023', 'low-albedo-2023', ''),
    ('black-summer-ebaf-comparison', 'black-summer', 'ebaf');

INSERT INTO sources VALUES
    ('minnis-pinatubo', 'paper', 'Radiative Climate Forcing by the Mount Pinatubo Eruption', 1993, '10.1126/science.259.5100.1411', 'https://www-angler.larc.nasa.gov/manuscripts/pdffiles/Minnis.etal.Sci.93.pdf'),
    ('erbs-mission', 'technical_document', 'NASA Earth Radiation Budget Satellite Mission', NULL, NULL, 'https://science.nasa.gov/mission/erbs/'),
    ('erbe-s10n', 'catalog', 'ERBS Wide-field-of-view Nonscanner Observations, Edition 4.1', NULL, NULL, 'https://catalog.data.gov/dataset/earth-radiation-budget-through-earth-radiation-budget-satellite-wide-field-of-view-nonscan-f1621');

INSERT INTO findings VALUES
    ('erbs-erbe-instrument', 'albedo', 'instrument', 'ERBS carried an ERBE wide-field nonscanning radiometer used to measure reflected sunlight and emitted thermal radiation.', 'ERBS mission, October 1984 to October 2005', NULL),
    ('erbe-archive-lineage', 'albedo', 'processing', 'The S-10N Edition 4.1 regional archive reprocesses wide-field ERBS nonscanner observations into radiation fluxes.', 'ERBS wide-field-of-view regional flux record', 'The Pinatubo study predates this edition.'),
    ('pinatubo-shortwave-response', 'albedo', 'derived_observation', 'ERBE measurements showed a rise in reflected shortwave flux after the June 1991 Pinatubo eruption. The shortwave cooling contribution increased relative to the longwave contribution through September 1991.', 'First months after the eruption, from ERBS wide-field measurements', 'The published anomalies were derived from instrument observations and estimates of background conditions.');

INSERT INTO evidence VALUES
    ('erbs-erbe-instrument', 'erbs-mission', 'Mission Overview and launch and retirement dates'),
    ('erbs-erbe-instrument', 'minnis-pinatubo', 'Observations'),
    ('erbe-archive-lineage', 'erbe-s10n', 'Dataset description'),
    ('pinatubo-shortwave-response', 'minnis-pinatubo', 'Abstract and Observations');

INSERT INTO map_targets VALUES
    ('erbs-erbe-instrument', 'erbs', 'erbe-nonscanner'),
    ('erbe-archive-lineage', 'erbe-nonscanner', 'erbe-s10n'),
    ('pinatubo-shortwave-response', 'erbe-nonscanner', 'pinatubo');

CREATE TABLE IF NOT EXISTS finding_values (
    finding_id TEXT NOT NULL REFERENCES findings(id),
    quantity TEXT NOT NULL,
    basis TEXT NOT NULL,
    value REAL NOT NULL,
    unit TEXT NOT NULL,
    PRIMARY KEY (finding_id, quantity, basis)
);

INSERT INTO finding_values VALUES
    ('absorbed-solar-warming-2023', 'global temperature response', 'CERES absorbed solar radiation', 0.25, 'K'),
    ('absorbed-solar-warming-2023', 'global temperature response', 'ERA5 absorbed solar radiation', 0.16, 'K');

COMMIT;
