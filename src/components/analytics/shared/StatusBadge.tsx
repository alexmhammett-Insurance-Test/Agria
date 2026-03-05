import React from 'react'

type StatusBadgeProps = {
  status: string
  size?: 'sm' | 'md'
}

const statusColors: Record<string, string> = {
  active: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
  approved: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
  completed: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
  bound: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  filed: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  processing: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  partially_approved: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  pending: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  under_review: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  denied: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
  cancelled: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
  failed: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
  lapsed: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  expired: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  not_filed: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  closed: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
}

export default function StatusBadge({ status, size = 'sm' }: StatusBadgeProps) {
  const colorClasses = statusColors[status] || 'bg-slate-500/20 text-slate-400 border-slate-500/30'
  const sizeClasses = size === 'sm' ? 'text-[10px] px-1.5 py-0.5' : 'text-xs px-2 py-1'
  const label = status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

  return (
    <span className={`inline-flex items-center rounded-full border font-medium ${colorClasses} ${sizeClasses}`}>
      {label}
    </span>
  )
}
