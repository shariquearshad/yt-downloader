import { spawn } from 'child_process'
import path from 'path'
import { type NextRequest } from 'next/server'

// process.cwd() is a runtime value Turbopack cannot virtualize, so we use
// it to build a real filesystem path to the bundled yt-dlp binary.
const YT_DLP = path.join(process.cwd(), 'node_modules', 'youtube-dl-exec', 'bin', 'yt-dlp')

type YtFormat = {
  format_id: string
  ext: string
  resolution: string
  vcodec: string
  acodec: string
  filesize?: number
  format_note?: string
}

type YtInfo = {
  title: string
  thumbnail: string
  duration: number
  uploader: string
  view_count: number
  formats: YtFormat[]
}

function runYtDlp(args: string[]): Promise<YtInfo> {
  return new Promise((resolve, reject) => {
    const proc = spawn(YT_DLP, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    proc.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()))
    proc.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()))
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`))
      } else {
        try {
          resolve(JSON.parse(stdout) as YtInfo)
        } catch {
          reject(new Error('Failed to parse yt-dlp output'))
        }
      }
    })
    proc.on('error', reject)
  })
}

export async function GET(request: NextRequest) {
  const videoUrl = request.nextUrl.searchParams.get('url')

  if (!videoUrl) {
    return Response.json({ error: 'URL is required' }, { status: 400 })
  }

  const isYouTubeUrl =
    /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(videoUrl)
  if (!isYouTubeUrl) {
    return Response.json({ error: 'Invalid YouTube URL' }, { status: 400 })
  }

  try {
    const info = await runYtDlp([
      '--dump-json',
      '--no-playlist',
      videoUrl,
    ])

    // Pick the best m4a audio format ID up front so we can use
    // exact IDs (e.g. "136+140") instead of filter expressions.
    // Filter expressions like bestaudio[ext=m4a] can silently fall back
    // to video-only when yt-dlp runs without a JS runtime in the server context.
    const bestAudio = info.formats
      .filter((f) => f.vcodec === 'none' && f.acodec !== 'none' && f.ext === 'm4a')
      .sort((a, b) => (b.filesize ?? 0) - (a.filesize ?? 0))[0]

    // Combined video+audio (ready to download, no merging needed)
    const combined = info.formats
      .filter(
        (f) =>
          f.vcodec !== 'none' &&
          f.acodec !== 'none' &&
          f.ext === 'mp4' &&
          f.resolution !== 'audio only'
      )
      .map((f) => ({
        formatId: f.format_id,
        quality: f.format_note ?? f.resolution,
        resolution: f.resolution,
        container: f.ext,
        filesize: f.filesize,
        type: 'combined' as const,
      }))

    // Best video-only mp4 formats paired with exact best-audio ID for merging
    const videoOnly = bestAudio
      ? info.formats
          .filter(
            (f) =>
              f.vcodec !== 'none' &&
              f.acodec === 'none' &&
              f.ext === 'mp4' &&
              f.format_note &&
              /^\d+p/.test(f.format_note)
          )
          .reduce<YtFormat[]>((acc, f) => {
            const existing = acc.find((a) => a.format_note === f.format_note)
            if (!existing) {
              acc.push(f)
            } else if ((f.filesize ?? 0) > (existing.filesize ?? 0)) {
              acc.splice(acc.indexOf(existing), 1, f)
            }
            return acc
          }, [])
          .map((f) => ({
            formatId: `${f.format_id}+${bestAudio.format_id}`,
            quality: f.format_note ?? f.resolution,
            resolution: f.resolution,
            container: 'mp4',
            filesize: (f.filesize ?? 0) + (bestAudio.filesize ?? 0),
            type: 'merge' as const,
          }))
      : []

    // Best audio-only m4a
    const audio = info.formats
      .filter((f) => f.vcodec === 'none' && f.acodec !== 'none' && f.ext === 'm4a')
      .sort((a, b) => (b.filesize ?? 0) - (a.filesize ?? 0))
      .slice(0, 1)
      .map((f) => ({
        formatId: f.format_id,
        quality: 'Audio only',
        resolution: 'audio only',
        container: 'm4a',
        filesize: f.filesize,
        type: 'audio' as const,
      }))

    const seen = new Set<string>()
    const formats = [...videoOnly, ...combined, ...audio].filter((f) => {
      if (seen.has(f.quality)) return false
      seen.add(f.quality)
      return true
    })

    return Response.json({
      title: info.title,
      thumbnail: info.thumbnail,
      duration: info.duration,
      author: info.uploader,
      views: info.view_count ?? 0,
      formats,
    })
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to fetch video info',
      },
      { status: 500 }
    )
  }
}
