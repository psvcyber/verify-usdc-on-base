// Check that a Base USDC payment really happened, using only a public RPC and viem.
// Returns { action, reason }, or throws TypeError on malformed input. It never "releases" anything: tying the payment to YOUR order
// and refusing a hash you have already used is your job (see README, "Replay").
import { createPublicClient, http, parseAbi, parseEventLogs, parseUnits, getAddress, isHash, isAddress } from 'viem';
import { base } from 'viem/chains';

// Native USDC on Base (Circle). A look-alike token can emit a Transfer event too, so check the address.
export const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const abi = parseAbi(['event Transfer(address indexed from, address indexed to, uint256 value)']);
const hold = (reason) => ({ action: 'hold', reason });

export const defaultClient = () => createPublicClient({ chain: base, transport: http() });

export async function checkUsdcPayment(client, { hash, to, amount }) {
  // 0. The hash usually comes from a customer: reject junk before any RPC call. Amount is a decimal string
  //    with at most 6 decimals, because parseUnits would silently round "1.0000004" to 1.000000.
  if (!isHash(hash)) throw new TypeError('hash must be a 0x-prefixed 32-byte transaction hash');
  if (!isAddress(to, { strict: false })) throw new TypeError('to must be a 0x-prefixed 20-byte address');
  if (typeof amount !== 'string' || !/^(0|[1-9]\d*)(\.\d{1,6})?$/.test(amount) || parseUnits(amount, 6) === 0n)
    throw new TypeError('amount must be a positive decimal string with at most 6 decimals, like "1.25"');

  // 1. The transaction must have a receipt.
  let receipt;
  try {
    receipt = await client.getTransactionReceipt({ hash });
  } catch (e) {
    if (e?.name === 'TransactionReceiptNotFoundError') return hold('receipt_not_found');
    throw e; // RPC trouble is not a payment verdict
  }
  // 2. Reverted transactions have receipts too.
  if (receipt.status !== 'success') return { action: 'reject', reason: 'reverted' };

  // 3. Wait for finality. Counting confirmations is not the same thing.
  const finalized = await client.getBlock({ blockTag: 'finalized' });
  if (finalized.number < receipt.blockNumber) return hold('not_finalized_yet');

  // 4. The block at that height must still be the block the receipt came from.
  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (block.hash !== receipt.blockHash) return hold('block_not_canonical');

  // 5. Exactly one Transfer of real USDC, to your address, for the exact amount (USDC has 6 decimals).
  const want = parseUnits(amount, 6);
  const hits = parseEventLogs({ abi, logs: receipt.logs, eventName: 'Transfer' }).filter(
    (l) => getAddress(l.address) === getAddress(USDC) && getAddress(l.args.to) === getAddress(to) && l.args.value === want,
  );
  if (hits.length !== 1) return { action: 'reject', reason: 'no_single_exact_transfer' };
  return { action: 'eligible', reason: 'exact_finalized_match' };
}
