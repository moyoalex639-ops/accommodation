import { createApp } from './app'
import type { Env } from './auth'

const app = createApp()
export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    try {
      return await app.fetch(request, env, ctx)
    } catch (error) {
      console.error('Unhandled worker error', error)
      return Response.json(
        { error: 'Sign-in setup is unavailable. Please try again later.' },
        {
          status: 503,
          headers: { 'Cache-Control': 'private, no-store' },
        },
      )
    }
  },
}
