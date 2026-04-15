#!/usr/bin/env node
// Downloads the platform-specific standalone yt-dlp binary (no Python required)
// and places it at node_modules/youtube-dl-exec/bin/yt-dlp.

const { execFileSync } = require('child_process')
const { createWriteStream, chmodSync, existsSync, mkdirSync } = require('fs')
const https = require('https')
const path = require('path')

const BINARY_PATH = path.join(
  __dirname,
  '..',
  'node_modules',
  'youtube-dl-exec',
  'bin',
  'yt-dlp'
)

function getPlatformAsset() {
  const { platform, arch } = process
  if (platform === 'win32') return 'yt-dlp.exe'
  if (platform === 'darwin') {
    return arch === 'arm64' ? 'yt-dlp_macos' : 'yt-dlp_macos_legacy'
  }
  // Linux
  if (arch === 'arm64' || arch === 'aarch64') return 'yt-dlp_linux_aarch64'
  if (arch === 'arm') return 'yt-dlp_linux_armv7l'
  return 'yt-dlp_linux'
}

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const file = createWriteStream(dest)
    const request = (u) =>
      https.get(u, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          return request(res.headers.location)
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${u}`))
          return
        }
        res.pipe(file)
        file.on('finish', () => file.close(resolve))
        file.on('error', reject)
      })
    request(url)
    file.on('error', reject)
  })
}

async function main() {
  const asset = getPlatformAsset()
  const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`

  const binDir = path.dirname(BINARY_PATH)
  if (!existsSync(binDir)) mkdirSync(binDir, { recursive: true })

  console.log(`Downloading standalone yt-dlp for ${process.platform}/${process.arch}...`)
  console.log(`  ${url}`)

  await download(url, BINARY_PATH)
  chmodSync(BINARY_PATH, 0o755)
  console.log('yt-dlp standalone binary installed.')
}

main().catch((err) => {
  console.error('Failed to download yt-dlp:', err.message)
  process.exit(1)
})
