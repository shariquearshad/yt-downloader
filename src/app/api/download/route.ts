import { spawn } from 'child_process'
import { createReadStream } from 'fs'
import { rm, mkdtemp, stat, readdir } from 'fs/promises'
import { tmpdir } from 'os'
import path from 'path'
import { type NextRequest } from 'next/server'

// Use process.cwd() for all binary paths — Turbopack virtualizes module
// imports like `ffmpeg-static` to /ROOT/... at bundle time, making them
// invalid at runtime. process.cwd() is a runtime value it cannot intercept.
const YT_DLP = path.join(process.cwd(), 'node_modules', 'youtube-dl-exec', 'bin', 'yt-dlp')
const FFMPEG_DIR = path.join(process.cwd(), 'node_modules', 'ffmpeg-static')

function runDownload(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(YT_DLP, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stderr = ''
    proc.stdout.on('data', () => {}) // discard stdout (writing to file)
    proc.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()))
    proc.on('close', (code) => {
      if (code !== 0) reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`))
      else resolve()
    })
    proc.on('error', reject)
  })
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams
  const videoUrl = searchParams.get('url')
  const formatId = searchParams.get('formatId')
  const title = searchParams.get('title') ?? 'video'
  const container = searchParams.get('container') ?? 'mp4'

  if (!videoUrl || !formatId) {
    return Response.json({ error: 'url and formatId are required' }, { status: 400 })
  }

  if (!/^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(videoUrl)) {
    return Response.json({ error: 'Invalid YouTube URL' }, { status: 400 })
  }

  const safeTitle = title.replace(/[^\w\s\-_.]/g, '').trim().slice(0, 100) || 'video'

  // Write to a temp directory — mp4 muxing requires a seekable output,
  // so we can't pipe to stdout when ffmpeg is merging video+audio tracks.
  const tmpDir = await mkdtemp(path.join(tmpdir(), 'ytdl-'))

  try {
    const outputTemplate = path.join(tmpDir, `video.%(ext)s`)

    const args = [
      '--format', formatId,
      '--output', outputTemplate,
      '--no-playlist',
    ]

    args.push('--ffmpeg-location', FFMPEG_DIR)

    if (formatId.includes('+')) {
      args.push('--merge-output-format', 'mp4')
    }

    args.push(videoUrl)

    await runDownload(args)

    const files = await readdir(tmpDir)
    if (files.length === 0) throw new Error('No output file produced')

    const outputFile = path.join(tmpDir, files[0])
    const { size } = await stat(outputFile)
    const fileStream = createReadStream(outputFile)

    const contentType = container === 'm4a' ? 'audio/mp4' : 'video/mp4'

    const webStream = new ReadableStream<Uint8Array>({
      start(controller) {
        fileStream.on('data', (chunk: Buffer | string) =>
          controller.enqueue(new Uint8Array(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
        )
        fileStream.on('end', () => {
          controller.close()
          rm(tmpDir, { recursive: true, force: true }).catch(() => {})
        })
        fileStream.on('error', (err: Error) => {
          controller.error(err)
          rm(tmpDir, { recursive: true, force: true }).catch(() => {})
        })
      },
      cancel() {
        fileStream.destroy()
        rm(tmpDir, { recursive: true, force: true }).catch(() => {})
      },
    })

    return new Response(webStream, {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${safeTitle}.${container}"`,
        'Content-Length': String(size),
      },
    })
  } catch (error) {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {})
    return Response.json(
      { error: error instanceof Error ? error.message : 'Download failed' },
      { status: 500 }
    )
  }
}
