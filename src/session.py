"""Private Cinnamon Wayland test driver. Run trusted scenarios only."""

import json
import math
import os
import runpy
import signal
import subprocess as sp
import sys
import tempfile
import time
from pathlib import Path
from zipfile import ZipFile


def validate(options):
    unknown = options.keys() - {"monitors", "archive", "files"}
    if unknown:
        raise ValueError(f"Unknown options: {sorted(unknown)}")
    for name in options.get("files", {}):
        if (
            not name
            or Path(name).name != name
            or name in {"..", "session.py", "scenario.py", "dist"}
        ):
            raise ValueError(f"Invalid fixture name: {name}")
    if "archive" in options:
        archive = options["archive"]
        uuid = archive["uuid"]
        if not uuid or Path(uuid).name != uuid or uuid == "..":
            raise ValueError("Invalid archive UUID")
        for item in archive["assets"]:
            if (
                not item
                or Path(item).is_absolute()
                or ".." in Path(item).parts
                or str(Path(item)) != item
            ):
                raise ValueError("Invalid archive member")
    monitors = options.get("monitors", [])
    if "monitors" in options and not 1 <= len(monitors) <= 4:
        raise ValueError("Expected one to four monitors")
    for monitor in monitors:
        for axis in ("width", "height"):
            if type(monitor[axis]) is not int or not 1 <= monitor[axis] <= 8192:
                raise ValueError("Invalid monitor dimensions")
        scale = monitor["scale"]
        if type(scale) not in (int, float) or not 0.5 <= scale <= 4:
            raise ValueError("Invalid scale")


def unpack(path, archive, destination):
    uuid = archive["uuid"]
    names = [
        uuid + "/" + name
        for name in ["metadata.json", "extension.js", *archive["assets"]]
    ]
    with ZipFile(path) as bundle:
        if len(set(names)) != len(names) or sorted(bundle.namelist()) != sorted(names):
            raise ValueError(f"Unexpected archive contents for {uuid}")
        if json.loads(bundle.read(uuid + "/metadata.json"))["uuid"] != uuid:
            raise ValueError("Archive UUID mismatch")
        bundle.extractall(destination)


def layout(bus, monitors):
    # Apply temporary logical coordinates, left to right, on the private bus.
    from gi.repository import GLib

    name = "org.cinnamon.Muffin.DisplayConfig"

    def call(method, args=None):
        return bus.call_sync(
            name,
            "/org/cinnamon/Muffin/DisplayConfig",
            name,
            method,
            args,
            None,
            0,
            3000,
            None,
        ).unpack()

    serial, physical, *_ = call("GetCurrentState")
    if len(physical) != len(monitors):
        raise RuntimeError("Unexpected virtual output count")
    rows = []
    x = 0
    for i, (spec, modes, _) in enumerate(physical):
        target = monitors[i]
        w, h, scale = target["width"], target["height"], target["scale"]
        mode = next(
            (
                m
                for m in modes
                if m[1:3] == (w, h)
                and any(math.isclose(scale, v, abs_tol=0.0001) for v in m[5])
            ),
            None,
        )
        if mode is None:
            raise ValueError(f"Unsupported monitor mode: {target}")
        rows.append((x, 0, float(scale), 0, i == 0, [(spec[0], mode[0], {})]))
        x += round(w / scale)
    call(
        "ApplyMonitorsConfig",
        GLib.Variant("(uua(iiduba(ssa{sv}))a{sv})", (serial, 1, rows, {})),
    )
    for _ in range(40):
        _, physical, logical, _ = call("GetCurrentState")
        if len(logical) == len(rows) and all(
            row[0] == actual[0]
            and math.isclose(actual[2], row[2], abs_tol=0.0001)
            and actual[5][0][0] == row[5][0][0]
            and any(
                mode[0] == row[5][0][1] and mode[-1].get("is-current")
                for spec, modes, _ in physical
                if spec[0] == row[5][0][0]
                for mode in modes
            )
            for row, actual in zip(rows, sorted(logical))
        ):
            return
        time.sleep(0.1)
    raise RuntimeError("Requested monitor layout not applied")


