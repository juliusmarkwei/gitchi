export interface Scene {
  pet: {
    name: string
    hatchedAt: number
    root?: string
    position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'off'
    size?: 'small' | 'medium' | 'large'
  }
  summary: {
    lastMeal: { time: number; repo: string } | null
    eaten: number
    streak: number
    unpushed: number
  }
  now: number
  isElsewhere: boolean
}

declare module 'claude-code' {
  interface PluginState {
    gitchi: { scene: Shaped<Scene | null> }
  }
}
