# gitchi

A blocky 3D pet that floats over Claude Code and eats your git commits. Ship, and it grows. Stop shipping, and it sulks.

![Gitchi growing from a hatchling to an elder, in different moods](docs/gitchi.png)

## Install

```sh
claude plugin install gitchi --marketplace juliusmarkwei/gitchi
```

It appears in new Claude Code sessions, and in ones that are already open (type `/reload-plugins` if one doesn't pick it up). It needs a recent Claude Code in its fullscreen layout: if you don't see the pet, type `/tui fullscreen`.

## Use

| Type in Claude Code | What happens |
| --- | --- |
| `/gitchi` | How your pet is doing |
| `/gitchi --position top-right` | Move it: `bottom-right`, `bottom-left`, `top-right`, `top-left` or `off` |
| `/gitchi --size large` | Resize it: `small`, `medium` or `large` |
| `/gitchi --root ~/code` | Set the folder that holds your repos |
| `/gitchi --name Biscuit` | Rename it |

Click the pet to stroke it. You can use several flags at once. A change reaches every open session within a few seconds.

A `small` or `medium` pet in `bottom-right`, the default, sits in front of the conversation. Claude Code only lets things up to 8 rows tall float in front, and only there, so a `large` pet and the other corners sit behind the text.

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

## In the terminal

There is also a `gitchi` command with a bigger, live pet. It needs Node 20 or newer.

```sh
git clone https://github.com/juliusmarkwei/gitchi
cd gitchi
pnpm install
pnpm add -g .
```

Run `gitchi` to watch it, `gitchi status` for one line, or `gitchi --help` for the same flags as above.

## Work on it

```sh
pnpm install
pnpm test
claude --plugin-dir .
```

The pet lives in `~/.config/gitchi/pet.json`. MIT licensed.
