# PowerCalc Studio

**Power Electronics Topology, Electro-Thermal Loss & Magnetics Design Studio**

[简体中文](./README_CN.md) · **English**

---

**PowerCalc Studio** is an interactive browser-based engineering workbench for power electronics design. It combines **multi-topology steady-state and time-domain solvers**, **coupled electro-thermal iteration**, a dedicated **Magnetics (Inductor) Design Workbench**, **multi-parameter efficiency optimization**, and a **side-by-side comparison workspace**. It runs 100% client-side and supports both standard web deployment and offline single-bundle builds that open directly via `file://`.

## Key Features

### 6 Built-In Power Electronics Topologies

(Plugin architecture under `src/topologies/`)

| Topology | Category | Highlights & Physical Models |
| --- | --- | --- |
| **Interleaved Bidirectional Half-Bridge (Buck-Boost)** | DC-DC | Bidirectional Buck/Boost power flow, 1–8 interleaved phases ($360^\circ / N$ phase shift), FCCM & DCM (with synchronous rectification option), multi-phase ripple cancellation & DC-bus capacitor RMS stress, automatic optimal $f_{\text{sw}}$ efficiency tracking, and Web Worker 2D heatmap / parallel-coordinates optimization |
| **Resonant Cycloconverter-DAB** | DC-AC | Single-stage isolated bidirectional series-resonant cycloconverter; quasi-steady-state line-cycle decoupling + 1st/3rd/5th odd-harmonic solver, grid-tied inverter & rectifier modes, ZVS region detection, dual-timescale (line-cycle + HF microscope) waveforms, and multi-strategy control optimization |
| **High-Voltage Isolated Flyback** | DC-DC | 200–1500 V DC input range, primary series/parallel MOSFET arrays ($N_s \times N_p$), customizable multi-winding secondary outputs with selectable primary feedback winding, automatic CCM/BCM/DCM classification, and live annotated schematic |
| **HERIC Transformerless Inverter/Rectifier** | DC-AC | Bidirectional single-phase DC-AC inverter & synchronous rectifier using AC bypass switches (Q5/Q6) for zero-vector decoupling and constant $V_{\text{dc}}/2$ common-mode voltage, unipolar SPWM, and filter inductor loss/thermal analysis |
| **Secondary Series-Resonant DAB (SRDAB)** | DC-DC | Isolated bidirectional DC-DC with secondary series resonant tank ($L_r, C_r$); piecewise sinusoidal time-domain analytical solver with FHA cross-check, bidirectional auto phase-shift solving or manual SPS control, primary/secondary ZVS evaluation, and resonant capacitor peak voltage stress |
| **Non-Isolated Three-Level Inverter (NPC)** | DC-AC | Bidirectional 3-level converter supporting **TNPC** (T-type), **INPC** (diode-clamped), and **ANPC** (active NPC) variant switching & comparison; 3-phase / single-phase PD-PWM & SPWM, DC-bus & neutral-point ripple currents, HF waveforms, and coupled electro-thermal analysis |

### Core Capabilities

- **Coupled Electro-Thermal Solver** (`src/engine/thermalSolver.ts`, `src/engine/lossModel.ts`)
  - Iteratively solves junction temperatures $T_j$, temperature-dependent $R_{\text{DS(on)}}(T_j)$, copper resistivity, and core losses until thermal convergence, supporting both ambient ($R_{\text{thJA}}$) and heatsink ($R_{\text{thJC}} + R_{\text{thCS}} + R_{\text{thSA}}$) thermal networks.
