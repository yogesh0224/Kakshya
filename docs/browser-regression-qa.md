# Initial real-browser regression gate (#149)

Run against a migrated test PostgreSQL database and a locally running Django/Vite pair:

\`\`\`sh
pip install playwright==1.56.0
python -m playwright install chromium
# seed CI Teacher and CI Learner fixtures only in an isolated test DB
python tests/browser_smoke.py
\`\`\`

CI starts real Django and Vite servers and seeds **two non-staff** accounts: a server-approved teacher and an ordinary learner. Chromium checks anonymous public layout at 390, 768 and 1440px, a 200% zoom capture, mobile keyboard Escape/focus restoration, auth invalid/500 handling, login for both accounts, server-authoritative teaching entitlement and direct non-staff rejection from an admin endpoint. Screenshots are workflow artifacts.

This **does not complete #149**: browser automation must still cover class create/join/approval, material sharing, live ink lifecycle, ending/review, heavy PDF/PPTX, network throttling, 403/500 across protected screens, multiple-tab collaboration, wider keyboard/a11y scans and visual approval. No accessibility claim beyond the checks scripted here. Keep the issue open.
