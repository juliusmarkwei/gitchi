export type Exec = (argv: string[]) => Promise<string>

export interface Commit {
  hash: string
  time: number
  repo: string
}

export type Activity = Awaited<ReturnType<typeof readActivity>>

const ROOTS = ['Develop', 'Developer', 'Development', 'dev', 'code', 'Code', 'Projects', 'projects', 'repos', 'src', 'workspace']
const SKIP = ['node_modules', 'dist', 'build', 'target', 'venv', 'Pods', 'sessions']
const DAY = 86_400_000

export async function findRoot(exec: Exec, home: string) {
  const script = 'for folder in "$@"; do if [ -d "$folder" ]; then echo "$folder"; break; fi; done'
  return (await exec(['sh', '-c', script, 'sh', ...ROOTS.map(name => `${home}/${name}`)])) || null
}

async function findRepos(exec: Exec, root: string) {
  const skip = SKIP.flatMap((name, i) => (i ? ['-o', '-name', name] : ['-name', name]))
  const script = 'cd "$1" || exit 1; shift; find "$PWD" -maxdepth 5 "$@" 2>/dev/null || true'
  const found = await exec(['sh', '-c', script, 'sh', root, '(', ...skip, ')', '-prune', '-o', '-name', '.git', '-print', '-prune'])
  return found.split('\n').filter(Boolean).map(path => path.slice(0, -'/.git'.length))
}

const parseLog = (output: string, repo: string): Commit[] =>
  output.split('\n').filter(Boolean).map(line => {
    const [hash = '', seconds] = line.split(' ')
    return { hash, time: Number(seconds) * 1000, repo }
  })

async function readRepo(exec: Exec, repo: string, authors: string[]) {
  const git = (...args: string[]) => exec(['git', '-C', repo, ...args])
  const log = ['log', '--fixed-strings', ...authors.map(email => `--author=<${email}>`), '--format=%H %at']
  const [all, remotes] = await Promise.all([git(...log, '--branches', '--remotes'), git('remote')])
  const unpushed = remotes ? await git(...log, '--branches', '--not', '--remotes') : ''
  return { commits: parseLog(all, repo), unpushed: parseLog(unpushed, repo) }
}

const uniqueByHash = (commits: Commit[]) => [...new Map(commits.map(commit => [commit.hash, commit])).values()]

export async function readActivity(exec: Exec, root: string, now: number) {
  const repos = await findRepos(exec, root)
  const emails = await Promise.all(repos.map(repo => exec(['git', '-C', repo, 'config', 'user.email']).catch(() => '')))
  const authors = [...new Set(emails.filter(Boolean))]
  if (repos.length && !authors.length) throw new Error('git user.email is not set, so I cannot tell which commits are yours')

  const results = await Promise.allSettled(repos.map(repo => readRepo(exec, repo, authors)))
  const read = results.filter(result => result.status === 'fulfilled').map(result => result.value)
  return {
    commits: uniqueByHash(read.flatMap(({ commits }) => commits)).sort((a, b) => b.time - a.time),
    unpushed: uniqueByHash(read.flatMap(({ unpushed }) => unpushed)).filter(({ time }) => now - time < 14 * DAY),
    unreadable: repos.filter((_, i) => results[i]?.status === 'rejected'),
  }
}
