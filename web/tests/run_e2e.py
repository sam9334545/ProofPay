#!/usr/bin/env python3
"""
Runs every end-to-end script against a throwaway copy of the app:
its own port, its own empty data folder, a fresh in-memory rate limiter per script.
Your real data (web/.data or DATABASE_URL) is never touched. Needs a production build: `npm run build` first.
"""
import os, shutil, subprocess, sys, tempfile, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.dirname(HERE)
PORT = os.environ.get("E2E_PORT", "3100")
SCRIPTS = ["e2e_market.py", "e2e_profile.py", "e2e_verify.py", "e2e_insights.py"]

def start(data_dir):
    env = {**os.environ, "MARKET_DATA_DIR": data_dir, "PORT": PORT, "DATABASE_URL": ""}  # always the throwaway embedded database, never a real one
    p = subprocess.Popen(["npx", "next", "start", "-p", PORT], cwd=WEB, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{PORT}/welcome", timeout=2)
            return p
        except Exception:
            time.sleep(0.5)
    p.kill()
    sys.exit("server did not start (did you run `npm run build`?)")

def main():
    failed = []
    data = tempfile.mkdtemp(prefix="pp-e2e-")
    try:
        for script in SCRIPTS:
            shutil.rmtree(data, ignore_errors=True)
            os.makedirs(data)
            server = start(data)
            try:
                print(f"\n=== {script} ===", flush=True)
                r = subprocess.run([sys.executable, os.path.join(HERE, script)], cwd=HERE, env={**os.environ, "BASE": f"http://127.0.0.1:{PORT}"})
                if r.returncode: failed.append(script)
            finally:
                server.terminate()
                try: server.wait(5)
                except Exception: server.kill()
                time.sleep(0.5)
    finally:
        shutil.rmtree(data, ignore_errors=True)
    print("\nFAILED: " + ", ".join(failed) if failed else "\nALL END-TO-END SUITES PASSED")
    sys.exit(1 if failed else 0)

if __name__ == "__main__":
    main()
