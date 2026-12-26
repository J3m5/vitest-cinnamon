// Test fixtures only. Applications own their GI declarations.
declare module "gi://GLib?version=2.0" {
  const GLib: { readonly get_monotonic_time: () => number }
  export default GLib
}
declare module "gi://Meta" {
  const Meta: { readonly is_wayland_compositor: () => boolean }
  export default Meta
}
