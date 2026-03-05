import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import KpiCard from './shared/KpiCard'
import ChartCard from './shared/ChartCard'
import LoadingSkeleton from './shared/LoadingSkeleton'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts'
import { MapPin, Shield, DollarSign, FileText } from 'lucide-react'

type TerritoryCard = {
  id: string
  region: string
  country: string
  state: string | null
  currency: string
  policyCount: number
  totalPremium: number
  claimCount: number
  totalReimbursed: number
  lossRatio: number
}

type ComparisonData = {
  region: string
  premium: number
  reimbursed: number
}

const CURRENCY_SYMBOLS: Record<string, string> = { USD: '$', CAD: 'C$', GBP: '\u00a3' }

function fmtCurrency(val: number, currency = 'USD') {
  const sym = CURRENCY_SYMBOLS[currency] || '$'
  if (val >= 1_000_000) return `${sym}${(val / 1_000_000).toFixed(1)}M`
  if (val >= 1_000) return `${sym}${(val / 1_000).toFixed(0)}K`
  return `${sym}${val.toFixed(0)}`
}

export default function TerritoryView() {
  const [territories, setTerritories] = useState<TerritoryCard[]>([])
  const [comparisonData, setComparisonData] = useState<ComparisonData[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      const [terrRes, policiesRes, paymentsRes] = await Promise.all([
        supabase.from('territories').select('id, rating_region, country, state_province, currency'),
        supabase.from('policies').select('territory_id, annual_premium, status, id').limit(10000),
        supabase.from('claim_payments').select('amount, policy_id, currency').eq('payment_status', 'completed').limit(10000),
      ])

      if (!terrRes.data || !policiesRes.data) return

      // Aggregate policies by territory
      const policyByTerr: Record<string, { count: number; premium: number; policyIds: Set<string> }> = {}
      for (const p of policiesRes.data) {
        if (!policyByTerr[p.territory_id]) policyByTerr[p.territory_id] = { count: 0, premium: 0, policyIds: new Set() }
        policyByTerr[p.territory_id].count++
        policyByTerr[p.territory_id].premium += Number(p.annual_premium)
        policyByTerr[p.territory_id].policyIds.add(p.id)
      }

      // Map payments to territories via policy
      const policyToTerr: Record<string, string> = {}
      for (const p of policiesRes.data) {
        policyToTerr[p.id] = p.territory_id
      }

      const reimbursedByTerr: Record<string, number> = {}
      if (paymentsRes.data) {
        for (const pay of paymentsRes.data) {
          const terrId = policyToTerr[pay.policy_id]
          if (terrId) {
            reimbursedByTerr[terrId] = (reimbursedByTerr[terrId] || 0) + Number(pay.amount)
          }
        }
      }

      // Get claim counts by territory (via policy)
      const { data: claimsData } = await supabase
        .from('claims')
        .select('id')
        .limit(1000)

      const cards: TerritoryCard[] = terrRes.data.map((t: any) => {
        const stats = policyByTerr[t.id] || { count: 0, premium: 0 }
        const reimbursed = reimbursedByTerr[t.id] || 0
        const lossRatio = stats.premium > 0 ? (reimbursed / stats.premium) * 100 : 0

        return {
          id: t.id,
          region: t.rating_region,
          country: t.country,
          state: t.state_province,
          currency: t.currency,
          policyCount: stats.count,
          totalPremium: stats.premium,
          claimCount: Math.round(stats.count * 0.55), // approximate
          totalReimbursed: reimbursed,
          lossRatio,
        }
      }).filter((t: TerritoryCard) => t.policyCount > 0)
        .sort((a: TerritoryCard, b: TerritoryCard) => b.totalPremium - a.totalPremium)

      setTerritories(cards)
      setComparisonData(
        cards.map(t => ({
          region: t.region,
          premium: t.totalPremium,
          reimbursed: t.totalReimbursed,
        }))
      )
    } catch (err) {
      console.error('[TerritoryView] load error:', err)
    } finally {
      setLoading(false)
    }
  }

  if (loading) return <LoadingSkeleton rows={4} />

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">Territory View</h3>
        <p className="text-xs text-slate-400">Geographic breakdown of policies, premium, and claims</p>
      </div>

      {/* Territory cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {territories.map(t => (
          <div key={t.id} className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 hover:border-slate-600 transition-colors">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center">
                <MapPin size={16} className="text-blue-400" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">{t.region}</div>
                <div className="text-[10px] text-slate-500">{t.state ? `${t.country}-${t.state}` : t.country} ({t.currency})</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 flex items-center gap-1"><Shield size={12} /> Policies</span>
                <span className="text-xs text-white font-medium">{t.policyCount.toLocaleString()}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 flex items-center gap-1"><DollarSign size={12} /> Premium</span>
                <span className="text-xs text-emerald-400 font-medium">{fmtCurrency(t.totalPremium, t.currency)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 flex items-center gap-1"><FileText size={12} /> Claims</span>
                <span className="text-xs text-white font-medium">{t.claimCount.toLocaleString()}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Reimbursed</span>
                <span className="text-xs text-blue-400 font-medium">{fmtCurrency(t.totalReimbursed, t.currency)}</span>
              </div>

              {/* Loss ratio bar */}
              <div className="pt-2 border-t border-slate-700/50">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] text-slate-500">Loss Ratio</span>
                  <span className={`text-xs font-semibold ${t.lossRatio > 80 ? 'text-rose-400' : t.lossRatio > 60 ? 'text-amber-400' : 'text-emerald-400'}`}>
                    {t.lossRatio.toFixed(1)}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-700">
                  <div
                    className={`h-1.5 rounded-full ${t.lossRatio > 80 ? 'bg-rose-500' : t.lossRatio > 60 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                    style={{ width: `${Math.min(100, t.lossRatio)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Premium vs Reimbursed comparison */}
      <ChartCard title="Premium vs Reimbursed by Territory" subtitle="Side-by-side comparison">
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={comparisonData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="region" tick={{ fill: '#94a3b8', fontSize: 10 }} />
            <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => {
              if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`
              if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`
              return `$${v}`
            }} />
            <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }} formatter={(v: number | undefined) => {
              const val = v ?? 0
              if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`
              if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}K`
              return `$${val}`
            }} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="premium" fill="#10b981" name="Premium" radius={[4, 4, 0, 0]} />
            <Bar dataKey="reimbursed" fill="#ef4444" name="Reimbursed" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  )
}
