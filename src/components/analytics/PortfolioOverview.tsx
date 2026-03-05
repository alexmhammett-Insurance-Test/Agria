import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import KpiCard from './shared/KpiCard'
import ChartCard from './shared/ChartCard'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend,
  PieChart, Pie, Cell, LineChart, Line, CartesianGrid
} from 'recharts'
import { Shield, DollarSign, FileText, TrendingUp, CheckCircle, XCircle } from 'lucide-react'

type KpiData = {
  activePolicies: number
  premiumRunRate: number
  claimsThisMonth: number
  claimsYtd: number
  avgClaimSize: number
  approvalRate: number
  denialRate: number
  lossRatio: number
}

type TerritoryPremium = { territory: string; currency: string; premium: number }
type SpeciesClaim = { species: string; count: number }
type MonthlyOutcome = { month: string; approved: number; denied: number; partial: number; pending: number }
type PremiumVsLoss = { month: string; premium: number; losses: number }

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16']
const SPECIES_COLORS: Record<string, string> = { dog: '#10b981', cat: '#3b82f6', horse: '#f59e0b', bird: '#8b5cf6', rabbit: '#ec4899', reptile: '#06b6d4', small_animal: '#84cc16', other: '#94a3b8' }

function fmtCurrency(val: number, currency = 'USD') {
  const sym = currency === 'GBP' ? '\u00a3' : currency === 'CAD' ? 'C$' : '$'
  if (val >= 1_000_000) return `${sym}${(val / 1_000_000).toFixed(1)}M`
  if (val >= 1_000) return `${sym}${(val / 1_000).toFixed(0)}K`
  return `${sym}${val.toFixed(0)}`
}

function fmtPct(val: number) { return `${val.toFixed(1)}%` }

