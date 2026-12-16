# Neurelle demo

A small public demo of Neurelle, a research assistant for brain imaging. Ask a question, approve a job, watch it run on a mini cluster and read the result with its caveats.

It is a static site: no server, no API key, no build step, no third-party scripts.

## What is real and what is simulated

| Part | Status |
| --- | --- |
| Data | Real and public (see below) |
| Statistics | Real. They run in your browser and are tested against SciPy and scikit-learn |
| Cluster scheduler | Simulated: 2 nodes, 8 CPUs, 32 GB, an allocation budget, arrays, backfill, time limits |
| Cluster jobs | Real work: each running task is a Web Worker |
| Chat | Scripted: five questions matched by keyword. No language model runs here |

This repository does not contain the full app's source or any private research data.

## Run it

```bash
npm start
```

Then open http://localhost:8790. Run the tests with `npm test` (Node 22 or newer).

## Files

- `js/stats.js`: permutation tests and cross-validated ridge regression
- `js/sched.js`: the scheduler
- `js/worker.js`: one array task
- `js/app.js`, `js/charts.js`: the interface
- `tools/export_data.py`: how `data/` was made
- `tests/reference.json`: Python's answers, which the JavaScript must match

The connection tests here correct with the strongest result in each shuffle (family-wise error). `tests/reference.json` also holds false-discovery-rate counts, a more lenient correction, so those counts are higher.

## Data and credits

- **OpenNeuro ds000228** (CC0). Richardson H, Lisandrelli G, Riobueno-Naylor A, Saxe R (2018). Development of the social brain from age three to twelve years. *Nature Communications* 9:1027. doi:10.18112/openneuro.ds000228.v1.1.1. Preprocessed runs from nilearn's `development_fmri`.
- **dHCP volumetric atlas** (CC BY 4.0). Schuh A, Makropoulos A, Robinson EC, et al. (2018). Unbiased construction of a temporally consistent morphological atlas of neonatal brain development. doi:10.1101/251512. Changed here: region volumes were summed into structures.
- **MSDL atlas**. Varoquaux G, et al. (2011). Multi-subject dictionary learning to segment an atlas of brain spontaneous activity. Only region and network names are included.

For demonstration only. Not for diagnosis.
