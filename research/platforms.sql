PRAGMA foreign_keys = ON;
BEGIN;

INSERT INTO sources VALUES
    ('loeb-continuity', 'paper', 'Continuity in Top-of-Atmosphere Earth Radiation Budget Observations', 2024, '10.1175/JCLI-D-24-0180.1', 'https://journals.ametsoc.org/view/journals/clim/37/23/JCLI-D-24-0180.1.xml'),
    ('wang-sage', 'paper', 'Validation of SAGE III/ISS Solar Occultation Ozone Products With Correlative Satellite and Ground-Based Measurements', 2020, '10.1029/2020JD032430', 'https://agupubs.onlinelibrary.wiley.com/doi/full/10.1029/2020JD032430'),
    ('kovilakam-omps', 'paper', 'OMPS-LP aerosol extinction coefficients and their applicability in GloSSAC', 2025, '10.5194/acp-25-535-2025', 'https://acp.copernicus.org/articles/25/535/2025/'),
    ('crum-wsr88d', 'paper', 'The WSR-88D and the WSR-88D Operational Support Facility', 1993, '10.1175/1520-0477(1993)074<1669:TWATWO>2.0.CO;2', 'https://journals.ametsoc.org/doi/pdf/10.1175/1520-0477%281993%29074%3C1669%3ATWATWO%3E2.0.CO%3B2'),
    ('homeyer-gridrad', 'paper', 'A 22-Year Evaluation of Convection Reaching the Stratosphere Over the United States', 2021, '10.1029/2021JD034808', 'https://agupubs.onlinelibrary.wiley.com/doi/full/10.1029/2021JD034808'),
    ('gridrad-data', 'catalog', 'GridRad Data Coverage and Variables', NULL, NULL, 'https://gridrad.org/data.html');

INSERT INTO findings VALUES
    ('ebaf-overlap-calibration', 'albedo', 'processing', 'The EBAF transition analysis used the overlap between missions to estimate regional climatological adjustments and anchor the Terra-only and NOAA-20 periods to the combined Terra–Aqua period.', 'Top-of-atmosphere flux series and CERES instrument transitions', 'This adjustment applies to the processed climate record.'),
    ('iss-sage-spectrometry', 'atmosphere', 'instrument', 'SAGE III on the ISS scans the Sun during sunrise and sunset. It measures transmitted light at multiple wavelengths and uses the measurements to retrieve vertical profiles of trace gases and aerosol extinction.', 'SAGE III/ISS solar occultation', 'The cited validation study examines ozone in version 5.1.'),
    ('sage-aerosol-v53-research-use', 'atmosphere', 'research_use', 'Kovilakam and colleagues used version 5.3 SAGE III/ISS aerosol extinction profiles as a comparison for OMPS limb-profiler retrievals.', 'Stratospheric aerosol extinction and GloSSAC', NULL),
    ('nexrad-volume-scans', 'atmosphere', 'instrument', 'The NEXRAD WSR-88D network uses Doppler weather radars with repeated volume scans. Multiple elevation angles resolve the vertical structure of echoes.', 'Operational U.S. WSR-88D network', NULL),
    ('gridrad-nexrad-partition', 'atmosphere', 'processing', 'GridRad v3.1 merges NEXRAD Level II observations into hourly three-dimensional reflectivity grids. The archive covers 1995–2017.', 'Most of the contiguous United States', 'The Homeyer and Bowman analysis used the 1996–2017 subset.');

INSERT INTO evidence VALUES
    ('ebaf-overlap-calibration', 'loeb-continuity', 'Abstract and discussion of overlapping missions'),
    ('ebaf-overlap-calibration', 'ceres-ed421', 'Edition change and platform coverage'),
    ('iss-sage-spectrometry', 'wang-sage', 'Section 2.1, Instrument and Retrieval Overview'),
    ('sage-aerosol-v53-research-use', 'kovilakam-omps', 'SAGE III/ISS data description and version 5.3 statement'),
    ('nexrad-volume-scans', 'crum-wsr88d', 'WSR-88D system and volume coverage descriptions'),
    ('gridrad-nexrad-partition', 'homeyer-gridrad', 'Section 2.1, Radar Data'),
    ('gridrad-nexrad-partition', 'gridrad-data', 'Temporal coverage table');

INSERT INTO map_targets VALUES
    ('ebaf-overlap-calibration', 'ceres-platforms', 'ceres-radiometer'),
    ('ebaf-overlap-calibration', 'terra', 'ceres-radiometer'),
    ('ebaf-overlap-calibration', 'aqua', 'ceres-radiometer'),
    ('ebaf-overlap-calibration', 'noaa-20', 'ceres-radiometer'),
    ('ebaf-overlap-calibration', 'ceres-radiometer', 'ebaf'),
    ('iss-sage-spectrometry', 'iss', 'occultation'),
    ('sage-aerosol-v53-research-use', 'sage', ''),
    ('nexrad-volume-scans', 'nexrad', 'weather-radar'),
    ('gridrad-nexrad-partition', 'weather-radar', 'gridrad');

COMMIT;
