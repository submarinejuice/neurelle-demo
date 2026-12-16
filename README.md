# Neurelle demo

This is a terrible, boiled down, obliterated, heretic, terrible terrible horrible smallest bite sized version of the real neurelle, since I cannot really share that with the public just yet. Enjoy this simulation haha. I will update this repo soon with a PUBLIC demo once I get the architecture approved. If you're a potential employer, just know neurelle (actual vers) is on par with Hermes. Wish this and my quantum government projects could be public. I promise im not LARPING. 

A public demo of Neurelle, a research assistant for brain imaging. Ask a question, approve a job, watch it run on a mini cluster and read the result with its caveats. Around that it has paper search, research briefings, notes, a cohort builder, 3D brain views, a model comparison, a notebook, a calendar, memory and an activity log.

**Live: https://submarinejuice.github.io/neurelle-demo/**

It is a static site: no server, no API key, no build step, no third-party scripts.

## What is real and what is simulated

| Part | Status |
| --- | --- |
| Data | Real and public (see below) |
| Statistics and prediction models | Real. They run in your browser and are tested against SciPy and scikit-learn |
| Cluster scheduler | Simulated: 2 nodes, 8 CPUs, 32 GB, an allocation budget, arrays, backfill, time limits |
| Cluster jobs | Real work: each running task is a Web Worker |
| Papers and Deep Research | Live searches. Briefings are exact quotes from abstracts, with no model writing |
| Example papers and saved research runs | Real, from the full app. 12 open-access papers with a model's notes and checked quotes, and 3 research runs shortened by hand |
| Embeddings | Real vectors and matches from the full app's search model, worked out ahead of time |
| Brain views | Real: a public defaced scan, a newborn atlas surface and group connectomes |
| Notebook | Real JavaScript, run in a worker. The full app runs Python |
| Notes, memory, calendar, tickets | Real, saved only in your browser |
| Chat and parallel agents | Scripted: questions are matched by keyword. No language model runs here |

The "All abilities" page in the demo also lists what only the full app does, such as open-ended chat, tractography and files on a real cluster.

## What leaves your browser

Paper searches go to PubMed, iCite and Crossref. Repository lookups go to GitHub. Nothing else is sent, and there is no tracking.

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
- `js/app.js`: chat, jobs, cluster and data pages
- `app.css`, `js/theme.js`: the full app's own look, with its four colour themes
- `js/panels.js`: every other page
- `js/papers.js`: paper search, ranking and quoting
- `js/library.js`: example papers, saved runs and the embeddings screen
- `js/brain3d.js`, `js/charts.js`, `js/graph.js`: 3D views, charts and graphs
- `js/kernel.js`: the notebook
- `tools/export_data.py`: how the tables and scan in `data/` were made
- `tools/export_mesh.py`: how the 3D atlas was made
- `tests/reference.json`: Python's answers, which the JavaScript must match

The connection tests here correct with the strongest result in each shuffle (family-wise error). `tests/reference.json` also holds false-discovery-rate counts, a more lenient correction, so those counts are higher.

## Data and credits

- **OpenNeuro ds000228** (CC0). Richardson H, Lisandrelli G, Riobueno-Naylor A, Saxe R (2018). Development of the social brain from age three to twelve years. *Nature Communications* 9:1027. doi:10.18112/openneuro.ds000228.v1.1.1. Preprocessed runs from nilearn's `development_fmri`.
- **dHCP volumetric atlas** (CC BY 4.0). Schuh A, Makropoulos A, Robinson EC, et al. (2018). Unbiased construction of a temporally consistent morphological atlas of neonatal brain development. doi:10.1101/251512. Changed here: region volumes were summed into structures, and the 40-week surfaces were simplified and joined into one file.
- **MSDL atlas**. Varoquaux G, et al. (2011). Multi-subject dictionary learning to segment an atlas of brain spontaneous activity. Only region names, network names and region center points are included.
- **Example papers** (all CC BY). Abstracts, short quotes and passage excerpts in `data/examples.json` and `data/embeddings.json` come from these papers. Excerpts are shortened and line breaks are removed.
  - Richardson 2018. Development of the social brain from age three to twelve years. *Nature communications*. doi:10.1038/s41467-018-03399-2
  - Edwards 2022. The Developing Human Connectome Project Neonatal Data Release. *Frontiers in neuroscience*. doi:10.3389/fnins.2022.886772
  - Taoudi-Benchekroun 2022. Predicting age and clinical risk from the neonatal connectome. *NeuroImage*. doi:10.1016/j.neuroimage.2022.119319
  - Fitzgibbon 2020. The developing Human Connectome Project (dHCP) automated resting-state functional processing framework for newborn infants. *NeuroImage*. doi:10.1016/j.neuroimage.2020.117303
  - Eyre 2021. The Developing Human Connectome Project: typical and disrupted perinatal functional connectivity. *Brain : a journal of neurology*. doi:10.1093/brain/awab118
  - Ciarrusta 2022. The developing brain structural and functional connectome fingerprint. *Developmental cognitive neuroscience*. doi:10.1016/j.dcn.2022.101117
  - Baxter 2021. Functional and diffusion MRI reveal the neurophysiological basis of neonates' noxious-stimulus evoked brain activity. *Nature communications*. doi:10.1038/s41467-021-22960-0
  - Marek 2022. Reproducible brain-wide association studies require thousands of individuals. *Nature*. doi:10.1038/s41586-022-04492-9
  - Luppi 2024. Systematic evaluation of fMRI data-processing pipelines for consistent functional connectomics. *Nature communications*. doi:10.1038/s41467-024-48781-5
  - Dafflon 2022. A guided multiverse study of neuroimaging analyses. *Nature communications*. doi:10.1038/s41467-022-31347-8
  - Lerma-Usabiaga 2020. A validation framework for neuroimaging software: The case of population receptive fields. *PLoS computational biology*. doi:10.1371/journal.pcbi.1007924
  - Wang 2024. Continuous evaluation of denoising strategies in resting-state fMRI connectivity using fMRIPrep and Nilearn. *PLoS computational biology*. doi:10.1371/journal.pcbi.1011942

For demonstration only. Not for diagnosis.
