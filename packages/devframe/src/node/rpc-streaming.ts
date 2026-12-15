import type {
  DevframeNodeRpcSessionMeta,
  RpcFunctionsHost,
  RpcStreamingChannel,
  RpcStreamingChannelOptions,
  RpcStreamingHost,
} from 'devframe/types'
import type { StreamErrorPayload, StreamReader, StreamSink } from 'devframe/utils/streaming-channel'
import { createStreamReader, createStreamSink } from 'devframe/utils/streaming-channel'
import { createDebug } from 'obug'
import { DEVFRAME_EVENTS } from '../events'
import { diagnostics } from './diagnostics'

const debug = createDebug('devframe:rpc:streaming')

const STREAM_KEY_SEPARATOR = '\x1F'

function streamKey(channel: string, id: string): string {
  return `${channel}${STREAM_KEY_SEPARATOR}${id}`
}

interface ServerStreamRecord<T = any> {
  sink: StreamSink<T>
  subscribers: Set<DevframeNodeRpcSessionMeta>
  unbinders: (() => void)[]
  /** Timer scheduled when stream closes with no subscribers; cleared on resubscribe. */
  retentionTimer?: ReturnType<typeof setTimeout>
}

interface ServerInboundRecord<T = any> {
  reader: StreamReader<T>
  /** First session that wrote to this inbound; locks ownership for cleanup. */
  uploaderMeta?: DevframeNodeRpcSessionMeta
}

interface ChannelState<T = any> {
  name: string
  options: Required<RpcStreamingChannelOptions>
  streams: Map<string, ServerStreamRecord<T>>
  inbound: Map<string, ServerInboundRecord<T>>
}

/**
 * Build the server-side streaming host. Mirrors the layout of
 * `createRpcSharedStateServerHost`: registers a fixed set of internal
 * RPC methods (`subscribe` / `unsubscribe` / `cancel`) once, then per-channel
 * state lives in a `Map<channelName, ChannelState>`.
 */
