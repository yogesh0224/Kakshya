# PowerPoint PDF previews (first vertical slice)

Kakshya currently approximates complex PPTX layouts in HTML. That fallback can
overlap fonts and text. A PDF export from PowerPoint or LibreOffice preserves
the original page composition much more reliably.

## How to enable one private deck

1. Apply Django migration `python manage.py migrate`.
2. Find the uploaded **library asset ID** (not the class resource ID).
3. Export the exact, unchanged deck to PDF using PowerPoint's Export action,
   or render in an isolated, network-disabled worker container.
4. From the trusted backend environment run:

   `python manage.py import_pptx_pdf --asset-id YOUR_ASSET_UUID --pdf /secure/path/deck.pdf`

The importer checks PDF magic, size <=60 MiB, original PPTX slide count and
per-slide aspect. It records a source digest and stores the export privately.

Django serves the PDF only after checking the existing class membership,
material visibility, and, for institution reviewers, the saved lesson scope.
PDF.js uses the existing annotation stage; it does not rewrite saved strokes.

Until a verified PDF is registered, the original PPTX HTML preview remains
available. The private PDF is **not** exposed through public media URLs.
Reopen the lesson after importing to refresh the in-memory preview manifest.

## Deployment boundary

This slice does not launch LibreOffice from a Django request, automatically
queue document conversion, or package a hardened renderer. Automating this
requires a nonroot conversion container with network disabled, a read-only
root filesystem, bounded memory/CPU/time/output, macro/external-link
restrictions, no credentials, and a private artifact ingestion path.

Do not run conversion against untrusted uploads on a shared Django server.
Keep the fallback in place until the isolated worker is deployed and tested.
