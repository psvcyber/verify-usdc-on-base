import { checkUsdcPayment, defaultClient } from './check-usdc.mjs';

const [hash, to, amount = '1.25'] = process.argv.slice(2);
if (!hash || !to) {
  console.error('usage: node diy/example.mjs <txHash> <yourReceivingAddress> [amount, default 1.25]');
  process.exit(2);
}
try {
  console.log(await checkUsdcPayment(defaultClient(), { hash, to, amount }));
} catch (e) {
  if (e instanceof TypeError) { console.error('Bad input: ' + e.message); process.exit(2); }
  throw e; // an RPC problem is not a verdict about the payment
}
