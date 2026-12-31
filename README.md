# gitchi

A blocky 3D pet that floats over your terminal and eats your git commits. Ship, and it grows. Stop shipping, and it sulks.

![Gitchi growing from a hatchling to an elder, in different moods](docs/gitchi.png)

## Install

### On every terminal window (macOS)

```sh
git clone https://github.com/juliusmarkwei/gitchi
cd gitchi
pnpm install
pnpm add -g .
gitchi install
```

The pet floats over each terminal window, including the ones already open, and comes back when you log in. A window with several splits or tabs gets one pet, on the right. It works with Warp, Terminal, iTerm2, Ghostty, kitty, WezTerm, Alacritty, Hyper, Tabby and Rio.

It needs Node 20 or newer and Apple's command line tools (`xcode-select --install`), and asks for no special permissions. Keep the folder: the pet runs from it. `gitchi uninstall` removes the overlay and keeps your pet.

### In Claude Code only (any system)

```sh
claude plugin install gitchi --marketplace juliusmarkwei/gitchi
```

It appears in new Claude Code sessions, and in ones that are already open (type `/reload-plugins` if one doesn't pick it up). It needs a recent Claude Code in its fullscreen layout: if you don't see the pet, type `/tui fullscreen`.

You can have both. Where the pet already floats over the terminal window, the one inside Claude Code hides.

## Use

| In a terminal | In Claude Code | What happens |
| --- | --- | --- |
| `gitchi status` | `/gitchi` | How your pet is doing |
| `gitchi --position top-right` | `/gitchi --position top-right` | Move it: `bottom-right`, `bottom-left`, `top-right`, `top-left` or `off` |
| `gitchi --size large` | `/gitchi --size large` | Resize it: `small`, `medium` or `large` |
| `gitchi --root ~/code` | `/gitchi --root ~/code` | Set the folder that holds your repos |
| `gitchi --name Biscuit` | `/gitchi --name Biscuit` | Rename it |

You can use several flags at once. A change shows up everywhere within a few seconds. Click the pet to stroke it, or run `gitchi` for a bigger, live view.

Inside Claude Code, a `small` or `medium` pet in `bottom-right` sits in front of the conversation. Claude Code only lets things up to 8 rows tall float in front, and only there, so a `large` pet and the other corners sit behind the text. The pet on terminal windows is always in front.

## What it eats

Gitchi looks through the git repos in your code folder (it finds `~/Develop`, `~/code`, `~/Projects` and similar by itself) and counts the commits made with your git email since it hatched. It only reads local git history and sends nothing anywhere.

| Since your last commit | Mood |
| --- | --- |
| under 4 hours | ecstatic |
| under a day | happy, or suspicious if you have unpushed commits |
| 1 to 2 days | peckish |
| 2 to 4 days | grumpy |
| over 4 days | feral |

It hatches at 0 commits and becomes a kid at 10, an adult at 50 and an elder at 200.

## Work on it

```sh
pnpm install
pnpm test
claude --plugin-dir .
```

The pet lives in `~/.config/gitchi/pet.json`. MIT licensed.
