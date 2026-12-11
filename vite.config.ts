/// <reference types="vitest/config" />
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import type { Connect } from 'vite'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { iceServersFromEnv, type TurnEnv } from './api/turn.ts'

/**
 * Serves /api/turn during `npm run dev` and `npm run preview`, using the same
 * code as the Vercel function, so online play works locally without
 * `vercel dev`. TURN_* variables are read from .env.local on the server side
 * only: they do not start with VITE_, so Vite never puts them in the bundle.
 */
function turnApi(env: TurnEnv): Plugin {
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    if (req.method !== 'GET') return next()
    void iceServersFromEnv(env).then((iceServers) => {
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Cache-Control', 'no-store')
      res.end(JSON.stringify({ iceServers }))
    })
  }
  return {
    name: 'turn-api',
    configureServer: (server) => void server.middlewares.use('/api/turn', handler),
    configurePreviewServer: (server) => void server.middlewares.use('/api/turn', handler),
  }
}

// https://vite.dev/config/
// The app's version (package.json) and build (git commit), sent with analytics so
// data from different releases can be told apart.
const appVersion = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version
function gitCommit(): string {
  const fromEnv = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA
  if (fromEnv) return fromEnv.slice(0, 7)
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'dev'
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), turnApi(loadEnv(mode, process.cwd(), 'TURN_'))],
  define: {
    'import.meta.env.APP_VERSION': JSON.stringify(appVersion),
    'import.meta.env.BUILD': JSON.stringify(gitCommit()),
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/__tests__/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'api/**/*.test.ts'],
  },
}))
