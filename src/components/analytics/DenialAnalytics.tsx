import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import ChartCard from './shared/ChartCard'
import LoadingSkeleton from './shared/LoadingSkeleton'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  LineChart, Line, Legend, PieChart, Pie, Cell
} from 'recharts'

type DiagnosisDenial = { diagnosis: string; total: number; denied: number; rate: number }
type DenialReason = { reason: string; count: number }
type DenialCodeGroup = { group: string; count: number; codes: string[] }
type MonthlyDenial = { month: string; denials: number; total: number; rate: number }

const CODE_GROUPS: Record<string, string> = {
  EXC: 'Exclusions',
  LIM: 'Limits',
  MED: 'Medical',
  ADM: 'Administrative',
}

const GROUP_COLORS: Record<string, string> = {
  Exclusions: '#ef4444',
  Limits: '#f59e0b',
  Medical: '#8b5cf6',
  Administrative: '#64748b',
}

export default function DenialAnalytics() {
  const [diagnosisData, setDiagnosisData] = useState<DiagnosisDenial[]>([])
  const [reasonsData, setReasonsData] = useState<DenialReason[]>([])
  const [codeGroups, setCodeGroups] = useState<DenialCodeGroup[]>([])
  const [monthlyData, setMonthlyData] = useState<MonthlyDenial[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      await Promise.all([
        loadDiagnosisDenials(),
        loadDenialReasons(),
        loadDenialCodes(),
        loadMonthlyDenials(),
      ])
    } catch (err) {
      console.error('[DenialAnalytics] load error:', err)
    } finally {
      setLoading(false)
    }
  }

  async function loadDiagnosisDenials() {
    // Get claims with their status and diagnosis
    const { data } = await supabase
      .from('claims')
      .select('diagnosis, filing_status')
      .limit(20000)

    if (!data) return

    const stats: Record<string, { total: number; denied: number }> = {}
    for (const c of data) {
      const d = c.diagnosis || 'Unknown'
      if (!stats[d]) stats[d] = { total: 0, denied: 0 }
      stats[d].total++
      if (c.filing_status === 'denied') stats[d].denied++
    }

    const sorted = Object.entries(stats)
      .map(([diagnosis, s]) => ({ diagnosis, total: s.total, denied: s.denied, rate: s.total > 5 ? (s.denied / s.total) * 100 : 0 }))
      .filter(d => d.total >= 5)
      .sort((a, b) => b.rate - a.rate)
      .slice(0, 20)

    setDiagnosisData(sorted)
  }

  async function loadDenialReasons() {
    const { data } = await supabase
      .from('claim_events')
      .select('denial_reason')
      .in('event_type', ['denied', 'partially_approved'])
      .not('denial_reason', 'is', null)
      .limit(10000)

    if (!data) return

    const counts: Record<string, number> = {}
    for (const e of data) {
      const reason = e.denial_reason || 'Other'
      counts[reason] = (counts[reason] || 0) + 1
    }

    setReasonsData(
      Object.entries(counts)
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count)
    )
  }

  async function loadDenialCodes() {
    const { data } = await supabase
      .from('claim_events')
      .select('denial_codes')
      .in('event_type', ['denied', 'partially_approved'])
      .limit(10000)

    if (!data) return

    const groupCounts: Record<string, { count: number; codes: Set<string> }> = {}
    for (const e of data) {
      const codes = e.denial_codes || []
      for (const code of codes) {
        if (!code) continue
        const prefix = code.split('-')[0]
        const groupName = CODE_GROUPS[prefix] || 'Other'
        if (!groupCounts[groupName]) groupCounts[groupName] = { count: 0, codes: new Set() }
        groupCounts[groupName].count++
        groupCounts[groupName].codes.add(code)
      }
    }

    setCodeGroups(
      Object.entries(groupCounts)
        .map(([group, v]) => ({ group, count: v.count, codes: [...v.codes] }))
        .sort((a, b) => b.count - a.count)
    )
  }

  async function loadMonthlyDenials() {
    const { data } = await supabase
      .from('claims')
      .select('service_date, filing_status')
      .gte('service_date', new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0])
      .limit(20000)

    if (!data) return

    const months: Record<string, { denials: number; total: number }> = {}
    for (const c of data) {
      const month = String(c.service_date).substring(0, 7)
      if (!months[month]) months[month] = { denials: 0, total: 0 }
      months[month].total++
      if (c.filing_status === 'denied') months[month].denials++
    }

    setMonthlyData(
      Object.entries(months)
        .map(([month, v]) => ({ month, ...v, rate: v.total > 0 ? (v.denials / v.total) * 100 : 0 }))
        .sort((a, b) => a.month.localeCompare(b.month))
        .slice(-12)
    )
  }

  if (loading) {
    return <div className="space-y-4"><LoadingSkeleton type="chart" /><LoadingSkeleton type="chart" /></div>
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">Denial Analytics</h3>
        <p className="text-xs text-slate-400">Patterns and trends in claim denials</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top diagnoses by denial rate */}
        <ChartCard title="Top Diagnoses by Denial Rate" subtitle="Minimum 5 claims, top 20" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={diagnosisData} layout="vertical" margin={{ left: 180 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => `${v}%`} domain={[0, 100]} />
              <YAxis
                type="category"
                dataKey="diagnosis"
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                width={170}
              />
              <Tooltip
                contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }}
                formatter={(value: number | undefined) => [`${(value ?? 0).toFixed(1)}%`, 'Denial Rate']}
              />
              <Bar dataKey="rate" fill="#ef4444" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Denial reasons frequency */}
        <ChartCard title="Denial Reasons" subtitle="From claim events">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={reasonsData.slice(0, 10)} layout="vertical" margin={{ left: 140 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis type="category" dataKey="reason" tick={{ fill: '#94a3b8', fontSize: 9 }} width={130} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }} />
              <Bar dataKey="count" fill="#f59e0b" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Denial codes breakdown */}
        <ChartCard title="Denial Code Groups" subtitle="EXC/LIM/MED/ADM categories">
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={codeGroups}
                cx="50%"
                cy="50%"
                innerRadius={50}
                outerRadius={90}
                dataKey="count"
                nameKey="group"
                label={({ group, percent }: any) => `${group} ${(percent * 100).toFixed(0)}%`}
                labelLine={false}
              >
                {codeGroups.map((entry, i) => (
                  <Cell key={i} fill={GROUP_COLORS[entry.group] || '#64748b'} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="mt-2 space-y-1">
            {codeGroups.map(g => (
              <div key={g.group} className="flex items-center justify-between text-xs">
                <span className="text-slate-400">{g.group}</span>
                <span className="text-slate-300 font-medium">{g.count.toLocaleString()} events</span>
              </div>
            ))}
          </div>
        </ChartCard>

        {/* Monthly denial trends */}
        <ChartCard title="Denial Trends" subtitle="Last 12 months" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={monthlyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 10 }} />
              <YAxis yAxisId="left" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar yAxisId="left" dataKey="denials" fill="#ef4444" name="Denials" radius={[4, 4, 0, 0]} />
              <Line yAxisId="right" type="monotone" dataKey="rate" stroke="#f59e0b" strokeWidth={2} dot={false} name="Denial Rate %" />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  )
}
