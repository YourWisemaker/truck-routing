import { afterEach, describe, expect, it, vi } from 'vitest'
import { getHealth, parseError } from './client'

afterEach(() => vi.unstubAllGlobals())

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
  it('names an unreachable server', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(getHealth(new AbortController().signal)).rejects.toMatchObject({ code: 'network' })
  })

  it('passes an abort through untouched', async () => {
    const abort = new AbortController()
    abort.abort()
    const reason = new DOMException('Aborted', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(reason))
    await expect(getHealth(abort.signal)).rejects.toBe(reason)
  })
})
