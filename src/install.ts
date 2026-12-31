import { mkdir, rm, writeFile } from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { exec, inHome } from './store.ts'
import { HEARTBEAT_FILE } from './terminals.ts'

const LABEL = 'local.gitchi'
const plist = join(homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`)
const service = `gui/${userInfo().uid}`

export const floatBinary = inHome('gitchi-float')

const escape = (text: string) => text.replace(/[&<>]/g, character => `&#${character.charCodeAt(0)};`)

const stop = () => exec(['launchctl', 'bootout', `${service}/${LABEL}`]).catch(() => {})

export async function buildFloat() {
  if (process.platform !== 'darwin') throw new Error('The floating pet for terminals only works on macOS')
  const source = fileURLToPath(new URL('../macos/Float.swift', import.meta.url))
  await mkdir(dirname(floatBinary), { recursive: true })
  await exec(['xcrun', 'swiftc', '-O', '-swift-version', '5', source, '-o', floatBinary]).catch(error => {
    throw new Error(`Could not build the floating pet. It needs Apple's command line tools: xcode-select --install\n${error.stderr ?? error.message}`)
  })
}

export async function install() {
  await stop()
  await buildFloat()
  const command = [process.execPath, fileURLToPath(new URL('./cli.js', import.meta.url)), 'float']
  await mkdir(dirname(plist), { recursive: true })
  await writeFile(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${LABEL}</string>
<key>ProgramArguments</key><array>${command.map(part => `<string>${escape(part)}</string>`).join('')}</array>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>LimitLoadToSessionType</key><string>Aqua</string>
<key>StandardErrorPath</key><string>${escape(inHome('float.log'))}</string>
</dict></plist>
`)
  for (let attempt = 1; ; attempt++) {
    try {
      return await exec(['launchctl', 'bootstrap', service, plist])
    } catch (error) {
      if (attempt === 5) throw error
      await new Promise(done => setTimeout(done, 500))
    }
  }
}

export async function uninstall() {
  await stop()
  for (const path of [plist, floatBinary, inHome(HEARTBEAT_FILE), inHome('float.log')]) await rm(path, { force: true })
}
