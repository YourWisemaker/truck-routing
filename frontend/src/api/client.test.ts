import { afterEach, describe, expect, it, vi } from 'vitest'
import { getHealth, parseError } from './client'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('parseError', () => {
  it('keeps the code, message and field errors of the contract', async () => {
    const body = {
      error: { code: 'invalid_input', message: 'Check the form.', fields: { load_lb: 'Too heavy.' } },
    }
    expect(await parseError(Response.json(body, { status: 400 }))).toMatchObject({
      code: 'invalid_input',
      message: 'Check the form.',
      fields: { load_lb: 'Too heavy.' },
    })
  })

  it.each(['<html>Bad gateway</html>', '', 'null', '{"error":"text"}'])(
    'survives a body that is not ours: %s',
    async (body) => {
      const error = await parseError(new Response(body, { status: 502 }))
      expect(error.code).toBe('bad_response')
      expect(error.message).toContain('502')
      expect(error.fields).toEqual({})
    },
  )
})

describe('request', () => {
  const call = () => getHealth(new AbortController().signal)

  it('tries once more when no answer came, then names an unreachable server', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)
    const outcome = expect(call()).rejects.toMatchObject({ code: 'network' })
    await vi.advanceTimersByTimeAsync(2_000)
    await outcome
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('recovers when the second try gets through', async () => {
    vi.useFakeTimers()
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(Response.json({ status: 'ok' }))
    vi.stubGlobal('fetch', fetchMock)
    const outcome = call()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(await outcome).toEqual({ status: 'ok' })
  })

  it('does not repeat a request the server answered with an error', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('', { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(call()).rejects.toMatchObject({ code: 'bad_response' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('gives up on a server that never answers, without a second try', async () => {
    const limit = new AbortController()
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal)
    const fetchMock = vi.fn(
      (_url: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) => {
          signal!.addEventListener('abort', () => reject(signal!.reason))
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const outcome = call()
    limit.abort(new DOMException('Timed out', 'TimeoutError'))
    await expect(outcome).rejects.toMatchObject({ code: 'network' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })

  it('passes an abort through untouched', async () => {
    const abort = new AbortController()
    abort.abort()
    const reason = new DOMException('Aborted', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(reason))
    await expect(getHealth(abort.signal)).rejects.toBe(reason)
  })
})
