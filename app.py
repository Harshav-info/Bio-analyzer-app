"""
BioAnalyzer Python Entry Point.

Launches the redesigned Expo / React Native web application from `expo/`
with preflight checks for Node.js, npm/npx, installed dependencies, and
duplicate-server prevention.

Usage:
    python app.py
    python app.py --port 8082
    python app.py --check
"""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time
import webbrowser

DEFAULT_PORT = 8081


def is_port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    """Return True if a local server is already listening on `host:port`."""
    try:
        with socket.create_connection((host, port), timeout=1.0):
            return True
    except OSError:
        return False


def check_environment(repo_root: Path) -> tuple[Path, str]:
    """
    Verify Node.js, npm/npx, and `expo/node_modules` are present.
    Returns `(expo_dir, npx_executable)`.
    """
    node_bin = shutil.which("node")
    npm_bin = shutil.which("npm")
    npx_bin = shutil.which("npx")

    if not node_bin or not npm_bin or not npx_bin:
        print(
            "Error: Node.js and npm/npx are required to run BioAnalyzer.\n"
            "Install Node.js LTS (https://nodejs.org/) and re-run `python app.py`.",
            file=sys.stderr,
        )
        sys.exit(1)

    expo_dir = repo_root / "expo"
    if not (expo_dir / "package.json").is_file():
        print(
            f"Error: Expo frontend directory not found at {expo_dir}.",
            file=sys.stderr,
        )
        sys.exit(1)

    if not (expo_dir / "node_modules").is_dir():
        print(
            "Error: Expo frontend dependencies are not installed.\n"
            "Run the following commands first:\n"
            "  cd expo\n"
            "  npm install\n"
            "Then return to the repository root and run `python app.py`.",
            file=sys.stderr,
        )
        sys.exit(1)

    return expo_dir, npx_bin


def wait_for_server(port: int, timeout_seconds: float = 30.0) -> bool:
    """Wait up to `timeout_seconds` for `127.0.0.1:port` to accept connections."""
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        if is_port_in_use(port):
            return True
        time.sleep(0.5)
    return False


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Launch the BioAnalyzer Expo Web application."
    )
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("PORT", DEFAULT_PORT)),
        help=f"Local web port (default: {DEFAULT_PORT}).",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify Node.js, npm/npx, and expo/node_modules without starting a server.",
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Do not automatically open the browser when the server starts.",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent
    expo_dir, npx_bin = check_environment(repo_root)

    if args.check:
        print(f"Preflight OK: Node.js, npm/npx, and {expo_dir / 'node_modules'} are ready.")
        return 0

    url = f"http://localhost:{args.port}"
    if is_port_in_use(args.port):
        print(f"BioAnalyzer Expo server is already running at {url} (skipping duplicate launch).")
        if not args.no_browser:
            webbrowser.open(url)
        return 0

    print(f"Starting BioAnalyzer Expo Web from {expo_dir} on {url} ...")
    cmd = [npx_bin, "expo", "start", "--web", "--port", str(args.port)]
    proc = subprocess.Popen(cmd, cwd=str(expo_dir))

    try:
        if wait_for_server(args.port, timeout_seconds=45.0):
            print(f"BioAnalyzer is running at {url}")
            print("Press Ctrl+C to stop the server.")
            if not args.no_browser:
                webbrowser.open(url)
        else:
            print(
                f"Warning: Expo process started, but {url} did not respond within 45s.",
                file=sys.stderr,
            )
        return proc.wait()
    except KeyboardInterrupt:
        print("\nShutting down BioAnalyzer Expo server...")
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
