/**
 * Transaction count for an eth_getBlock* payload.
 *
 * A missing or non-array `transactions` field is an incomplete header.
 * An empty array is a real empty block and its length is 0.
 * viem's block formatter replaces a missing field with [], so callers must
 * count the raw JSON-RPC result before formatting.
 */

function transactionArray(block: unknown): readonly unknown[] | undefined {
  if (block === null || typeof block !== "object") return undefined;
  const transactions = (block as { transactions?: unknown }).transactions;
  return Array.isArray(transactions) ? transactions : undefined;
}

function blockNumberLabel(block: unknown): string | undefined {
  if (block === null || typeof block !== "object" || !("number" in block)) {
    return undefined;
  }
  const number = (block as { number?: unknown }).number;
  if (typeof number === "string" && number.length > 0) return number;
  if (typeof number === "number" && Number.isFinite(number)) return String(number);
  if (typeof number === "bigint") return number.toString();
  return undefined;
}

function incompleteBlockTransactionsMessage(blockId?: string): string {
  const where = blockId ? ` for block ${blockId}` : "";
  return (
    `RPC block response${where} omitted the transactions field or it was not an array. ` +
    "Refusing to report 0 transactions."
  );
}

/**
 * True when an eth_getBlock* result is present but has no transactions array.
 * `null` / `undefined` means the block was not found, not an empty block.
 */
export function rpcBlockOmitsTransactions(
  method: string,
  result: unknown,
): boolean {
  if (method !== "eth_getBlockByNumber" && method !== "eth_getBlockByHash") {
    return false;
  }
  if (result === null || result === undefined) return false;
  return transactionArray(result) === undefined;
}

/** Length of `transactions`, or an error when the field is not an array. */
export function transactionCountFromRpcBlock(block: unknown): number {
  const transactions = transactionArray(block);
  if (transactions === undefined) {
    throw new Error(
      incompleteBlockTransactionsMessage(blockNumberLabel(block)),
    );
  }
  return transactions.length;
}
