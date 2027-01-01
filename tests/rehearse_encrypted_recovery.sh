#!/usr/bin/env bash
# Only for the disposable, network-isolated CI image. No host credentials.
set -euo pipefail
umask 077
[[ -f /.dockerenv && "$PWD" == /work && "${REHEARSAL_COMMIT:-}" =~ ^[a-f0-9]{40}$ ]]
export PATH="/opt/rehearsal/bin:/usr/lib/postgresql/18/bin:$PATH"
export PYTHONDONTWRITEBYTECODE=1 TMPDIR=/tmp
root=$(mktemp -d)
pgdata=$(mktemp -d)
chown postgres:postgres "$pgdata"
gosu postgres initdb -D "$pgdata" -U kakshya -A trust --no-locale -E UTF8 >/dev/null
gosu postgres pg_ctl -D "$pgdata" -o "-k $pgdata -h 127.0.0.1" -w start
export PGHOST=127.0.0.1 PGUSER=kakshya PGPORT=5432
export POSTGRES_HOST="$PGHOST" POSTGRES_USER="$PGUSER" POSTGRES_PORT="$PGPORT"
export POSTGRES_DB=kakshya_test POSTGRES_PASSWORD=synthetic
export DJANGO_DEBUG=1 DJANGO_SECRET_KEY=disposable-rehearsal-only
export DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1 DJANGO_SECURE_SSL_REDIRECT=0
export DJANGO_EMAIL_BACKEND=django.core.mail.backends.locmem.EmailBackend
export KAKSHYA_STORAGE_BACKEND=local KAKSHYA_DATABASE_BACKEND=postgresql
export KAKSHYA_REDIS_URL="" KAKSHYA_EDGE_SECRET="" KAKSHYA_RECOVERY_REHEARSAL=1
export KAKSHYA_MEDIA_ROOT="$root/media"
mkdir "$root"/{media,stage,archive,index,writer,reader,monitor,restored}
python -B -m unittest discover -s tests -p 'test_keop_backup_*.py'
python -B tests/rehearse_keop_backup_seal.py "$(command -v gpg)"
createdb kakshya_test
python backend/manage.py migrate --noinput --verbosity 0
python tests/recovery_rehearsal_fixture.py seed
printf '127.0.0.1:5432:kakshya_test:kakshya:synthetic\n' > "$root/pass"
python -m scripts.keop_backup_capture --confirm-local-quiesced \
  --media "$root/media" --destination "$root/plain" --commit "$REHEARSAL_COMMIT" \
  --database kakshya_test --username kakshya --port 5432 --passfile "$root/pass" \
  --pg-dump "$(command -v pg_dump)" --pg-restore "$(command -v pg_restore)" > "$root/capture"

key() {
  gpg --homedir "$root/$1" --batch --pinentry-mode loopback --passphrase '' \
    --quick-generate-key "Disposable $1" "$2" "$3" 1d
  gpg --homedir "$root/$1" --with-colons --list-keys | awk -F: '$1 == "fpr" {print $10; exit}'
}
signer=$(key writer ed25519 sign)
recipient=$(key reader rsa2048 encr)
for pair in 'reader writer' 'writer reader' 'writer monitor' 'reader monitor'; do
  read -r src dst <<< "$pair"
  gpg --homedir "$root/$src" --export | gpg --homedir "$root/$dst" --batch --import
done
test -z "$(gpg --homedir "$root/monitor" --with-colons --list-secret-keys)"
field() { python -c 'import json,sys; print(json.load(sys.stdin)[sys.argv[1]])' "$1" < "$2"; }
keys=(--gpg "$(command -v gpg)" --signer "$signer" --recipient "$recipient")
python -m scripts.keop_backup_publish --source "$root/plain" --staging "$root/stage" \
  --destination "$root/archive" --initialize --ledger "$root/index/first" \
  --commit "$REHEARSAL_COMMIT" --writer "$root/writer" --verifier "$root/monitor" \
  --inventory-sha256 "$(field inventory_sha256 "$root/capture")" "${keys[@]}" > "$root/result"

# Take the disposable source offline. Use a fresh cluster for the restore.
gosu postgres pg_ctl -D "$pgdata" -m fast -w stop
mv "$root/media" "$root/offline-media"
mv "$root/plain" "$root/offline-dump"
copy="$root/archive/$(field generation "$root/result")"
python -m scripts.keop_backup_seal unseal --source "$copy" --destination "$root/recovered" \
  --expected-commit "$REHEARSAL_COMMIT" --keyring "$root/reader" "${keys[@]}"
newpg=$(mktemp -d)
chown postgres:postgres "$newpg"
gosu postgres initdb -D "$newpg" -U kakshya -A trust --no-locale -E UTF8 >/dev/null
gosu postgres pg_ctl -D "$newpg" -o "-k $newpg -h 127.0.0.1" -w start
export POSTGRES_DB=kakshya_restore_1_1 KAKSHYA_MEDIA_ROOT="$root/restored"
createdb "$POSTGRES_DB"
pg_restore --exit-on-error --no-owner --no-acl -d "$POSTGRES_DB" "$root/recovered/database.dump"
# Only synthetic files created in this isolated container.
tar -xzf "$root/recovered/private-media.tar.gz" -C "$KAKSHYA_MEDIA_ROOT"
python tests/recovery_rehearsal_fixture.py verify
gosu postgres pg_ctl -D "$newpg" -m fast -w stop
echo "PASS encrypted synthetic recovery on a second PostgreSQL 18 cluster"
