import React from 'react'

type ChartCardProps = {
  title: string
  subtitle?: string
  children: React.ReactNode
  className?: string
  loading?: boolean
}

export default function ChartCard({ title, subtitle, children, className = '', loading }: ChartCardProps) {
  if (loading) {
    return (
      <div className={`rounded-xl border border-slate-700/50 bg-slate-800/50 p-5 animate-pulse ${className}`}>
        <div className="h-5 w-40 bg-slate-700 rounded mb-2" />
        <div className="h-3 w-24 bg-slate-700 rounded mb-6" />
        <div className="h-64 bg-slate-700/50 rounded" />
      </div>
    )
  }

  return (
    <div className={`rounded-xl border border-slate-700/50 bg-slate-800/50 p-5 ${className}`}>
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}
