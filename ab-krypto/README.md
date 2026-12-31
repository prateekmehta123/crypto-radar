# AB krypto plan desk

Unofficial page that turns the plan in AB krypto's daily video into setups with entry, stop and targets, then paper-trades them. It never places orders.

- `index.html`, `engine.js`: the page and its rules. A new video does not change them.
- `plans.json`: one entry per video, newest first. This is the only file a new video changes.
- `validate.js`: run `node validate.js` before publishing. If it exits with 1, do not publish.

## Plan entry

`id` is the IST date (`2026-12-30`; add `-2` for a second video that day). `from` is the video's publish time in IST with `+05:30`. `video` is the 11-character id. `assets` holds any of `BTC`, `ETH`, `GOLD`; leave out a market he does not cover.

Each market has `bias` (his view, a few words), `note` (his plan in one to three plain sentences), `zones` and `setups`.

Zone: `n` name, `s` 1 for demand or -1 for supply, `lo`, `hi`, `tf`, and `at`, the second in the video.

Setup: `id`, `side`, `type`, `name`, `targets` (one or two, nearest first), `at`, and `src` with `level` and `targets`, each a sentence on where the number came from. Add `built: true` when the setup is worked out from a zone he marked but he does not call the trade.

| type | use it when he says | fields |
|---|---|---|
| `break-retest` | wait for a breakout or breakdown, then the retracement | `level`, optional `entry` when he names a pullback price away from the broken level (30 Dec style plans leave it out; 31 Dec breaks 51,477 and buys at 50,800) |
| `zone-reject` | take a rejection or bounce from a supply, demand or order block | `lo`, `hi`, optional `cancel` |
| `sweep-fail` | liquidity is taken, then the break fails and a lower high (or higher low) forms | `sweep`, `cap` |

The page works out the final entry and stop itself. Apart from the optional pullback `entry` price he names, do not write them in `plans.json`.

## His strategy

Trend follows swing breaks (BOS). It flips only when the protecting swing breaks (CHoCH). Never enter on the break: wait for the pullback. Major levels outrank minor ones. He takes direction from 1D and 4H and enters on 15m.

## Reading levels

Captions are auto-generated and drop digits. On 30 Dec 2026 they gave "4600" for a target his chart showed at 46,938. Check every spoken number against the price scale in the video frame. When they disagree, use the chart and say so in `src`. If a number cannot be read, leave that setup out.
