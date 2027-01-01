# Independent encrypted backup rehearsal

This is a rehearsal. No schedule, production connection, bucket access, public endpoint, backup upload or automatic deletion is configured. The destination is an operator-mounted directory. Separate directories on one machine only simulate independent storage.

## Reproduce the test

The Encrypted recovery rehearsal workflow builds a PostgreSQL 18 image with the application dependencies. The test container runs with networking disabled and a read-only checkout. Its loopback databases, passwordless test keys and disposable accounts must stay inside that isolated container. It does not receive a GitHub token or any production credentials. No archive or key is uploaded.

The test seeds the existing classroom fixture, captures a quiet database and media directory, seals them, verifies the archive with public keys, stops the source database and moves the original media and dump aside. It decrypts the separate copy with the recovery key, restores into a new database cluster and checks exact teaching files, lesson content, ink and permissions. The container is removed on exit. The image build requires network access to install packages.

For the fast tests, run the following with a temporary directory outside the checkout.

    python -B -m unittest discover -s tests -p 'test_keop_backup_*.py'

These tests include doubles. Only the isolated workflow exercises the real database and encryption together.

## Publishing a verified capture in a lab

Use a single writer. Prepare private, disjoint source, scratch, archive, ledger and key directories outside Git. Keep the plaintext source and scratch on encrypted storage. Confirm the intended archive is mounted before each run. Verify the destination belongs to a different failure domain. A directory check cannot prove either condition.

The writer needs the signing key and the public recovery key. The verifier needs the public keys only. Keep the private recovery key separately, with a tested recovery procedure. Never use the disposable keys from the tests. Supply the expected commit and media inventory digest independently from the original capture. The capture must be less than 26 hours old by default.

    python -B -m scripts.keop_backup_publish \
      --source "$CAPTURE" --staging "$SCRATCH" --destination "$ARCHIVE" \
      --ledger "$NEW_LEDGER" --initialize --commit "$COMMIT" \
      --inventory-sha256 "$INVENTORY_SHA256" --gpg "$GPG" \
      --writer "$SIGNING_HOME" --verifier "$PUBLIC_HOME" \
      --signer "$SIGNER_FINGERPRINT" --recipient "$RECOVERY_FINGERPRINT"

Use --initialize only once on an empty archive. Record the returned index_sha256 outside the writer and archive. For later captures choose a fresh ledger filename and replace --initialize with --previous "$LAST_LEDGER" --previous-sha256 "$TRUSTED_DIGEST". Keep all previous ledgers. Each append verifies the entire archive, so account for read costs and runtime. Plan archive rotation before the existing 400-generation limit.

A failure may leave an incomplete copy or an untrusted new ledger. Stop, keep the last trusted digest and reconcile those files against the last known good generation. Never auto-reset the ledger. No automatic pruning is implemented. The per-run check verifies integrity and freshness. Use the separate archive audit and watchdog for historical retention and missed jobs.

## Before activation

Choose a destination and confirm access restrictions, encryption, available space and retention. Arrange a consistent production capture covering PostgreSQL and every media object including previews. The development capture command only accepts local databases. Do not point it at a tunnel to production. Provider exports require separate validation and coordination of writes. Confirm recovery of application secrets and database roles separately.

Test recovery from that actual destination in an isolated environment. Measure time to restore and latest recovered write. Set a daily schedule and independent failure alerts only after those tests and approval. A successful synthetic run establishes neither production coverage nor a recovery time guarantee.
