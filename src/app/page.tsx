'use client'

import { useState, useRef, useCallback } from 'react'
import Image from 'next/image'

type Format = {
  formatId: string
  quality: string
  resolution: string
  container: string
  filesize?: number
  type: 'combined' | 'merge' | 'audio'
}

type VideoInfo = {
  title: string
  thumbnail: string
  duration: number
  author: string
  views: number
  formats: Format[]
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0)
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

function formatViews(views: number): string {
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M views`
  if (views >= 1_000) return `${(views / 1_000).toFixed(1)}K views`
  return `${views} views`
}

function formatSize(bytes?: number): string {
  if (!bytes) return ''
  const n = bytes
  if (n >= 1_073_741_824) return `${(n / 1_073_741_824).toFixed(1)} GB`
  if (n >= 1_048_576) return `${(n / 1_048_576).toFixed(1)} MB`
  return `${(n / 1024).toFixed(1)} KB`
}

function isValidYouTubeUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return (
      (u.hostname === 'www.youtube.com' || u.hostname === 'youtube.com') &&
      u.searchParams.has('v')
    ) || u.hostname === 'youtu.be'
  } catch {
    return false
  }
}

export default function Home() {
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState<VideoInfo | null>(null)
  const [selectedFormatId, setSelectedFormatId] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const fetchInfo = useCallback(async () => {
    const trimmed = url.trim()
    if (!trimmed) return

    setError('')
    setInfo(null)
    setSelectedFormatId(null)
    setLoading(true)

    try {
      const res = await fetch(
        `/api/info?url=${encodeURIComponent(trimmed)}`
      )
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed to fetch video info')
      setInfo(data)
      if (data.formats.length > 0) setSelectedFormatId(data.formats[0].formatId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }, [url])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') fetchInfo()
  }

  const handleDownload = () => {
    if (!info || selectedFormatId === null) return
    setDownloading(true)

    const selectedFormat = info.formats.find((f) => f.formatId === selectedFormatId)
    const params = new URLSearchParams({
      url: url.trim(),
      formatId: selectedFormatId,
      title: info.title,
      container: selectedFormat?.container ?? 'mp4',
    })

    const a = document.createElement('a')
    a.href = `/api/download?${params}`
    a.click()

    setTimeout(() => setDownloading(false), 3000)
  }

  const selectedFormat = info?.formats.find((f) => f.formatId === selectedFormatId)

  return (
    <div className="min-h-screen bg-[#0f0f0f] text-white">
      {/* Header */}
      <header className="border-b border-white/10 px-6 py-4">
        <div className="mx-auto flex max-w-4xl items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ff0000]">
            <svg viewBox="0 0 24 24" fill="white" className="h-5 w-5">
              <path d="M19.615 3.184c-3.604-.246-11.631-.245-15.23 0-3.897.266-4.356 2.62-4.385 8.816.029 6.185.484 8.549 4.385 8.816 3.6.245 11.626.246 15.23 0 3.897-.266 4.356-2.62 4.385-8.816-.029-6.185-.484-8.549-4.385-8.816zm-10.615 12.816v-8l8 3.993-8 4.007z" />
            </svg>
          </div>
          <span className="text-lg font-semibold tracking-tight">
            YT Downloader
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12">
        {/* Hero */}
        <div className="mb-10 text-center">
          <h1 className="mb-3 text-4xl font-bold tracking-tight">
            Download YouTube Videos
          </h1>
          <p className="text-base text-white/50">
            Paste a YouTube link, choose your quality, and download.
          </p>
        </div>

        {/* URL Input */}
        <div className="mb-8 flex gap-3">
          <input
            ref={inputRef}
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="https://www.youtube.com/watch?v=..."
            className="h-12 flex-1 rounded-xl border border-white/10 bg-white/5 px-4 text-sm text-white placeholder-white/30 outline-none ring-0 transition focus:border-[#ff0000]/60 focus:bg-white/8 focus:ring-2 focus:ring-[#ff0000]/20"
          />
          <button
            onClick={fetchInfo}
            disabled={loading || !url.trim()}
            className="h-12 min-w-[110px] rounded-xl bg-[#ff0000] px-5 text-sm font-semibold text-white transition hover:bg-[#cc0000] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <Spinner />
                Fetching…
              </span>
            ) : (
              'Fetch Info'
            )}
          </button>
        </div>

        {/* Error */}
        {error && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {/* Loading skeleton */}
        {loading && (
          <div className="animate-pulse rounded-2xl border border-white/10 bg-white/5 p-6">
            <div className="flex gap-5">
              <div className="h-40 w-64 shrink-0 rounded-xl bg-white/10" />
              <div className="flex flex-1 flex-col gap-3 py-1">
                <div className="h-5 w-3/4 rounded-lg bg-white/10" />
                <div className="h-4 w-1/2 rounded-lg bg-white/10" />
                <div className="h-4 w-1/3 rounded-lg bg-white/10" />
              </div>
            </div>
          </div>
        )}

        {/* Video info card */}
        {info && !loading && (
          <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
            {/* Video preview */}
            <div className="mb-6 flex gap-5">
              <div className="relative h-40 w-64 shrink-0 overflow-hidden rounded-xl bg-black">
                <Image
                  src={info.thumbnail}
                  alt={info.title}
                  fill
                  className="object-cover"
                  unoptimized
                />
                <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-xs font-medium">
                  {formatDuration(info.duration)}
                </span>
              </div>
              <div className="flex flex-col justify-between py-1">
                <div>
                  <h2 className="mb-1.5 text-base font-semibold leading-snug line-clamp-2">
                    {info.title}
                  </h2>
                  <p className="text-sm text-white/50">{info.author}</p>
                  <p className="mt-0.5 text-sm text-white/40">
                    {formatViews(info.views)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-white/40">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    className="h-3.5 w-3.5"
                  >
                    <circle cx={12} cy={12} r={10} />
                    <path d="M12 6v6l4 2" />
                  </svg>
                  {formatDuration(info.duration)}
                </div>
              </div>
            </div>

            {/* Format selector */}
            <div className="mb-5">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-white/40">
                Select Format
              </p>
              <div className="flex flex-wrap gap-2">
                {info.formats.map((fmt) => (
                  <button
                    key={fmt.formatId}
                    onClick={() => setSelectedFormatId(fmt.formatId)}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition ${
                      selectedFormatId === fmt.formatId
                        ? 'border-[#ff0000]/60 bg-[#ff0000]/15 text-white'
                        : 'border-white/10 bg-white/5 text-white/60 hover:border-white/20 hover:text-white'
                    }`}
                  >
                    {fmt.type === 'audio' ? (
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        className="h-3.5 w-3.5"
                      >
                        <path d="M9 18V5l12-2v13" />
                        <circle cx={6} cy={18} r={3} />
                        <circle cx={18} cy={16} r={3} />
                      </svg>
                    ) : (
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        className="h-3.5 w-3.5"
                      >
                        <rect x={2} y={3} width={20} height={14} rx={2} />
                        <path d="m8 21 4-4 4 4" />
                      </svg>
                    )}
                    <span>{fmt.quality}</span>
                    {fmt.filesize && (
                      <span className="text-xs text-white/30">
                        · {formatSize(fmt.filesize)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Download button */}
            <button
              onClick={handleDownload}
              disabled={downloading || selectedFormatId === null}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ff0000] text-sm font-semibold text-white transition hover:bg-[#cc0000] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {downloading ? (
                <>
                  <Spinner />
                  Preparing download…
                </>
              ) : (
                <>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.5}
                    className="h-4 w-4"
                  >
                    <path d="M12 5v14M5 12l7 7 7-7" />
                  </svg>
                  Download
                  {selectedFormat && (
                    <span className="ml-1 font-normal opacity-80">
                      ({selectedFormat.quality} · {selectedFormat.container.toUpperCase()})
                    </span>
                  )}
                </>
              )}
            </button>
          </div>
        )}

        {/* Empty state */}
        {!info && !loading && !error && (
          <div className="flex flex-col items-center gap-3 py-16 text-center text-white/20">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              className="h-12 w-12"
            >
              <path d="M15 10l4.553-2.069A1 1 0 0121 8.87v6.262a1 1 0 01-1.447.894L15 14" />
              <rect x={3} y={6} width={12} height={12} rx={2} />
            </svg>
            <p className="text-sm">Paste a YouTube URL above to get started</p>
          </div>
        )}
      </main>
    </div>
  )
}

function Spinner() {
  return (
    <svg
      className="h-4 w-4 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
    >
      <circle
        className="opacity-25"
        cx={12}
        cy={12}
        r={10}
        stroke="currentColor"
        strokeWidth={4}
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
      />
    </svg>
  )
}