export default function PortfolioOverview() {
  const [kpis, setKpis] = useState<KpiData | null>(null)
  const [territoryData, setTerritoryData] = useState<TerritoryPremium[]>([])
  const [speciesData, setSpeciesData] = useState<SpeciesClaim[]>([])
  const [outcomeData, setOutcomeData] = useState<MonthlyOutcome[]>([])
  const [trendData, setTrendData] = useState<PremiumVsLoss[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      await Promise.all([loadKpis(), loadTerritoryPremiums(), loadSpeciesClaims(), loadOutcomes(), loadTrend()])
    } catch (err) {
      console.error('[PortfolioOverview] load error:', err)
    } finally {
      setLoading(false)
    }
  }

  async function loadKpis() {
    const [policiesRes, claimsMonthRes, claimsYtdRes, avgRes, statusRes, premRes, lossRes] = await Promise.all([
      supabase.from('policies').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      supabase.from('claims').select('id', { count: 'exact', head: true })
        .gte('service_date', new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]),
      supabase.from('claims').select('id', { count: 'exact', head: true })
        .gte('service_date', `${new Date().getFullYear()}-01-01`),
      supabase.from('claims').select('total_amount'),
      supabase.from('claims').select('filing_status'),
      supabase.from('policies').select('annual_premium').eq('status', 'active'),
      supabase.from('claim_payments').select('amount').eq('payment_status', 'completed'),
    ])

    const activePolicies = policiesRes.count || 0
    const claimsThisMonth = claimsMonthRes.count || 0
    const claimsYtd = claimsYtdRes.count || 0

    const amounts = (avgRes.data || []).map((r: any) => Number(r.total_amount)).filter((a: number) => a > 0)
    const avgClaimSize = amounts.length > 0 ? amounts.reduce((a: number, b: number) => a + b, 0) / amounts.length : 0

    const statuses = statusRes.data || []
    const totalClaims = statuses.length
    const approvedCount = statuses.filter((s: any) => s.filing_status === 'approved').length
    const deniedCount = statuses.filter((s: any) => s.filing_status === 'denied').length
    const approvalRate = totalClaims > 0 ? (approvedCount / totalClaims) * 100 : 0
    const denialRate = totalClaims > 0 ? (deniedCount / totalClaims) * 100 : 0

    const totalPremium = (premRes.data || []).reduce((sum: number, r: any) => sum + Number(r.annual_premium), 0)
    const totalLoss = (lossRes.data || []).reduce((sum: number, r: any) => sum + Number(r.amount), 0)
    const lossRatio = totalPremium > 0 ? (totalLoss / totalPremium) * 100 : 0

    setKpis({
      activePolicies,
      premiumRunRate: totalPremium,
      claimsThisMonth,
      claimsYtd,
      avgClaimSize,
      approvalRate,
      denialRate,
      lossRatio,
    })
  }

  async function loadTerritoryPremiums() {
    const { data: policies } = await supabase
      .from('policies')
      .select('annual_premium, territory_id')
      .eq('status', 'active')
      .limit(5000)

    const { data: territories } = await supabase
      .from('territories')
      .select('id, rating_region, currency')

    if (!policies || !territories) return

    const terrMap = new Map(territories.map((t: any) => [t.id, t]))
    const agg: Record<string, { premium: number; currency: string }> = {}
    for (const p of policies) {
      const terr = terrMap.get(p.territory_id)
      if (!terr) continue
      const key = terr.rating_region
      if (!agg[key]) agg[key] = { premium: 0, currency: terr.currency }
      agg[key].premium += Number(p.annual_premium)
    }

    setTerritoryData(
      Object.entries(agg)
        .map(([territory, v]) => ({ territory, ...v }))
        .sort((a, b) => b.premium - a.premium)
    )
  }

  async function loadSpeciesClaims() {
    const { data } = await supabase
      .from('claims')
      .select('pet_id, pets(species)')
      .limit(10000)

    if (!data) return
    const counts: Record<string, number> = {}
    for (const c of data) {
      const species = (c as any).pets?.species || 'other'
      counts[species] = (counts[species] || 0) + 1
    }
    setSpeciesData(
      Object.entries(counts)
        .map(([species, count]) => ({ species, count }))
        .sort((a, b) => b.count - a.count)
    )
  }

  async function loadOutcomes() {
    const { data } = await supabase
      .from('claims')
      .select('service_date, filing_status')
      .gte('service_date', new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0])
      .limit(20000)

    if (!data) return
    const months: Record<string, MonthlyOutcome> = {}
    for (const c of data) {
      const month = String(c.service_date).substring(0, 7)
      if (!months[month]) months[month] = { month, approved: 0, denied: 0, partial: 0, pending: 0 }
      if (c.filing_status === 'approved') months[month].approved++
      else if (c.filing_status === 'denied') months[month].denied++
      else if (c.filing_status === 'filed') months[month].partial++
      else months[month].pending++
    }
    setOutcomeData(Object.values(months).sort((a, b) => a.month.localeCompare(b.month)).slice(-12))
  }

  async function loadTrend() {
    const { data: policies } = await supabase
      .from('policies')
      .select('annual_premium, effective_date')
      .eq('status', 'active')
      .limit(5000)

    const { data: payments } = await supabase
      .from('claim_payments')
      .select('amount, issued_date')
      .eq('payment_status', 'completed')
      .limit(10000)

    if (!policies || !payments) return

    const months: Record<string, { premium: number; losses: number }> = {}
    for (const p of policies) {
      const month = String(p.effective_date).substring(0, 7)
      if (!months[month]) months[month] = { premium: 0, losses: 0 }
      months[month].premium += Number(p.annual_premium) / 12
    }
    for (const p of payments) {
      const month = String(p.issued_date).substring(0, 7)
      if (!months[month]) months[month] = { premium: 0, losses: 0 }
      months[month].losses += Number(p.amount)
    }

    setTrendData(
      Object.entries(months)
        .map(([month, v]) => ({ month, ...v }))
        .sort((a, b) => a.month.localeCompare(b.month))
        .slice(-18)
    )
  }

  const isLoading = loading || !kpis

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="Active Policies" value={kpis ? kpis.activePolicies.toLocaleString() : '...'} icon={Shield} color="emerald" loading={isLoading} />
        <KpiCard title="Premium Run Rate" value={kpis ? fmtCurrency(kpis.premiumRunRate) : '...'} subtitle="Annual" icon={DollarSign} color="blue" loading={isLoading} />
        <KpiCard title="Claims YTD" value={kpis ? kpis.claimsYtd.toLocaleString() : '...'} subtitle={`${kpis?.claimsThisMonth.toLocaleString() || 0} this month`} icon={FileText} color="amber" loading={isLoading} />
        <KpiCard title="Avg Claim Size" value={kpis ? fmtCurrency(kpis.avgClaimSize) : '...'} icon={TrendingUp} color="purple" loading={isLoading} />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <KpiCard title="Approval Rate" value={kpis ? fmtPct(kpis.approvalRate) : '...'} icon={CheckCircle} color="emerald" loading={isLoading} />
        <KpiCard title="Denial Rate" value={kpis ? fmtPct(kpis.denialRate) : '...'} icon={XCircle} color="rose" loading={isLoading} />
        <KpiCard title="Loss Ratio" value={kpis ? fmtPct(kpis.lossRatio) : '...'} subtitle="Reimbursed / Premium" icon={TrendingUp} color={kpis && kpis.lossRatio > 80 ? 'rose' : 'amber'} loading={isLoading} />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Premium by Territory" subtitle="Active policies grouped by region" loading={isLoading}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={territoryData} margin={{ left: 10, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="territory" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => fmtCurrency(v)} />
              <Tooltip
                contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }}
                formatter={(value: number | undefined) => [fmtCurrency(value ?? 0), 'Premium']}
              />
              <Bar dataKey="premium" radius={[4, 4, 0, 0]}>
                {territoryData.map((entry, i) => (
                  <Cell key={i} fill={entry.currency === 'GBP' ? '#f59e0b' : entry.currency === 'CAD' ? '#ef4444' : '#3b82f6'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="flex gap-4 mt-2 justify-center text-xs text-slate-400">
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-blue-500 inline-block" /> USD</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-500 inline-block" /> CAD</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-500 inline-block" /> GBP</span>
          </div>
        </ChartCard>

        <ChartCard title="Claims by Species" subtitle="Distribution across all claims" loading={isLoading}>
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={speciesData}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={100}
                dataKey="count"
                nameKey="species"
                label={({ species, percent }: any) => `${species} ${(percent * 100).toFixed(0)}%`}
                labelLine={false}
              >
                {speciesData.map((entry, i) => (
                  <Cell key={i} fill={SPECIES_COLORS[entry.species] || COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }}
              />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Claim Outcomes by Month" subtitle="Last 12 months stacked" loading={isLoading}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={outcomeData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 10 }} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="approved" stackId="a" fill="#10b981" name="Approved" radius={[0, 0, 0, 0]} />
              <Bar dataKey="partial" stackId="a" fill="#f59e0b" name="Filed/Partial" />
              <Bar dataKey="denied" stackId="a" fill="#ef4444" name="Denied" />
              <Bar dataKey="pending" stackId="a" fill="#64748b" name="Pending" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Premium vs Losses Trend" subtitle="18-month dual-axis view" loading={isLoading}>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 10 }} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => fmtCurrency(v)} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }} formatter={(v: number | undefined) => fmtCurrency(v ?? 0)} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="premium" stroke="#3b82f6" strokeWidth={2} dot={false} name="Premium (monthly)" />
              <Line type="monotone" dataKey="losses" stroke="#ef4444" strokeWidth={2} dot={false} name="Losses (paid)" />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  )
}