def launch(scenario, options):
    validate(options)
    mounts = []

    def mount(path, name):
        source = Path(path).resolve(strict=True)
        if not source.is_file():
            raise ValueError(f"Expected a regular file: {name}")
        mounts.extend(["--ro-bind", str(source), "/project/" + name])

    mount(scenario, "scenario.py")
    for key, path in options.get("files", {}).items():
        mount(path, key)
    archive = options.get("archive")
    if archive:
        mount(archive["path"], "dist/" + archive["uuid"] + ".zip")
    with tempfile.TemporaryDirectory(prefix="vitest-cinnamon-") as work:
        root = Path("/tmp/session")
        for directory in ("home", "run", "tmp"):
            (Path(work) / directory).mkdir(mode=0o700)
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
            "CINNAMON_TEST_ROOT": str(root),
            "DBUS_SYSTEM_BUS_ADDRESS": "unix:path=/run/no-system-bus",
            "__EGL_VENDOR_LIBRARY_FILENAMES": "/usr/share/glvnd/egl_vendor.d/50_mesa.json",
            "__GLX_VENDOR_LIBRARY_NAME": "mesa",
            "PYTHONDONTWRITEBYTECODE": "1",
        }
        # Mediate only the disposable daemon's private bus through its own
        # policy. The host bus and AppArmor filesystem are not mounted.
        config = Path(work) / "bus.conf"
        config.write_text(
            """<busconfig><apparmor mode="disabled"/><type>session</type><listen>unix:tmpdir="""
            + str(root / "run")
            + """</listen>
<policy context="default"><allow send_destination="*"/><allow receive_sender="*"/>
<allow own="*"/></policy></busconfig>"""
        )
        runner = sp.Popen(
            [
                # No host desktop sockets, system bus, network or GPU devices.
                "bwrap",
                "--die-with-parent",
                "--unshare-pid",
                "--unshare-net",
                "--ro-bind",
                "/usr",
                "/usr",
                "--ro-bind",
                "/etc",
                "/etc",
                "--symlink",
                "usr/bin",
                "/bin",
                "--symlink",
                "usr/lib",
                "/lib",
                "--symlink",
                "usr/lib64",
                "/lib64",
                "--proc",
                "/proc",
                "--dev",
                "/dev",
                "--tmpfs",
                "/run",
                "--tmpfs",
                "/tmp",
                "--bind",
                work,
                str(root),
                "--ro-bind",
                __file__,
                "/project/session.py",
                *mounts,
                "--chdir",
                "/project",
                "xvfb-run",
                "-e",
                "/dev/stderr",
                "-a",
                "-s",
                "-screen 0 1600x1000x24 -nolisten tcp",
                "dbus-run-session",
                "--config-file=" + str(root / "bus.conf"),
                "--",
                sys.executable,
                "/project/session.py",
                "inner",
                json.dumps(options),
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
        for line in output.splitlines():
            if archive and archive["uuid"] in line and "Loaded extension" not in line:
                print(line, file=sys.stderr)
        if runner.returncode:
            print(output[-3000:], file=sys.stderr)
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
        or root != Path("/tmp/session")
        or os.environ.get("GSETTINGS_BACKEND") != "keyfile"
        or Path("/run/dbus/system_bus_socket").exists()
        or Path("/run/user").exists()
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

    options = json.loads(sys.argv[2])
    validate(options)
    sys.path.insert(0, "/project")
    archive = options.get("archive")
    if archive:
        unpack(Path("dist") / (archive["uuid"] + ".zip"), archive, "dist")
        os.environ["CINNAMON_TEST_EXTENSION_DIR"] = str(
            Path.cwd() / "dist" / archive["uuid"]
        )
    monitors = options.get("monitors", [])
    env = os.environ.copy()
    if monitors:
        env.update(
            MUFFIN_DEBUG_NUM_DUMMY_MONITORS=str(len(monitors)),
            MUFFIN_DEBUG_DUMMY_MODE_SPECS=":".join(
                dict.fromkeys(f"{m['width']}x{m['height']}" for m in monitors)
            ),
            MUFFIN_DEBUG_DUMMY_MONITOR_SCALES=",".join(
                str(m["scale"]) for m in monitors
            ),
        )
    shell = sp.Popen(["cinnamon", "--wayland", "--nested", "--sm-disable"], env=env)
    try:
        for _ in range(100):
            if shell.poll() is not None:
                raise RuntimeError("Nested shell stopped")
            try:
                if query(
                    "imports.ui.main.runState === imports.ui.main.RunState.RUNNING"
                ):
                    break
            except (GLib.Error, RuntimeError):
                pass
            time.sleep(0.2)
        else:
            raise RuntimeError("Nested Cinnamon did not reach RUNNING")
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

        if monitors:
            layout(bus, monitors)
        run = runpy.run_path("/project/scenario.py")["run"]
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
    if sys.argv[1] == "launch":
        launch(sys.argv[2], json.loads(sys.argv[3]))
    elif sys.argv[1] == "inner":
        run_private()
    else:
        raise SystemExit("Expected launch or inner")
