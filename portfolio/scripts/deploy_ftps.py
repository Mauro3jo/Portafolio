"""Upload only a verified static build using explicitly encrypted, scoped FTPS."""
from __future__ import annotations
import ftplib
import hashlib
import ipaddress
import os
from pathlib import Path
import re
import ssl
import sys
import uuid

REQUIRED = (
    "index.html", ".htaccess", "robots.txt", "sitemap.xml", "llms.txt",
    "portfolio.md", "CV_mauro_trejo.pdf", "CV_mauro_trejo_en.pdf",
    "mcp.php", "data/mcp-public.json", ".well-known/mcp/server-card.json",
    ".well-known/mcp/modern-server-card.json", ".well-known/ai-catalog.json",
    "about/index.html", "contact/index.html", "privacy/index.html",
    "terms/index.html", "mcp-info/index.html", "portfolio-pages.css",
)
SEGMENT = re.compile(r"^[A-Za-z0-9._-]+$")


def checked_files(root: Path) -> list[Path]:
    if any(not (root / item).is_file() or (root / item).stat().st_size == 0 for item in REQUIRED):
        raise ValueError("Required artifacts missing")
    if not (root / "static").is_dir():
        raise ValueError("Static assets missing")
    files = []
    for p in root.rglob("*"):
        if p.is_symlink():
            raise ValueError("Unexpected symbolic link")
        rel = p.relative_to(root)
        if any(not SEGMENT.fullmatch(part) or part in {".", ".."} for part in rel.parts):
            raise ValueError("Unexpected artifact path")
        if p.is_file():
            files.append(rel)
    # The new index is written last, after its hashed assets and metadata.
    return sorted(files, key=lambda p: (p.as_posix() == "index.html", p.as_posix()))


def check_jail(ftp: ftplib.FTP_TLS) -> None:
    ftp.cwd("/")
    if ftp.pwd() != "/":
        raise ValueError("Expected an account restricted to the website root")
    try:
        ftp.cwd("..")
    except ftplib.error_perm:
        pass
    if ftp.pwd() != "/":
        raise ValueError("FTP account can access a parent directory")
    ftp.cwd("/")


def remote_digest(ftp: ftplib.FTP_TLS, path: str) -> str:
    digest = hashlib.sha256()
    ftp.retrbinary("RETR " + path, digest.update)
    return digest.hexdigest()


def check_htaccess(ftp: ftplib.FTP_TLS, root: Path, baseline: str, report: bool = False) -> None:
    # MLSD plus RETR: fail closed for unexpected rules or ambiguous permissions.
    names = {name for name, _ in ftp.mlsd()}
    try:
        current = remote_digest(ftp, ".htaccess")
    except ftplib.error_perm as exc:
        if str(exc).startswith("550") and ".htaccess" not in names:
            if report: print("Existing .htaccess: absent")
            return
        raise ValueError("Cannot check existing .htaccess") from None
    if report: print("Existing .htaccess SHA256:", current)
    desired = hashlib.sha256((root / ".htaccess").read_bytes()).hexdigest()
    if current != desired and current != baseline:
        raise ValueError("Production .htaccess differs; review existing rules before publishing")


def ensure_directory(ftp: ftplib.FTP_TLS, parts: tuple[str, ...]) -> None:
    ftp.cwd("/")
    for part in parts:
        try:
            ftp.cwd(part)
        except ftplib.error_perm:
            ftp.mkd(part)
            ftp.cwd(part)
    ftp.cwd("/")


def publish(ftp: ftplib.FTP_TLS, root: Path, baseline: str = "") -> int:
    files = checked_files(root)
    check_jail(ftp)
    check_htaccess(ftp, root, baseline)
    for rel in files:
        ensure_directory(ftp, rel.parts[:-1])
        final = rel.as_posix()
        temp = rel.with_name("." + rel.name + ".deploy-" + uuid.uuid4().hex + ".tmp").as_posix()
        created = False
        try:
            with (root / rel).open("rb") as src:
                created = True
                ftp.storbinary("STOR " + temp, src)
            expected = hashlib.sha256((root / rel).read_bytes()).hexdigest()
            if remote_digest(ftp, temp) != expected:
                raise ValueError("Uploaded bytes failed checksum verification")
            # A failed rename stops the deployment; never delete an existing file.
            ftp.rename(temp, final)
            created = False
        finally:
            if created:
                try:
                    ftp.delete(temp)  # unique temporary file created by this run only
                except ftplib.all_errors:
                    pass
    return len(files)


