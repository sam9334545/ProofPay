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
SCRIPTS = ["e2e_market.py", "e2e_profile.py", "e2e_verify.py", "e2e_insights.py", "e2e_demo_and_features.py", "e2e_autonomous.py"]

def start(data_dir, demo_mode="0"):
    env = {
        **os.environ,
        "MARKET_DATA_DIR": data_dir,
        "PORT": PORT,
        "DATABASE_URL": "",  # always the throwaway embedded database, never a real one
        "AGENT_KEY_SECRET": os.environ.get("AGENT_KEY_SECRET", "proofpay-e2e-test-agent-vault-secret-32chars"),
        "GUARDIAN_PRIVATE_KEY": os.environ.get("GUARDIAN_PRIVATE_KEY", "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba"),
        "ANCHOR_PRIVATE_KEY": os.environ.get("ANCHOR_PRIVATE_KEY", "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6"),
        "ANCHOR_RPC_URL": os.environ.get("E2E_RPC_URL", "http://127.0.0.1:19999"),
        "CONTRACT_RPC_URL": os.environ.get("E2E_RPC_URL", "http://127.0.0.1:19999"),
        "DEMO_MODE": demo_mode,
    }
    next_bin = os.path.join(WEB, "node_modules", "next", "dist", "bin", "next")
    cmd = ["node", next_bin, "start", "-p", PORT] if os.path.exists(next_bin) else [shutil.which("npx") or "npx", "next", "start", "-p", PORT]
    p = subprocess.Popen(cmd, cwd=WEB, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{PORT}/welcome", timeout=2)
            return p
        except Exception:
            time.sleep(0.5)
    p.kill()
    sys.exit("server did not start (did you run `npm run build`?)")

def stop(server):
    if os.name == "nt":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(server.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        server.terminate()
    try:
        server.wait(5)
    except Exception:
        server.kill()

def main():
    failed = []
    for script in SCRIPTS:
        data = tempfile.mkdtemp(prefix="pp-e2e-")
        server = start(data, demo_mode="1" if script == "e2e_demo_and_features.py" else "0")
        try:
            print(f"\n=== {script} ===", flush=True)
            r = subprocess.run([sys.executable, os.path.join(HERE, script)], cwd=HERE, env={**os.environ, "BASE": f"http://127.0.0.1:{PORT}"})
            if r.returncode: failed.append(script)
        finally:
            stop(server)
            time.sleep(0.5)
            shutil.rmtree(data, ignore_errors=True)
    print("\nFAILED: " + ", ".join(failed) if failed else "\nALL END-TO-END SUITES PASSED")
    sys.exit(1 if failed else 0)

if __name__ == "__main__":
    main()
