export interface Status {
  readonly wayland: boolean
  readonly privateBus: boolean
  readonly keybindings: boolean
}
export const parseStatus = (info: unknown): Status => {
  if (
    info === null ||
    typeof info !== "object" ||
    !("wayland" in info) ||
    typeof info.wayland !== "boolean" ||
    !("privateBus" in info) ||
    typeof info.privateBus !== "boolean" ||
    !("keybindings" in info) ||
    typeof info.keybindings !== "boolean"
  ) {
    throw new Error("Invalid status")
  }
  return {
    wayland: info.wayland,
    privateBus: info.privateBus,
    keybindings: info.keybindings,
  }
}
