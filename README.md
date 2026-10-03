# Kakshya — Teacher Home UI

This repository currently contains the first production-style frontend screen for Kakshya: the **Teacher Home / Teaching Day** page.

## Direction
The page intentionally avoids the generic AI/SaaS dashboard pattern:
- no decorative hero background
- no “Good morning” greeting headline
- no KPI card row
- schedule-first hierarchy
- next class is the dominant action
- prepared teaching resources are visible before class
- clean neutral canvas with deliberate blue / green / red / amber states
- responsive teacher workspace

## Stack
- React
- TypeScript
- Vite
- Tailwind CSS
- Lucide React

## Run locally
```bash
npm install
npm run dev
```

Then open the local Vite URL.

## Build
```bash
npm run build
npm run preview
```

## Current scope
Only the Teacher Home page is implemented intentionally. The rest of Kakshya should be built page-by-page after this visual and UX direction is approved.
