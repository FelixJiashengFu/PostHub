export function createQueue(store, publish) {
  let running = null

  async function drain() {
    for (;;) {
      const job = store.claimDelivery()
      if (!job) return
      const { channelId, post } = job
      let result
      try {
        result = await publish(channelId, post)
      } catch (error) {
        const message =
          error instanceof Error && error.message.trim()
            ? error.message.slice(0, 1000)
            : '发布失败，请核对平台记录后重试'
        store.finishDelivery(post.id, channelId, { error: message })
        continue
      }
      // A failed database write after a successful send must never trigger an automatic resend.
      store.finishDelivery(post.id, channelId, { url: result?.url, remoteId: result?.remoteId })
    }
  }

  function tick() {
    running ??= Promise.resolve()
      .then(drain)
      .finally(() => {
        running = null
      })
    return running
  }

  return {
    tick,
    retry: (postId) => store.retryFailed(postId),
    recover: () => store.recoverInterrupted(),
  }
}
