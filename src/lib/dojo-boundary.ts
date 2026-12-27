/** Cina’s isolated Dojo capability is intentionally unavailable until qualified. */
export function dojoStatus() {
  return { provider: 'dojo', available: false, qualified: false, manual: true } as const;
}

export function dojoUnavailable() {
  return { ...dojoStatus(), code: 'DOJO_UNAVAILABLE', error: 'Dojo is not connected to Cina. Continue manually; no external AI provider was used.' } as const;
}
