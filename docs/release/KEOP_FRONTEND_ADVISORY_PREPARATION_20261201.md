# Frontend advisory remediation preparation — 2026-12-01

Base 87a394c1395b1fff9992f8866039c507983aa489. Owner npm audit reports four moderate affected packages, zero high/critical: GHSA-rj75-hqrm-r3gf postcss-selector-parser <6.1.5; GHSA-wrjc-x8rr-h8h6 and GHSA-337j-9hxr-rhxg react-router <7.18.0 with react-router-dom affected transitively; GHSA-8g5g-mxqh-grgj vite 6.4.4. Scout unavailable (authentication required; exit 1), no whole-image scan result. Previous Python audit fix owner-reported verified.

Current package-lock: react-router-dom/react-router 6.30.6, parser 6.1.4, Vite 6.4.4. SPA uses createBrowserRouter with a single wildcard data-router root and descendant Routes; v7_relativeSplatPath and v7_startTransition already enabled. InstitutionPage uses useBlocker and shouldBlockInstitutionHistory. New three Node tests exercise actual installed router deep-link matching, dirty POP cancel/proceed, and clean POP/absolute navigation. Tests do not mount React components, prove authorization, or substitute for browser acceptance. No package manifest/lock/runtime changes in this preparation slice; no dependency vulnerability fixed yet. New tests not executed here. Expected 169 standalone Python / 649 frontend after source verifier.

Registry metadata unavailable in this session. Do not hand-author integrity hashes or use npm audit fix --force. On existing local checkout, fast-forward with local edits preserved. If package.json and package-lock.json have no unrelated changes, run:

    npm install --package-lock-only --ignore-scripts --save-exact react-router-dom@7.18.7
    npm install --package-lock-only --ignore-scripts --save-dev --save-exact vite@6.4.5
    npm update postcss-selector-parser --package-lock-only --ignore-scripts
    npm audit --package-lock-only --json

Review full resulting manifest, lockfile and audit before committing (resolver may select other transitive changes; confirm actual versions and compatibility). v7 removes v6 future flags; remove obsolete options in App.jsx as part of coordinated migration and review any tests using flags. Keep public/protected route tree unchanged; validate login/return path, role guards, QR/PIN, institution dirty Back/Forward, teaching workspace, replay, deep links, logout, and service worker/navigation with real browser. React 18 and Node 20 baseline retained unless evidence requires otherwise. Source Docker verifier uses git archive of committed HEAD; it will not verify uncommitted lockfile edits. No new database/worktree, provider changes or deployment. Release HOLD.
