"""Report session isolation without installing any extension."""

import os


def run(query, bus):
    return {
        "wayland": query("imports.gi.Meta.is_wayland_compositor()"),
        "privateBus": query("imports.gi.GLib.getenv('DBUS_SYSTEM_BUS_ADDRESS')")
        == os.environ["DBUS_SESSION_BUS_ADDRESS"],
        "keybindings": query("Boolean(imports.ui.main.keybindingManager)"),
    }
