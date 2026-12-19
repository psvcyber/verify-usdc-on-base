// Hosted version of the same check: SATFINAL, a paid API run by the author of this repo.
// You need a prepaid key (see README). Usage:
//   SATFINAL_KEY=sat_live_... node satfinal/verify.mjs <txHash> <yourReceivingAddress> <amount, e.g. 1.25>
const base = process.env.SATFINAL_URL ?? 'https://satfinal.globalbtc.workers.dev';
const [hash, to, amount] = process.argv.slice(2);
if (!process.env.SATFINAL_KEY || !hash || !to || !amount) {
  console.error('usage: SATFINAL_KEY=sat_live_... node satfinal/verify.mjs <txHash> <yourReceivingAddress> <amount>');
  process.exit(2);
}

const res = await fetch(base + '/v1/credits/verify', {
  method: 'POST',
  headers: {
    Authorization: 'Bearer ' + process.env.SATFINAL_KEY,
    'Idempotency-Key': crypto.randomUUID(), // new per check; reuse it only to retry the same request
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ transaction_hash: hash, expected_recipient: to, expected_amount: amount }),
});
const report = await res.json();
if (!res.ok) {
  console.error(res.status, report.error ?? report);
  process.exit(1);
}
const d = report.reports[0].decision;
console.log(d.action, '-', d.reason, '| credits left:', report.prepaid.balance);
// d.action: hold | reject | review | eligible_for_merchant_review
// "eligible_for_merchant_review" is not permission to ship: you still tie it to your order and your own redeemed-hash list.
