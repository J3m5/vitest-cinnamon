"""Start Cinnamon under Xvfb with a private session bus, home, runtime and settings."""

import json
import os
import runpy
import signal
import subprocess as sp
import sys
import tempfile
import time
from pathlib import Path


def launch():
    with tempfile.TemporaryDirectory(prefix="vitest-cinnamon-") as work:
        root = Path(work)
        for directory in ("home", "run", "tmp"):
            (root / directory).mkdir(mode=0o700)
        env = {
            "HOME": str(root / "home"),
            "XDG_RUNTIME_DIR": str(root / "run"),
            "TMPDIR": str(root / "tmp"),
            "PATH": "/usr/bin:/bin",
            "XDG_CURRENT_DESKTOP": "X-Cinnamon",
            "XDG_SESSION_TYPE": "wayland",
            "GSETTINGS_BACKEND": "keyfile",
            "GIO_USE_VFS": "local",
            "NO_AT_BRIDGE": "1",
            "LANG": "C.UTF-8",
            "LIBGL_ALWAYS_SOFTWARE": "1",
            "CINNAMON_TEST_ROOT": work,
            "PYTHONDONTWRITEBYTECODE": "1",
        }
        config = root / "bus.conf"
        config.write_text(
            """<busconfig><type>session</type><listen>unix:tmpdir="""
            + str(root / "run")
            + """</listen>
<policy context="default"><allow send_destination="*"/><allow receive_sender="*"/>
<allow own="*"/></policy></busconfig>"""
        )
        runner = sp.Popen(
            [
                "xvfb-run",
                "-a",
                "-s",
                "-screen 0 1600x1000x24 -nolisten tcp",
                "dbus-run-session",
                "--config-file=" + str(config),
                "--",
                sys.executable,
                __file__,
                "inner",
                str(Path(sys.argv[1]).resolve()),
            ],
            env=env,
            start_new_session=True,
            stdout=sp.PIPE,
            stderr=sp.STDOUT,
            text=True,
        )
        try:
            output, _ = runner.communicate(timeout=50)
        finally:
            try:
                os.killpg(runner.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            runner.wait(timeout=5)
        if runner.returncode:
            print(output[-3000:])
            raise SystemExit(runner.returncode)
        results = [
            line.removeprefix("RESULT:")
            for line in output.splitlines()
            if line.startswith("RESULT:")
        ]
        if len(results) != 1:
            raise RuntimeError("Missing or duplicate scenario result")
        print(results[0])


def run_private():
    root = Path(os.environ["CINNAMON_TEST_ROOT"]).resolve()
    address = os.environ["DBUS_SESSION_BUS_ADDRESS"]
    if (
        not address.startswith("unix:path=" + str(root / "run") + "/")
        or Path.home() != root / "home"
    ):
        raise RuntimeError("Not a private session")
    os.environ["DBUS_SYSTEM_BUS_ADDRESS"] = address
    from gi.repository import Gio, GLib

    bus = Gio.bus_get_sync(Gio.BusType.SESSION)

    def query(script):
        ok, raw = bus.call_sync(
            "org.Cinnamon",
            "/org/Cinnamon",
            "org.Cinnamon",
            "Eval",
            GLib.Variant("(s)", (script,)),
            None,
            0,
            3000,
            None,
        ).unpack()
        if not ok:
            raise RuntimeError(raw)
        return json.loads(raw)

    shell = sp.Popen(["cinnamon", "--wayland", "--nested", "--sm-disable"])
    try:
        for _ in range(100):
            if shell.poll() is not None:
                raise RuntimeError("Nested shell stopped")
            try:
                if query("Boolean(imports.ui.main.keybindingManager)"):
                    break
            except (GLib.Error, RuntimeError):
                pass
            time.sleep(0.2)
        else:
            raise RuntimeError("No nested Cinnamon bus")
        if query("imports.gi.GLib.getenv('DBUS_SYSTEM_BUS_ADDRESS')") != address:
            raise RuntimeError("System bus is not isolated")
        if query("imports.gi.GLib.get_home_dir()") != str(root / "home"):
            raise RuntimeError("Unexpected home")
        display, wayland, auth = query(
            '["DISPLAY","WAYLAND_DISPLAY","XAUTHORITY"].map(k=>imports.gi.GLib.getenv(k))'
        )

        if not wayland or not (root / "run" / wayland).is_socket():
            raise RuntimeError("No private Wayland display")
        os.environ["WAYLAND_DISPLAY"] = wayland
        if display:
            os.environ["DISPLAY"] = display
        if auth:
            os.environ["XAUTHORITY"] = auth

        scenario = Path(sys.argv[2])
        sys.path.insert(0, str(scenario.parent))
        run = runpy.run_path(str(scenario))["run"]
        print("RESULT:" + json.dumps(run(query, bus)), flush=True)
    finally:
        if shell.poll() is None:
            shell.terminate()
            try:
                shell.wait(timeout=4)
            except sp.TimeoutExpired:
                shell.kill()
                shell.wait()


if __name__ == "__main__":
    if len(sys.argv) == 2:
        launch()
    elif len(sys.argv) == 3 and sys.argv[1] == "inner":
        run_private()
    else:
        raise SystemExit("Expected a scenario path")
