"""Explicit local real-GnuPG rehearsal with disposable keys and synthetic files.

Run from the checkout: python -B tests/rehearse_keop_backup_seal.py /absolute/gpg
Not part of dependency-free source tests; a trusted GPG installation is required.
"""
from datetime import timedelta
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts import keop_backup_seal as seal
from test_keop_backup_seal import COMMIT, NOW, fixture


def rehearsal(exe):
    with TemporaryDirectory(prefix="gpg-rehearsal-") as directory:
        root = Path(directory)
        signing, recovery, monitoring = [root / n for n in ("s", "r", "m")]
        for home in (signing, recovery, monitoring):
            home.mkdir(mode=0o700)

        def command(home, *args, data=None):
            return subprocess.run([exe, "--no-options", "--homedir", str(home),
                                   "--batch", "--no-tty", *args], input=data,
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                  check=True, timeout=30).stdout

        def generate(home, name, algorithm, usage):
            command(home, "--pinentry-mode", "loopback", "--passphrase", "",
                    "--quick-generate-key", name, algorithm, usage, "0")
            output = command(home, "--with-colons", "--list-keys").decode()
            return next(line.split(":")[9] for line in output.splitlines()
                        if line.startswith("fpr:"))

        signer = generate(signing, "Disposable signing fixture", "ed25519", "sign")
        recipient = generate(recovery, "Disposable recovery fixture", "rsa2048", "encr")
        signing_public = command(signing, "--export", signer)
        recipient_public = command(recovery, "--export", recipient)
        command(signing, "--import", data=recipient_public)
        command(recovery, "--import", data=signing_public)
        command(monitoring, "--import", data=signing_public + recipient_public)
        assert not command(monitoring, "--with-colons", "--list-secret-keys").strip()
        source, encrypted, restored = [root / n for n in ("source", "sealed", "opened")]
        inventory = fixture(source)
        print(seal.seal(source, encrypted, COMMIT, inventory, seal.GPG(exe, signing),
                        signer, recipient, NOW))
        monitor = seal.GPG(exe, monitoring)
        print(seal.monitor(encrypted, COMMIT, monitor, signer, recipient, now=NOW))
        print(seal.unseal(encrypted, restored, COMMIT, seal.GPG(exe, recovery),
                          signer, recipient, NOW))
        assert all((source / name).read_bytes() == (restored / name).read_bytes()
                   for name in seal.FILES)

        def rejected(callback):
            try:
                callback()
            except ValueError:
                return
            raise AssertionError("Invalid operation passed.")

        rejected(lambda: seal.unseal(encrypted, root / "unauthorized", COMMIT,
                                     monitor, signer, recipient, NOW))
        rejected(lambda: seal.monitor(encrypted, COMMIT, monitor, signer, recipient,
                                      now=NOW + timedelta(hours=27)))
        rejected(lambda: seal.monitor(encrypted, COMMIT, monitor, recipient, recipient, now=NOW))
        receipt = encrypted / seal.RECEIPT
        original = receipt.read_bytes()
        receipt.write_bytes(original + b" ")
        rejected(lambda: seal.monitor(encrypted, COMMIT, monitor, signer, recipient, now=NOW))
        receipt.write_bytes(original)
        ciphertext = encrypted / "database.dump.gpg"
        raw = ciphertext.read_bytes()
        ciphertext.write_bytes(raw[:-1] + bytes([raw[-1] ^ 1]))
        rejected(lambda: seal.monitor(encrypted, COMMIT, monitor, signer, recipient, now=NOW))
        print("PASS real GPG round trip, public-only monitor, unauthorized decrypt, stale, wrong signer, tamper")
        # Stop only disposable agents, never a user's existing GPG agent.
        for home in (signing, recovery, monitoring):
            gpgconf = Path(exe).with_name("gpgconf")
            if gpgconf.is_file():
                subprocess.run([str(gpgconf), "--homedir", str(home), "--kill", "gpg-agent"],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)


if __name__ == "__main__":
    rehearsal(sys.argv[1])
