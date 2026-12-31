export interface Scene {
  pet: {
    name: string
    hatchedAt: number
    root?: string
    position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'off'
    size?: 'small' | 'medium' | 'large'
    behavior?: 'lively' | 'calm' | 'still'
    sound?: 'on' | 'off'
  }
  summary: {
    lastMeal: { time: number; repo: string } | null
    eaten: number
    streak: number
    unpushed: number
  }
  now: number
  isElsewhere: boolean
  order: { action: 'wave' | 'jump' | 'dance' | 'spin' | 'walk' | 'sit' | 'sleep' | 'stand'; at: number } | null
}

declare module 'claude-code' {
  interface PluginState {
    gitchi: { scene: Shaped<Scene | null> }
  }
}
