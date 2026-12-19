// Only use for live reads before their results enter reconciliation. Returning
// undefined rejects the whole read, never an empty set of logs or a fake head.
export function unavailableLiveRead(error, common, chain) {
  if (
    error?.name !== "TimeoutError" &&
    !(
      error?.name === "HttpRequestError" &&
      [429, 502, 503, 504].includes(error.status)
    )
  ) {
    throw error;
  }
  if (!common.shutdown.isKilled) {
    common.logger.warn({
      msg: "RPC unavailable, retrying on next head poll",
      chain: chain.name,
      chain_id: chain.id,
      status: error.status
    });
  }
  return undefined;
}
