export const TERMINALS = [
  'dev.warp.Warp-Stable',
  'dev.warp.Warp-Preview',
  'com.apple.Terminal',
  'com.googlecode.iterm2',
  'com.mitchellh.ghostty',
  'net.kovidgoyal.kitty',
  'com.github.wez.wezterm',
  'org.alacritty',
  'co.zeit.hyper',
  'org.tabby',
  'com.raphaelamorim.rio',
]

export const HEARTBEAT_FILE = 'floating'
export const HEARTBEAT_MS = 3000
export const isAlive = (mtimeMs: number, now: number) => now - mtimeMs < HEARTBEAT_MS * 5
