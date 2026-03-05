import React from 'react'

type KpiCardProps = {
  title: string
  value: string | number
  subtitle?: string
  icon: React.ElementType
  trend?: { value: number; label: string }
  color?: 'emerald' | 'blue' | 'amber' | 'rose' | 'purple' | 'slate'
  loading?: boolean
}

const colorMap = {
  emerald: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  blue: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  amber: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  rose: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
  purple: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
  slate: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
}

const iconBgMap = {
  emerald: 'bg-emerald-500/20 text-emerald-400',
  blue: 'bg-blue-500/20 text-blue-400',
  amber: 'bg-amber-500/20 text-amber-400',
  rose: 'bg-rose-500/20 text-rose-400',
  purple: 'bg-purple-500/20 text-purple-400',
  slate: 'bg-slate-500/20 text-slate-400',
}

export default function KpiCard({ title, value, subtitle, icon: Icon, trend, color = 'emerald', loading }: KpiCardProps) {
  if (loading) {
    return (
      <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 animate-pulse">
        <div className="h-4 w-20 bg-slate-700 rounded mb-3" />
        <div className="h-8 w-28 bg-slate-700 rounded mb-2" />
        <div className="h-3 w-16 bg-slate-700 rounded" />
      </div>
    )
  }

  return (
    <div className={`rounded-xl border ${colorMap[color]} p-4 backdrop-blur-sm transition-all hover:scale-[1.02]`}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">{title}</span>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${iconBgMap[color]}`}>
          <Icon size={16} />
        </div>
      </div>
      <div className="text-2xl font-bold text-white mb-1">{value}</div>
      {subtitle && <div className="text-xs text-slate-400">{subtitle}</div>}
      {trend && (
        <div className={`mt-2 text-xs font-medium ${trend.value >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
          {trend.value >= 0 ? '+' : ''}{trend.value}% {trend.label}
        </div>
      )}
    </div>
  )
}
