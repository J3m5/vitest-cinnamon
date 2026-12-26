export interface Monitor {
  readonly width: number
  readonly height: number
  readonly scale: number
}

export interface CinnamonOptions {
  readonly files?: Readonly<Record<string, string>>
  readonly archive?: {
    readonly path: string
    readonly uuid: string
    readonly assets: readonly string[]
  }
  readonly monitors?: readonly Monitor[]
}