- **Magnetics Design Workbench**
  - Includes a built-in catalog of **566 cores across 31 series** (`src/data/coreCatalog.json`) and **16 power ferrite/core materials** (`src/data/coreMaterials.json`).
  - Supports **Flat** and **Litz** windings with **Copper**, **Aluminum**, and **Copper-Clad Aluminum (CCA)** conductors; computes Dowell high-frequency proximity/eddy factor $F_r$, round-wire Bessel skin-effect $F_r$, Steinmetz/material-curve core loss, air-gap fringing, and window fill factor.
  - Features an **interactive SVG winding window diagram**, **DC-bias inductance roll-off curve** with customizable axis bounds, **OCP peak flux density ($B_{\max}$) saturation margin chart**, a **target-$B_{\max}$-to-inductance solver**, and hover-to-expand **Calc Reveal** formula inspection.
  - Bidirectional bridge with topology views: launch the workbench seeded from any topology's operating point and apply the resulting inductor preset back to the topology.
- **Comparison Workspace & Reporting** (`src/components/ComparisonWorkspace/`, `src/utils/comparisonExport.ts`)
  - Save snapshots from both Topology and Magnetics views into a collapsible bottom drawer, set a baseline for delta comparison, inspect ECharts comparison plots, and export formatted **CSV** or **Excel (`.xlsx`)** spreadsheets.
- **Preset Libraries, Folders & Config Snapshots** (`src/utils/configIO.ts`)
  - Factory and user-editable Scenario, MOSFET, and Inductor preset libraries with folder organization persisted in `localStorage`; export/import full or topology-scoped JSON snapshots (backward-compatible with legacy v1 design files and preset bundles).
- **Light/Dark Theme & Offline Single-File Build**
  - `npm run build` produces a self-contained IIFE bundle (`dist/index.html`) that works over `file://`; `npm run build:web` produces code-split ESM chunks for web hosting (pre-configured for GitHub Pages in `.github/workflows/deploy.yml`).

## Tech Stack

- **Frontend**: React 18, TypeScript 5, Vite 6, Tailwind CSS 3
- **Charts & Icons**: Apache ECharts 5, Lucide React
- **Spreadsheet Export**: SheetJS (`xlsx`)
- **Background Compute**: Web Worker (for 2D/multi-axis efficiency optimization sweeps)

## Getting Started

> Prerequisites: Node.js 20+ (GitHub Actions deployment uses Node 24) and npm.

```bash
# 1. Install dependencies
npm install

# 2. Start the development server
npm run dev

# 3. Type-check and build the offline file://-compatible bundle (dist/index.html)
npm run build

# 4. Type-check and build the code-split web bundle (for static hosting / GitHub Pages)
npm run build:web

# 5. Preview the production build locally
npm run preview
```

## Running Tests

The project uses Node's built-in test runner with a lightweight TypeScript loader (`scripts/ts-loader.mjs`):

```bash
# Run the default test suite configured in package.json
npm test

# Run all unit test files under tests/
node --import ./scripts/ts-loader.mjs --test tests/*.test.ts
```

## Project Structure

```text
├── .github/workflows/deploy.yml   # GitHub Pages build & deployment workflow
├── scripts/ts-loader.mjs          # Custom TypeScript loader for Node test runner
├── src/
│   ├── components/
│   │   ├── ComparisonWorkspace/   # Comparison drawer, charts & tables
│   │   ├── Dashboard/             # KPI cards, waveform/loss/thermal charts & optimizer
│   │   ├── MagneticsWorkbench/    # Inductor designer, winding window SVG & DC bias plot
│   │   └── Sidebar/               # Dynamic schema controls, device config & preset modals
│   ├── data/                      # Core catalog (coreCatalog.json) & materials (coreMaterials.json)
│   ├── engine/                    # Simulator, loss models, thermal solver, magnetics & optimizer
│   ├── presets/                   # Built-in MOSFET / inductor / scenario presets & folder logic
│   ├── topologies/                # 6 topology plugins (physics engines, schematics, custom views)
│   ├── types/                     # Shared TypeScript interfaces
│   └── utils/                     # Config snapshot I/O, CSV/XLSX export & topology-magnetics bridge
├── tests/                         # Unit tests for topology engines, magnetics, config I/O & comparison
├── index.html
├── package.json
└── vite.config.ts
```

## License

This project is licensed under the [MIT License](./LICENSE).
