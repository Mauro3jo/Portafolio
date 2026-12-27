from pathlib import Path
import ftplib
import hashlib
import os
import tempfile
import unittest
from unittest.mock import patch

from deploy_ftps import REQUIRED, checked_files, connect_and_publish, publish


class FakeFTP:
    def __init__(self, files=None, escapes=False):
        self.files = dict(files or {})
        self.dirs = {"/"}
        self.current = "/"
        self.renames = []
        self.deletes = []
        self.escapes = escapes

    def cwd(self, name):
        if name == "/":
            self.current = "/"
        elif name == "..":
            self.current = "/parent" if self.escapes else "/"
        else:
            target = self.current.rstrip("/") + "/" + name
            if target not in self.dirs:
                raise ftplib.error_perm("550 Missing directory")
            self.current = target

    def pwd(self):
        return self.current

    def mlsd(self):
        return [(name, {"type": "file"}) for name in self.files if "/" not in name]

    def retrbinary(self, command, callback):
        name = command[5:]
        if name not in self.files:
            raise ftplib.error_perm("550 File not found")
        callback(self.files[name])

    def mkd(self, name):
        self.dirs.add(self.current.rstrip("/") + "/" + name)

    def storbinary(self, command, src):
        self.files[command[5:]] = src.read()

    def rename(self, temp, final):
        self.files[final] = self.files.pop(temp)
        self.renames.append(final)

    def delete(self, name):
        self.deletes.append(name)
        self.files.pop(name, None)


class DeploymentTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        for file in REQUIRED:
            target = self.root / file
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(file.encode())
        (self.root / "static").mkdir()
        (self.root / "static" / "bundle.js").write_bytes(b"script")

    def test_index_last_and_no_unmanaged_delete(self):
        ftp = FakeFTP({"unmanaged.txt": b"outside build"})
        result = publish(ftp, self.root)
        self.assertEqual(result, len(REQUIRED) + 1)
        self.assertEqual(ftp.renames[-1], "index.html")
        self.assertEqual(ftp.files["unmanaged.txt"], b"outside build")
        self.assertEqual(ftp.deletes, [])
        self.assertEqual(ftp.files["static/bundle.js"], b"script")

    def test_unknown_htaccess_blocks_all_uploads(self):
        ftp = FakeFTP({".htaccess": b"existing rules"})
        with self.assertRaisesRegex(ValueError, "\\.htaccess differs"):
            publish(ftp, self.root)
        self.assertEqual(ftp.renames, [])
        self.assertEqual(ftp.files, {".htaccess": b"existing rules"})

    def test_reviewed_htaccess_baseline_allows_update(self):
        ftp = FakeFTP({".htaccess": b"reviewed rules"})
        baseline = hashlib.sha256(b"reviewed rules").hexdigest()
        publish(ftp, self.root, baseline)
        self.assertEqual(ftp.files[".htaccess"], b".htaccess")

    def test_unrestricted_account_blocks_all_uploads(self):
        ftp = FakeFTP(escapes=True)
        with self.assertRaisesRegex(ValueError, "parent directory"):
            publish(ftp, self.root)
        self.assertEqual(ftp.renames, [])

    def test_required_files_and_unsafe_names(self):
        (self.root / "unsafe file.txt").write_text("x")
        with self.assertRaisesRegex(ValueError, "artifact path"):
            checked_files(self.root)

    def test_no_secret_does_not_connect(self):
        with patch.dict(os.environ, {}, clear=True), patch("deploy_ftps.ScopedFTPS") as cls:
            with self.assertRaisesRegex(ValueError, "Missing production secret"):
                connect_and_publish(self.root)
            cls.assert_not_called()


if __name__ == "__main__":
    unittest.main()