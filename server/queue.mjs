export function createQueue(store, publish, capacity = 3) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 8)
    throw new RangeError('Invalid queue capacity')
  let cycle = null
  let active = 0
  let stopped = false
  let failure = null

  async function send({ channelId, post }) {
    let result
    try {
      result = await publish(channelId, post)
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim()
          ? error.message.slice(0, 1000)
          : '发布失败，请核对平台记录后重试'
      store.finishDelivery(post.id, channelId, { error: message })
      return
    }
    // Never retry a send on a database error. Recovery reports its outcome as unknown.
    store.finishDelivery(post.id, channelId, { url: result?.url, remoteId: result?.remoteId })
  }

  function pump() {
    try {
      while (!stopped && !failure && active < capacity) {
        const job = store.claimDelivery()
        if (!job) break
        active++
        send(job)
          .catch((err) => {
            failure = err
          })
          .finally(() => {
            active--
            pump()
          })
      }
    } catch (error) {
      failure = error
    }
    if (!active && cycle) {
      const settled = cycle
      cycle = null
      if (failure) {
        settled.reject(failure)
        failure = null
      } else settled.resolve()
    }
  }

  function tick() {
    cycle ??= Promise.withResolvers()
    const result = cycle.promise
    pump()
    return result
  }
  return {
    tick,
    retry: (postId) => store.retryFailed(postId),
    recover: () => store.recoverInterrupted(),
    async stop() {
      stopped = true
      await cycle?.promise
    },
  }
}
