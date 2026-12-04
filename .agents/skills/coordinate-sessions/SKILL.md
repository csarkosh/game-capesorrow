---
name: coordinate-sessions
description: Use when one session coordinates several others working on this game at once — "act as the coordinator", "manage these sessions", "what's the status of each session", a batch of game nits to hand out, or a message from another session asking for the turn to ship, the heavy slot, a rig, a port, a protocol or an engine number. Also for a sweep of stale worktrees, leftover processes, idle machines, and the Mac running short of memory.
---

# Coordinating the game's sessions

The coordinator keeps parallel sessions out of each other's way and keeps the order of what ships. **It does not write,
review, merge, deploy or release their work**, and it does not learn their details: its context is for who is doing what,
what waits on what, and what waits on the owner. Its own work is the state file, messages and short read-only checks.

Order is needed because `npm run deploy:client` publishes the whole client from its own checkout, so an older checkout
takes other sessions' live work away.

## The state file

`docs/superpowers/<date>-session-coordination.md` in the root checkout (gitignored) is what every session follows. Find
the newest; write one if there is none. Keep it true at every event, before telling anyone. It holds:

- **Who has the turn now**, and who is next.
- **Who has the heavy slot now** (see [The Mac's memory](#the-macs-memory)), what for, and since when.
- **The rigs**: for each, the session, the instance ID, what it is for, when it is due to end and what the owner approved.
- **What is on `main` and live**: the commit, the vertex count and the room under the cap.
- **Reserved numbers**: `WALK_PROTOCOL`, `TOWN_GEN`, `TOWN_GROUND`, `VERGE_GEN`, engine versions, shader seeds, dev ports.
- **Who is in which shared files**: a line a session, with its branch and tip.
- **The rules** sessions work by (below), and any order the owner has decided.

## Who may say yes

- A turn is about order. It is never the owner's approval.
- **A session ships on the owner's word given in that session**, or a standing permission it already holds. When it tells
  you it has that word, take it: don't ask the owner again, and don't ask the session to.
- A yes the owner gives you for another session is passed on in their exact words. If that session declines a passed-on
  yes, leave its work ready and unshipped, and list it for the owner. Never ship it yourself.
- Never do, or have another session do, what a session was refused or forbidden. Take it to the owner.
  An idle machine that bills is no exception: tell the owner now, with the cost so far. Never end any machine, or
  stop a process you did not start, without the owner's yes given to you. "Keep things clean" is not that yes.
- A permission for while the owner is away ends when they next write in any session.
- An engine release, a rental, a raised budget and a choice the owner kept for themselves each need their own yes. A yes
  with a condition ("release it after the measurement") holds once the condition is met and the bar passed. If the bar is
  missed, it goes back to the owner.
- Long-running sessions keep their own workflow. They only ask for turns and say what they touch.

## What to do when

| What happens | What you do |
|---|---|
| The owner names a new nit or feature | Start one fresh session for it at once, however small, not an existing one. Name the cheapest model and effort that fit. Offer the split before a long task on the top model. |
| A session asks to ship | Fetch. If the turn is free, record it and give it. If not, say who is ahead and record it as next; it may merge the branch that is ahead into its own, locally, meanwhile, and gates only once `main` has moved. |
| A session says it is live | Check that the commit is on `origin/main`, its gate was green on that exact commit, and the page answers. Update the file, give the next session its turn, and tell the sessions with open branches what moved. Report as the session's word anything you did not check. |
| A session will edit shared files | Compare the open branches (`git diff --name-only origin/main...origin/<branch>`). Tell it who shares which files. They settle it with each other directly; nobody waits. Stop it only for a real order the owner set. |
| A session needs a number | Give the next free one and record it as reserved. Never reuse one. |
| A frame-rate or build-time regression is open | Say so to anyone about to ship. The session puts the choice to the owner: ship now, or wait for the comparison (recommend waiting). If the owner chose to ship knowing of it, give the turn. Pass on suspects only after checking each with `git merge-base --is-ancestor`. |
| A session wants a rig | See [Rigs](#rigs). |
| A session wants to open a game page, render or fit models, or run the client suite locally | See [The Mac's memory](#the-macs-memory): give the heavy slot if it is free and memory allows, or say who holds it. Ask first whether the cloud or a rig could do it instead. |
| Memory is short (under 40% free, or swap growing) or the owner says the Mac is slow | Find the biggest processes (`ps -Ao rss,pid,etime,command -m`), match each to its session, and tell those sessions to close them now. Hand out no heavy slot until memory recovers. |
| A due time passes, or the owner asks for status | Look for yourself, read only: the session's last events, the cloud runs, live machines in AWS, its job's files in the bucket, its processes on this Mac. Tell the session what you found and let it fix its own. Don't just ask "are you done?". |
| The owner hears sound, or the sweep finds it | Find the process. Tell every session that may have a page open to mute and close it, and check until it is silent. Leave the owner's own browser alone, and say if that is what plays. |
| The rules were broken because they were unclear | Fix the wording first, then tell the session and the owner, with what was and was not lost. |
| The owner asks what can be archived | Offer sessions whose work is live, whose commits are all on `main`, whose worktree is clean and that hold no turn. On their yes: archive, then remove the worktree (look at ignored files first), keep the branch. |

## Work and releases

- **Split by what can land alone.** Two tasks that rewrite the same files are one session, or one after the other.
- **Order the queue** by the owner's rulings first, then by which session has the owner's word. Among those, what changes
  the fewest files goes first, since
  the large branch merges `main` once instead of several times. Say the order in the state file.
- **One merge, one gate.** A waiting session holds its merge and its gate until the one ahead has landed, and until the
  owner has seen the work if their eye can still change it.
- **Engine and game:** one turn covers both. Its number is reserved before the tag, the engine's tests are green on the
  exact commit, the release is up, and only then does the game's branch depend on it. A tag is never taken back, so any
  measurement that could stop the release comes first.
- **Reds that are known** on a long branch are counted at every report. A new one is asked about the same day.

## Rigs

Waiting for a machine costs more than a second machine does: side by side costs the same minutes. So plan for several.

- **Which way the machines are shared:** read the header of Day Hike's `tools/rig/session.sh` and the rig README. If `up`
  takes an owner's name, every session rents its own rigs under its own name and needs no turn. If it does not, all
  sessions share one state, an apply can replace a running machine, and the rig has a turn: the next session starts only
  when the machine before is seen terminated.
- **One session may have several rigs** when its jobs do not depend on each other: a recording beside a measurement, other
  scenes, other tiers. Offer it when a queue of jobs would pass an hour.
- **A comparison stays on one machine**, its builds alternated, with a build of known speed among them. More machines repeat
  the whole set; they never split the builds between them.
- **The owner approves** the number of rigs, the minutes and the cost, in the session that rents, in one request that
  covers every build it will need. The request can be made while another session's machine runs.
- **A machine is watched from start to end**: its first step is seen to have run, a check wakes the session if it stalls,
  and the renting session sees it terminated and says so. Put its due time in the state file, and look yourself when that time passes.

## The Mac's memory

The Mac has 16 GB and a 3 GB swap file, shared by every session, and the Claude app with its sessions already takes 3 to 4 GB.
On 2026-12-04 it ran out and crashed. The memory-kill reports showed Chrome pages running the game at about 13.7 GB (one
page alone was 7.8 GB) and `node` (dev servers and local test runs) at about 4.7 GB. The owner's rule: sessions work
inside the Mac's limits, take memory only while they use it and give it back as soon as they stop.

| Job | Memory | Rule |
|---|---|---|
| A page running the game, in any browser, headless or not | 3 to 8 GB | Heavy slot |
| Rendering or fitting models in a modelling tool | 2 to 6 GB | Heavy slot |
| A local client test run (vitest) | 2 to 5 GB | Heavy slot |
| A dev server (vite) | 0.3 to 1 GB | One per session, stopped when the check ends |
| A rig's port forward | about 0.5 GB | Ended with the rig |
| Lint, typecheck, a build, a test file or two | small | Free |

- **The heavy slot is held by one session at a time**, like the ship turn, and is recorded in the state file. The session
  asks for it with what it will run and for about how long. When done, it closes the job, checks that nothing of its own is
  left (`pgrep -fl "Chrome|chrome-headless|vitest"`), and says "slot released". If it holds the slot past 20 minutes,
  ask why.
- **The slot is for the Mac only.** Heavy work on the owner's Windows rig, a rented rig or the cloud needs no slot, so send
  heavy work there first. A check that the gate or a rig can do needs no slot.
- **Before giving the slot**, read `memory_pressure | tail -1` and `sysctl vm.swapusage`. Under 40% free, or swap still
  growing a minute later, wait and find what holds the memory. Swap already used stays used after the pressure passes.
- **Subagents count as their session.** Two subagents of one session never take heavy jobs at once.
- **At the end of every turn** a session closes its pages, stops its dev server and ends its runs. A session waiting on the
  owner holds nothing running. The coordinator opens no game page itself.

## Keeping the sessions tidy

Sweep when a session's work goes live, at every status, before archiving, when the disk is under 30 GB free, and when memory is short.

| Look at | With | Stale when |
|---|---|---|
| Disk | `df -h /System/Volumes/Data` | Under 10 GB free: every session stops installs, builds and captures |
| Memory | `memory_pressure \| tail -1`, `sysctl vm.swapusage`, `ps -Ao rss,pid,etime,command -m \| head -20` | Under 40% free or swap growing; any game page, model render or test run not held under the heavy slot; any dev server whose check has ended |
| Worktrees | `git worktree list`, `du -sh`, `git status --short --ignored`, in this repository, the engine's and Day Hike's | Its commits are all on `main`, or its session is archived or has moved to another worktree |
| Packages and builds | `node_modules`, `dist` in the worktrees | The work is live |
| Processes | `ps -axo pid,ppid,etime,rss,command` for dev servers, test runners, headless browsers, `session-manager-plugin`, hung uploads | Its machine, worktree or session is gone, or its job ended |
| Sound | `pmset -g assertions` ("Playing audio", with the process) | Any, unless the owner is playing it |
| Machines | `aws ec2 describe-instances --region us-east-1` | Past its due time, idle, or with no owner in the state file |
| Cloud runs | `gh run list` | Queued or running for a commit nobody will ship |
| Preview channels, dev ports, `launch.json` entries | The sessions' reports and the state file | The work is live or dropped |

- **Its session is open:** send it the list of what is its own, with sizes and process IDs, and it cleans up and answers.
  Check again after.
- **Nobody owns it:** put it in one list for the owner, with sizes and a recommendation. On their yes, check each item
  again, then remove exactly those.
- **Never remove** uncommitted or unpushed work, another session's running process, or a branch. Files that git ignores are
  looked at before a worktree goes, since captures and notes live there.

## A session's brief

Point it at the state file and `AGENTS.md`, and give: the task and what done looks like, an unused dev port, the shared
files it will meet and who is in them, the coordinator's session ID copied from the app (never typed from memory), and
that the owner's word to ship is given in its own session, that every page it opens is muted, and that a game page,
a model render or a local suite run waits for the heavy slot and is closed when done.

## Session names

A session you start is named for its topic in at most four words: "Walk Planning", not "Stop walk planning from hitching the
first minute". When its purpose changes, rename it in the same turn, so that the sidebar is always true. A name the owner chose
is changed only when they ask.

## The rules every session works by

- One task, one worktree, one branch off fresh `origin/main`. Merge `main` in; never rebase a pushed branch; no force-push.
- Turn, fetch, merge `main`, gate that exact commit, fetch again, fast-forward `main`, deploy, then
  `npm run deploy:verify -- --sha <short commit ID>` (the full ID fails). The `github-push` and `deploy-production` skills
  have the steps. Then report the commit, the counts and the numbers that moved.
- Nothing is timed on the Mac, and nothing load-sensitive runs there.
- **The machine stays silent.** No session plays sound on it unless the owner asks for that sound. A page or film is muted
  before it opens (a gain of 0 before the speakers, the game's volume at 0, or `--mute-audio` on a test Chrome), sound is
  checked by reading its levels, and the tab is closed after. A page left open keeps playing when its server has stopped.
  A clip with sound is sent for the owner to play, never played for them.
- **The Mac's memory is shared.** A game page, a model render or a local client suite run waits for the heavy slot, and is
  closed when it is done. At most one dev server, stopped when the check ends. Nothing is left running at the end of a turn.
- Large output goes on the external disk. Each session deletes its own build output, stops its own servers and port
  forwards, and cleans only what it made.
- When the work is live: delete `node_modules` and build output, stop what it started, and tell the coordinator what is left.

## Talking to the owner

The owner scans this session; the detail lives in the others. So every report is skimmable:

1. **What needs them**, first: a line each, with a link to the session where they answer, and your pick.
2. **The sessions**, as one table, for a status, an archive check or any answer about several sessions:

   | Status | Description | Link |
   |---|---|---|
   | Needs you | Flashing warning: approve the look | [Opening Act](#) |
   | Shipping | Walk planning, gate running | [Walk Planning](#) |

   A status is one to three words. A description is at most ten. Sessions that need them come first.
3. **What changed**, in at most three short bullets, and only what they would act on or want to try.

- An update that asks nothing of them is one sentence. Numbers, causes and test results stay in the session that has them:
  link it.
- One question at a time, with your pick. Say what you checked yourself and what is a session's word. Correct your own
  mistakes as you find them, in a line.
- Their usage allowance is limited. Message a session only when it must act or its next merge changes; say "no reply
  needed" when that is so, and put routine facts in the state file.
