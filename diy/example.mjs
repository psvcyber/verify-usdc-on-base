import { checkUsdcPayment, defaultClient } from './check-usdc.mjs';

const result = await checkUsdcPayment(defaultClient(), {
  hash: process.argv[2],          // the transaction hash the customer sent you
  to: process.argv[3],            // YOUR receiving address
  amount: process.argv[4] ?? '1.25', // the exact USDC amount you asked for
});
console.log(result);
