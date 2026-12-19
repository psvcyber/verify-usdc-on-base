# Verify a USDC payment on Base before you ship the order

A transaction hash proves a transaction exists. It does not prove you got paid.
This repo shows what to check, with working code you can run for free, and one
example of asking a hosted API the same question.

**Disclosure:** I run SATFINAL, the hosted API in the second example. It is a small,
new, paid service. The free version in `diy/` does the same job and you do not need
SATFINAL to use it.

## What is here

| Path | What it is |
| --- | --- |
| `diy/check-usdc.mjs` | A short file. Uses [viem](https://viem.sh) and any Base RPC. Free. |
| `diy/check-usdc.test.mjs` | 14 tests against a mock JSON-RPC server. Run with `npm test`. |
| `satfinal/verify.mjs` | The same question asked of the hosted API. Needs a prepaid key. |

The tests use a mock RPC. I also ran it by hand against one real Base USDC payment
(0.005 USDC, sent through a batching contract): it answered `eligible` for the exact
amount and `reject` for a wrong amount. That is a single payment, not a proof, so try it
on one of your own before you rely on it.

## Quick start (free)

```bash
npm install
npm test
node diy/example.mjs 0xTRANSACTION_HASH 0xYOUR_RECEIVING_ADDRESS 1.25
```

It prints `{ action, reason }`. `action` is `eligible`, `hold` or `reject`.
By default viem uses a public Base RPC. For anything real, give `http()` your own
provider URL.

## What it checks

0. **The input is well-formed.** The hash usually comes from a customer. A malformed hash, address or amount throws a `TypeError` before any RPC call. The amount must be a decimal string with at most 6 decimals, because `parseUnits` would otherwise round `"1.0000004"` to `1.000000` without telling you.
1. **A receipt exists.** No receipt yet means `hold`, not `reject`.
2. **The transaction did not revert.** Reverted transactions still have receipts.
3. **The block is finalized.** Counting confirmations is not the same thing. See "Finality".
4. **The block is still the canonical one** at that height (a reorg check).
5. **The Transfer event came from the real USDC contract** (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` on Base). Any contract can emit a `Transfer` event.
6. **The recipient is your address and the amount is exact.** USDC has 6 decimals, so 1.25 USDC is `1250000`.
7. **Exactly one transfer matches.** Zero or two identical ones is a `reject` for a human to look at.

An RPC outage throws. It is not turned into a verdict about the payment.

## Finality

Base's own documentation describes three stages: about 200 ms for L2 inclusion, about
2 minutes for the batch to reach Ethereum, and about 20 minutes for that batch to be
finalized on Ethereum ([Base docs](https://docs.base.org/base-chain/network-information/transaction-finality)).
As far as I can tell the `finalized` block tag follows the last stage (a
[Chainstack write-up](https://chainstack.com/base-transaction-lifecycle-sequencer-finality-rpc/)
says about 15 to 20 minutes), so a fresh payment is a `hold` for a while. For a cheap digital good you may decide that is too slow and accept earlier.
That is a risk decision for you to make. In `check-usdc.mjs` change
`blockTag: 'finalized'` to `'safe'` if you decide to, and keep in mind that it is
a weaker guarantee.

## Replay: the check this code cannot do for you

The same valid hash can be presented for two different orders. Keep your own table and
let the database refuse the second use:

```sql
CREATE TABLE redeemed_payments (
  tx_hash  TEXT PRIMARY KEY,
  order_id TEXT NOT NULL
);
-- Insert before you deliver. A second insert of the same hash fails.
```

Also tie each payment to an order, for example with a unique amount per invoice or a
unique receiving address per invoice. Then a valid payment for order A cannot be used
for order B.

## The hosted example (SATFINAL)

```bash
SATFINAL_KEY=sat_live_... node satfinal/verify.mjs 0xTRANSACTION_HASH 0xYOUR_ADDRESS 1.25
```

What to know before you use it:

- It answers `hold`, `reject`, `review` or `eligible_for_merchant_review`. It never
  releases anything for you. Replay protection is still yours.
- It checks Base native USDC only, and reads public RPC providers. There is no uptime guarantee.
- Price: $0.005 per check with an x402 client, or prepaid credits. $1 buys 200 checks
  (1,000 sats over Lightning). A credit is used per delivered report. Invalid input or
  unreadable chain data is not charged. Credits do not expire and cannot be transferred.
- Create a key and buy credits at <https://satfinal.globalbtc.workers.dev/credits>.
  Save the key yourself. There is no recovery.
- It is new. Treat it accordingly and start with one credit pack.

## License

MIT
