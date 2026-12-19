import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createPublicClient, http as vhttp } from 'viem';
import { base } from 'viem/chains';
import { checkUsdcPayment, USDC } from './check-usdc.mjs';

const TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const TX = '0x' + 'ab'.repeat(32), BH = '0x' + 'cd'.repeat(32);
const MERCHANT = '0x' + '11'.repeat(20), PAYER = '0x' + '22'.repeat(20), OTHER = '0x' + '33'.repeat(20), FAKE = '0x' + '44'.repeat(20);
const pad = (a) => '0x' + '0'.repeat(24) + a.slice(2);
const log = (addr, to, amt, idx) => ({ address: addr, topics: [TOPIC, pad(PAYER), pad(to)], data: '0x' + amt.toString(16).padStart(64, '0'), blockNumber: '0x64', transactionHash: TX, transactionIndex: '0x0', blockHash: BH, logIndex: '0x' + idx.toString(16), removed: false });
const blk = (number, hash) => ({ number, hash, parentHash: '0x' + '00'.repeat(32), nonce: '0x0000000000000000', sha3Uncles: '0x' + '00'.repeat(32), logsBloom: '0x' + '00'.repeat(256), transactionsRoot: '0x' + '00'.repeat(32), stateRoot: '0x' + '00'.repeat(32), receiptsRoot: '0x' + '00'.repeat(32), miner: MERCHANT, difficulty: '0x0', totalDifficulty: '0x0', extraData: '0x', size: '0x1', gasLimit: '0x1c9c380', gasUsed: '0x0', timestamp: '0x6000', transactions: [], uncles: [] });

let st, rpcCalls = 0;
const server = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    rpcCalls++;
    if (st.down) { res.statusCode = 503; return res.end('down'); }
    const q = JSON.parse(b), one = (x) => {
      let result;
      if (x.method === 'eth_getTransactionReceipt') result = st.missing ? null : { transactionHash: TX, transactionIndex: '0x0', blockHash: BH, blockNumber: '0x64', from: PAYER, to: USDC, cumulativeGasUsed: '0x5208', gasUsed: '0x5208', contractAddress: null, logs: st.logs, logsBloom: '0x' + '00'.repeat(256), status: st.status, effectiveGasPrice: '0x1', type: '0x2' };
      else if (x.method === 'eth_getBlockByNumber') result = x.params[0] === 'finalized' ? blk(st.finalized, '0x' + 'ee'.repeat(32)) : blk(x.params[0], st.blockHash);
      else return { jsonrpc: '2.0', id: x.id, error: { code: -32601, message: 'unexpected ' + x.method } };
      return { jsonrpc: '2.0', id: x.id, result };
    };
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(Array.isArray(q) ? q.map(one) : one(q)));
  });
});
await new Promise((r) => server.listen(0, r));
const client = createPublicClient({ chain: base, transport: vhttp(`http://127.0.0.1:${server.address().port}`, { retryCount: 0 }) });
const fresh = (o = {}) => (st = { status: '0x1', finalized: '0x6e', blockHash: BH, logs: [log(USDC, MERCHANT, 1250000n, 0)], missing: false, down: false, ...o });
const run = (o = {}) => checkUsdcPayment(client, { hash: TX, to: MERCHANT, amount: '1.25', ...o });
test.after(() => server.close());

test('exact finalized transfer of real USDC -> eligible', async () => { fresh(); assert.deepEqual(await run(), { action: 'eligible', reason: 'exact_finalized_match' }); });
test('lower-case recipient/amount formatting still matches', async () => { fresh(); assert.equal((await run({ to: MERCHANT.toLowerCase(), amount: '1.250000' })).action, 'eligible'); });
test('no receipt yet -> hold', async () => { fresh({ missing: true }); assert.deepEqual(await run(), { action: 'hold', reason: 'receipt_not_found' }); });
test('reverted -> reject', async () => { fresh({ status: '0x0' }); assert.deepEqual(await run(), { action: 'reject', reason: 'reverted' }); });
test('not finalized yet -> hold (even if everything else matches)', async () => { fresh({ finalized: '0x60' }); assert.deepEqual(await run(), { action: 'hold', reason: 'not_finalized_yet' }); });
test('block replaced (reorg) -> hold', async () => { fresh({ blockHash: '0x' + '99'.repeat(32) }); assert.deepEqual(await run(), { action: 'hold', reason: 'block_not_canonical' }); });
test('wrong amount -> reject', async () => { fresh(); assert.equal((await run({ amount: '9.00' })).action, 'reject'); fresh({ logs: [log(USDC, MERCHANT, 1249999n, 0)] }); assert.equal((await run()).action, 'reject'); });
test('wrong recipient -> reject', async () => { fresh({ logs: [log(USDC, OTHER, 1250000n, 0)] }); assert.equal((await run()).action, 'reject'); });
test('look-alike token emitting a Transfer -> reject', async () => { fresh({ logs: [log(FAKE, MERCHANT, 1250000n, 0)] }); assert.deepEqual(await run(), { action: 'reject', reason: 'no_single_exact_transfer' }); });
test('two identical matching transfers are ambiguous -> reject', async () => { fresh({ logs: [log(USDC, MERCHANT, 1250000n, 0), log(USDC, MERCHANT, 1250000n, 1)] }); assert.equal((await run()).action, 'reject'); });
test('extra unrelated transfers do not break an exact match', async () => { fresh({ logs: [log(USDC, OTHER, 5n, 0), log(USDC, MERCHANT, 1250000n, 1)] }); assert.equal((await run()).action, 'eligible'); });
test('RPC outage throws; it is not turned into a payment verdict', async () => { fresh({ down: true }); await assert.rejects(run()); });

test('malformed input throws TypeError and makes no RPC call', async () => {
  fresh();
  const bad = [
    { hash: '$h = (Get-Clipboard).Trim()' }, { hash: '0x123' }, { hash: '0x' + 'ab'.repeat(31) }, { hash: undefined }, { hash: 12345 },
    { to: '0x123' }, { to: undefined }, { to: 'vitalik.eth' },
    { amount: '1.0000004' }, { amount: '0' }, { amount: '0.000000' }, { amount: '-1' }, { amount: '1e6' }, { amount: ' 1.25' }, { amount: '1.' }, { amount: '.5' }, { amount: 1.25 }, { amount: undefined },
  ];
  rpcCalls = 0;
  for (const o of bad) await assert.rejects(run(o), { name: 'TypeError', message: /^(hash|to|amount) must be/ }, JSON.stringify(o));
  assert.equal(rpcCalls, 0, 'nothing may reach the RPC for bad input');
});
test('upper/lower-case hash and boundary amounts are accepted', async () => {
  fresh({ logs: [log(USDC, MERCHANT, 1n, 0)] });
  assert.equal((await run({ hash: TX.toUpperCase().replace('0X', '0x'), amount: '0.000001' })).action, 'eligible');
  fresh({ logs: [log(USDC, MERCHANT, 5000000n, 0)] });
  assert.equal((await run({ amount: '5' })).action, 'eligible');
});
