import React from 'react'

type LoadingSkeletonProps = {
  rows?: number
  type?: 'card' | 'table' | 'chart'
}

export default function LoadingSkeleton({ rows = 5, type = 'card' }: LoadingSkeletonProps) {
  if (type === 'table') {
    return (
      <div className="animate-pulse space-y-2">
        <div className="h-10 bg-slate-700/50 rounded" />
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-12 bg-slate-800/50 rounded" />
        ))}
      </div>
    )
  }

  if (type === 'chart') {
    return (
      <div className="animate-pulse">
        <div className="h-64 bg-slate-700/30 rounded-lg flex items-end justify-around p-4 gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="bg-slate-600/50 rounded-t w-full"
              style={{ height: `${30 + Math.random() * 60}%` }}
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="animate-pulse space-y-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4">
          <div className="h-4 w-24 bg-slate-700 rounded mb-2" />
          <div className="h-6 w-32 bg-slate-700 rounded" />
        </div>
      ))}
    </div>
  )
}