class ScopedFTPS(ftplib.FTP_TLS):
    """Use an encrypted data channel, pinned peer IP, and TLS session reuse."""
    def ntransfercmd(self, cmd, rest=None):
        if not self._prot_p:
            raise ValueError("Encrypted FTPS data channel required")
        conn, size = ftplib.FTP.ntransfercmd(self, cmd, rest)
        try:
            if conn.getpeername()[0] != self.sock.getpeername()[0]:
                raise ValueError("Unexpected FTPS data peer")
            conn = self.context.wrap_socket(conn, server_hostname=self.host,
                                            session=self.sock.session)
            return conn, size
        except BaseException:
            conn.close()
            raise


def connect_and_publish(root: Path, check_only: bool = False) -> int:
    keys = ("HOSTINGER_FTPS_IP", "HOSTINGER_FTPS_HOST", "HOSTINGER_FTPS_PORT", "HOSTINGER_FTPS_USER", "HOSTINGER_FTPS_PASSWORD")
    for key in keys:
        if not os.environ.get(key):
            raise ValueError("Missing production secret: " + key)
    ip, host, port, user, password = (os.environ[key] for key in keys)
    ip = str(ipaddress.IPv4Address(ip))
    if not re.fullmatch(r"[A-Za-z0-9.-]+\.hstgr\.io", host) or port != "21":
        raise ValueError("Use the confirmed TLS-valid Hostinger server hostname and FTP port")
    if not re.fullmatch(r"[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+", user):
        raise ValueError("Use a separate website-scoped FTP account, not the primary hosting login")
    baseline = os.getenv("HOSTINGER_HTACCESS_BASELINE_SHA256", "")
    if baseline and not re.fullmatch(r"[a-f0-9]{64}", baseline):
        raise ValueError("Invalid reviewed .htaccess SHA256")
    context = ssl.create_default_context()
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    with ScopedFTPS(context=context, timeout=45) as ftp:
        # hPanel confirms both the site IP and server name. The server name
        # resolves to a different service IP, so always connect to the site IP
        # while performing full CA and hostname checks with official SNI.
        ftp.connect(ip, int(port))
        if ftp.sock.getpeername()[0] != ip:
            raise ValueError("Unexpected FTPS control peer")
        ftp.host = host
        ftp.trust_server_pasv_ipv4_address = False
        ftp.auth()  # Explicit TLS and CA/hostname verification before credentials.
        ftp.login(user, password)
        ftp.prot_p()  # Encrypt file data connections as well as the control channel.
        if ftp.sock.getpeername()[0] != ip:
            raise ValueError("Unexpected FTPS peer after TLS")
        if check_only:
            checked_files(root)
            check_jail(ftp)
            print("Authenticated on pinned FTPS endpoint; account root restricted to /")
            check_htaccess(ftp, root, baseline, report=True)
            return 0
        return publish(ftp, root, baseline)


if __name__ == "__main__":
    try:
        if len(sys.argv) not in (2, 3) or (len(sys.argv) == 3 and sys.argv[2] != "--check"):
            raise ValueError("Usage: deploy_ftps.py BUILD_DIRECTORY [--check]")
        check_only = len(sys.argv) == 3
        count = connect_and_publish(Path(sys.argv[1]).resolve(), check_only)
        if check_only:
            print("Scoped FTPS connection, encrypted listing and .htaccess guard passed; no writes")
        else:
            print(f"Deployed {count} verified static files over explicit FTPS")
    except ValueError as exc:
        print("::error::" + str(exc), file=sys.stderr)
        raise SystemExit(1)
    except ftplib.all_errors:
        # Avoid echoing server responses or credentials to CI logs.
        print("::error::FTPS connection or transfer failed; review scoped account and TLS settings", file=sys.stderr)
        raise SystemExit(1)