export function createRpcStreamingServerHost(rpc: RpcFunctionsHost): RpcStreamingHost {
  const channels = new Map<string, ChannelState>()

  function findStream(channelName: string, id: string): ServerStreamRecord | undefined {
    return channels.get(channelName)?.streams.get(id)
  }

  function freeStreamNow(state: ChannelState, id: string): void {
    const record = state.streams.get(id)
    if (!record)
      return
    if (record.retentionTimer) {
      clearTimeout(record.retentionTimer)
      record.retentionTimer = undefined
    }
    for (const off of record.unbinders) off()
    state.streams.delete(id)
    debug('freed', state.name, id)
  }

  function maybeFreeStream(state: ChannelState, id: string): void {
    const record = state.streams.get(id)
    if (!record)
      return
    if (!record.sink.closed || record.subscribers.size > 0)
      return

    // Closed and no subscribers: either free now or hold for replay.
    const retention = state.options.closedStreamRetention
    if (retention <= 0) {
      freeStreamNow(state, id)
      return
    }
    // Schedule free unless a subscriber resurrects the stream first.
    if (record.retentionTimer)
      return // already scheduled
    record.retentionTimer = setTimeout(freeStreamNow, retention, state, id)
  }

  function cancelRetention(record: ServerStreamRecord): void {
    if (record.retentionTimer) {
      clearTimeout(record.retentionTimer)
      record.retentionTimer = undefined
    }
  }

  rpc.register({
    name: 'devframe:streaming:subscribe',
    type: 'event',
    handler(channelName: string, id: string, opts?: { afterSeq?: number }) {
      const state = channels.get(channelName)
      if (!state) {
        diagnostics.DF0030({ channel: channelName, id }, { method: 'error' })
        return
      }
      const record = state.streams.get(id)
      if (!record) {
        diagnostics.DF0030({ channel: channelName, id }, { method: 'error' })
        return
      }
      const session = rpc.getCurrentRpcSession()
      if (!session)
        return
      cancelRetention(record)
      if (!record.sink.closed) {
        session.meta.subscribedStreams ??= new Set()
        session.meta.subscribedStreams.add(streamKey(channelName, id))
        record.subscribers.add(session.meta)
      }

      const afterSeq = opts?.afterSeq ?? 0
      for (const buffered of record.sink.buffer) {
        if (buffered.seq > afterSeq) {
          rpc.broadcast({
            method: DEVFRAME_EVENTS.broadcast.streamingChunk,
            args: [
              channelName,
              id,
              buffered.seq,
              buffered.chunk,
            ],
            event: true,
            optional: true,
            filter: client => client.$meta === session.meta,
          })
        }
      }
      if (record.sink.closed) {
        rpc.broadcast({
          method: DEVFRAME_EVENTS.broadcast.streamingEnd,
          args: [channelName, id, undefined],
          event: true,
          optional: true,
          filter: client => client.$meta === session.meta,
        })
        maybeFreeStream(state, id)
      }
    },
  })

  rpc.register({
    name: 'devframe:streaming:unsubscribe',
    type: 'event',
    handler(channelName: string, id: string) {
      const state = channels.get(channelName)
      const record = state?.streams.get(id)
      const session = rpc.getCurrentRpcSession()
      if (!session)
        return
      session.meta.subscribedStreams?.delete(streamKey(channelName, id))
      if (state && record) {
        record.subscribers.delete(session.meta)
        maybeFreeStream(state, id)
      }
    },
  })

  rpc.register({
    name: 'devframe:streaming:cancel',
    type: 'event',
    handler(channelName: string, id: string) {
      const record = findStream(channelName, id)
      if (!record)
        return
      // Cooperative cancel: only abort if the cancelling session was the
      // last subscriber. Otherwise other clients still want the stream.
      const session = rpc.getCurrentRpcSession()
      if (!session)
        return
      record.subscribers.delete(session.meta)
      session.meta.subscribedStreams?.delete(streamKey(channelName, id))
      if (record.subscribers.size === 0)
        record.sink.abort('cancelled by client')
    },
  })

  rpc.register({
    name: 'devframe:streaming:upload-chunk',
    type: 'event',
    handler(channelName: string, id: string, seq: number, chunk: any) {
      const state = channels.get(channelName)
      const record = state?.inbound.get(id)
      if (!record) {
        diagnostics.DF0030({ channel: channelName, id }, { method: 'error' })
        return
      }
      // Lock the inbound to the first session that writes; subsequent
      // chunks from a different session are ignored. The action handler
      // returned the id to one specific caller, so this is the
      // expected ownership model.
      if (!record.uploaderMeta) {
        const session = rpc.getCurrentRpcSession()
        if (session) {
          record.uploaderMeta = session.meta
          session.meta.uploadingStreams ??= new Set()
          session.meta.uploadingStreams.add(streamKey(channelName, id))
        }
      }
      record.reader._push(seq, chunk)
    },
  })

  rpc.register({
    name: 'devframe:streaming:upload-end',
    type: 'event',
    handler(channelName: string, id: string, error?: StreamErrorPayload) {
      const state = channels.get(channelName)
      const record = state?.inbound.get(id)
      if (!record)
        return
      record.reader._end(error)
      if (record.uploaderMeta) {
        record.uploaderMeta.uploadingStreams?.delete(streamKey(channelName, id))
      }
      state?.inbound.delete(id)
    },
  })

  function createChannel<T>(name: string, opts: RpcStreamingChannelOptions = {}): RpcStreamingChannel<T> {
    if (channels.has(name))
      throw diagnostics.DF0032({ channel: name })

    const replayWindow = opts.replayWindow ?? 0
    const state: ChannelState<T> = {
      name,
      options: {
        replayWindow,
        /**
         * Default to a 30-second hold when replay is enabled so late
         * subscribers can join after the producer finishes.
         */
        closedStreamRetention: opts.closedStreamRetention ?? (replayWindow > 0
          ? 30_000
          : 0),
      },
      streams: new Map(),
      inbound: new Map(),
    }
    channels.set(name, state)

    function start(startOpts: { id?: string } = {}): StreamSink<T> {
      const sink = createStreamSink<T>({
        id: startOpts.id,
        replayWindow: state.options.replayWindow,
      })

      const record: ServerStreamRecord<T> = {
        sink,
        subscribers: new Set(),
        unbinders: [],
      }
      const previous = state.streams.get(sink.id)
      if (previous)
        cancelRetention(previous)
      state.streams.set(sink.id, record)

      record.unbinders.push(
        sink.events.on('chunk', (seq, chunk) => {
          const subscribers = record.subscribers
          rpc.broadcast({
            method: DEVFRAME_EVENTS.broadcast.streamingChunk,
            args: [name, sink.id, seq, chunk],
            event: true,
            optional: true,
            filter: client => subscribers.has(client.$meta as DevframeNodeRpcSessionMeta),
          })
        }),
      )
      record.unbinders.push(
        sink.events.on('end', (error) => {
          // Pending chunk and end filters must still see the original subscribers.
          const subscribers = record.subscribers
          rpc.broadcast({
            method: DEVFRAME_EVENTS.broadcast.streamingEnd,
            args: [name, sink.id, error],
            event: true,
            optional: true,
            filter: client => subscribers.has(client.$meta as DevframeNodeRpcSessionMeta),
          })
          record.subscribers = new Set()
          const current = state.streams.get(sink.id)
          const key = streamKey(name, sink.id)
          for (const meta of subscribers) {
            if (!current?.subscribers.has(meta))
              meta.subscribedStreams?.delete(key)
          }
          if (current === record)
            maybeFreeStream(state, sink.id)
        }),
      )

      return sink
    }

    async function pipeFrom(readable: ReadableStream<T>, startOpts: { id?: string } = {}): Promise<StreamSink<T>> {
      const sink = start(startOpts)
      readable.pipeTo(sink.writable, { signal: sink.signal }).catch(() => {
        // Errors flow through the writable's `abort` → `sink.error`.
        // The pipeTo rejection is informational only.
      })
      return sink
    }

    function get(id: string): StreamSink<T> | undefined {
      return state.streams.get(id)?.sink
    }

    function ids(): string[] {
      return Array.from(state.streams.keys())
    }

    function openInbound(inboundOpts: { id?: string } = {}): StreamReader<T> {
      // Forward-declared so `onCancel` can read the uploader meta that's
      // assigned later (when the first chunk arrives).
      let inboundRecord: ServerInboundRecord<T>
      const reader = createStreamReader<T>({
        id: inboundOpts.id,
        onCancel() {
          // Server-initiated cancel: tell the uploading client to stop.
          // The cancel is targeted at the session that owns this inbound.
          const targetMeta = inboundRecord?.uploaderMeta
          if (!targetMeta)
            return
          rpc.broadcast({
            method: DEVFRAME_EVENTS.broadcast.streamingUploadCancel,
            args: [name, reader.id],
            event: true,
            optional: true,
            filter: client => client.$meta === targetMeta,
          })
        },
      })

      inboundRecord = { reader }
      state.inbound.set(reader.id, inboundRecord)
      debug('opened-inbound', name, reader.id)

      return reader
    }

    return {
      name,
      start,
      pipeFrom,
      get,
      ids,
      openInbound,
    }
  }

  function parseKey(key: string): { channelName: string, id: string } | undefined {
    const sepIdx = key.indexOf(STREAM_KEY_SEPARATOR)
    if (sepIdx < 0)
      return undefined
    return {
      channelName: key.slice(0, sepIdx),
      id: key.slice(sepIdx + 1),
    }
  }

  // Outbound: drop this session as a subscriber, aborting the producer once
  // the last subscriber leaves.
  function dropOutboundSubscriptions(meta: DevframeNodeRpcSessionMeta): void {
    if (!meta.subscribedStreams)
      return
    for (const key of meta.subscribedStreams) {
      const parsed = parseKey(key)
      const state = parsed && channels.get(parsed.channelName)
      const record = state && parsed && state.streams.get(parsed.id)
      if (!parsed || !state || !record)
        continue
      record.subscribers.delete(meta)
      if (record.subscribers.size === 0 && !record.sink.closed)
        record.sink.abort('all subscribers disconnected')
      maybeFreeStream(state, parsed.id)
    }
    meta.subscribedStreams.clear()
  }

  // End inbound readers with an error so consuming handlers exit; each is owned by one session.
  function endInboundUploads(meta: DevframeNodeRpcSessionMeta): void {
    if (!meta.uploadingStreams)
      return
    for (const key of meta.uploadingStreams) {
      const parsed = parseKey(key)
      const state = parsed && channels.get(parsed.channelName)
      const record = state && parsed && state.inbound.get(parsed.id)
      if (!parsed || !state || !record)
        continue
      record.reader._end({
        name: 'UploadDisconnected',
        message: 'Uploader disconnected before completing the stream',
      })
      state.inbound.delete(parsed.id)
    }
    meta.uploadingStreams.clear()
  }

  return {
    create: createChannel,
    _onSessionDisconnected(meta: DevframeNodeRpcSessionMeta) {
      dropOutboundSubscriptions(meta)
      endInboundUploads(meta)
    },
  }
}
