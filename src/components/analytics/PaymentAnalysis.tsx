import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import ChartCard from './shared/ChartCard'
import KpiCard from './shared/KpiCard'
import LoadingSkeleton from './shared/LoadingSkeleton'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
  PieChart, Pie, Cell
} from 'recharts'
import { DollarSign, Clock, CreditCard, TrendingUp } from 'lucide-react'

type MonthlyPayment = { month: string; USD: number; CAD: number; GBP: number }
type MethodMix = { method: string; count: number; amount: number }
type DaysToPayBucket = { bucket: string; count: number }

const CURRENCY_COLORS = { USD: '#3b82f6', CAD: '#ef4444', GBP: '#f59e0b' }
const METHOD_COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4']

function fmtMoney(v: number) {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`
  return `$${v.toFixed(0)}`
}

export default function PaymentAnalysis() {
  const [monthlyData, setMonthlyData] = useState<MonthlyPayment[]>([])
  const [methodData, setMethodData] = useState<MethodMix[]>([])
  const [daysData, setDaysData] = useState<DaysToPayBucket[]>([])
  const [multiPayCount, setMultiPayCount] = useState(0)
  const [totalPayments, setTotalPayments] = useState(0)
  const [totalVolume, setTotalVolume] = useState(0)
  const [avgDaysToPay, setAvgDaysToPay] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    try {
      await Promise.all([loadMonthly(), loadMethods(), loadDaysHistogram(), loadMultiPay()])
    } catch (err) {
      console.error('[PaymentAnalysis] load error:', err)
    } finally {
      setLoading(false)
    }
  }

  async function loadMonthly() {
    const { data } = await supabase
      .from('claim_payments')
      .select('amount, currency, issued_date')
      .eq('payment_status', 'completed')
      .limit(15000)

    if (!data) return

    let total = 0
    const months: Record<string, Record<string, number>> = {}
    for (const p of data) {
      const month = String(p.issued_date).substring(0, 7)
      if (!months[month]) months[month] = { USD: 0, CAD: 0, GBP: 0 }
      const cur = p.currency?.trim() || 'USD'
      months[month][cur] = (months[month][cur] || 0) + Number(p.amount)
      total += Number(p.amount)
    }

    setTotalPayments(data.length)
    setTotalVolume(total)
    setMonthlyData(
      Object.entries(months)
        .map(([month, currencies]) => ({ month, USD: currencies.USD || 0, CAD: currencies.CAD || 0, GBP: currencies.GBP || 0 }))
        .sort((a, b) => a.month.localeCompare(b.month))
        .slice(-18)
    )
  }

  async function loadMethods() {
    const { data } = await supabase
      .from('claim_payments')
      .select('payment_method, amount')
      .eq('payment_status', 'completed')
      .limit(15000)

    if (!data) return

    const agg: Record<string, { count: number; amount: number }> = {}
    for (const p of data) {
      const m = p.payment_method || 'other'
      if (!agg[m]) agg[m] = { count: 0, amount: 0 }
      agg[m].count++
      agg[m].amount += Number(p.amount)
    }

    setMethodData(
      Object.entries(agg)
        .map(([method, v]) => ({ method: method.toUpperCase(), ...v }))
        .sort((a, b) => b.count - a.count)
    )
  }

  async function loadDaysHistogram() {
    const { data } = await supabase
      .from('claim_payments')
      .select('issued_date, cleared_date')
      .eq('payment_status', 'completed')
      .not('issued_date', 'is', null)
      .not('cleared_date', 'is', null)
      .limit(10000)

    if (!data) return

    const buckets: Record<string, number> = {
      '0-3': 0, '4-7': 0, '8-14': 0, '15-21': 0, '22-30': 0, '31+': 0
    }
    let totalDays = 0
    let count = 0

    for (const p of data) {
      const issued = new Date(p.issued_date)
      const cleared = new Date(p.cleared_date)
      const days = Math.max(0, Math.round((cleared.getTime() - issued.getTime()) / (1000 * 60 * 60 * 24)))
      totalDays += days
      count++

      if (days <= 3) buckets['0-3']++
      else if (days <= 7) buckets['4-7']++
      else if (days <= 14) buckets['8-14']++
      else if (days <= 21) buckets['15-21']++
      else if (days <= 30) buckets['22-30']++
      else buckets['31+']++
    }

    setAvgDaysToPay(count > 0 ? totalDays / count : 0)
    setDaysData(Object.entries(buckets).map(([bucket, count]) => ({ bucket: `${bucket} days`, count })))
  }

  async function loadMultiPay() {
    // Count claims with multiple payments
    const { data } = await supabase
      .from('claim_payments')
      .select('claim_id')
      .eq('payment_status', 'completed')
      .limit(15000)

    if (!data) return

    const claimCounts: Record<string, number> = {}
    for (const p of data) {
      claimCounts[p.claim_id] = (claimCounts[p.claim_id] || 0) + 1
    }
    const multiPay = Object.values(claimCounts).filter(c => c > 1).length
    setMultiPayCount(multiPay)
  }

  if (loading) return <div className="space-y-4"><LoadingSkeleton rows={4} /><LoadingSkeleton type="chart" /></div>

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">Payment & Currency Analysis</h3>
        <p className="text-xs text-slate-400">Payment volumes, methods, and processing times</p>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="Total Payments" value={totalPayments.toLocaleString()} icon={CreditCard} color="emerald" />
        <KpiCard title="Total Volume" value={fmtMoney(totalVolume)} icon={DollarSign} color="blue" />
        <KpiCard title="Avg Days to Clear" value={`${avgDaysToPay.toFixed(1)}d`} icon={Clock} color="amber" />
        <KpiCard title="Multi-Payment Claims" value={multiPayCount.toLocaleString()} icon={TrendingUp} color="purple" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Monthly payment volume by currency */}
        <ChartCard title="Monthly Payment Volume by Currency" subtitle="USD / CAD / GBP breakdown" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={monthlyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 10 }} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => fmtMoney(v)} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }} formatter={(v: number | undefined) => fmtMoney(v ?? 0)} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="USD" stackId="a" fill={CURRENCY_COLORS.USD} />
              <Bar dataKey="CAD" stackId="a" fill={CURRENCY_COLORS.CAD} />
              <Bar dataKey="GBP" stackId="a" fill={CURRENCY_COLORS.GBP} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Payment method mix */}
        <ChartCard title="Payment Method Mix" subtitle="By count">
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={methodData}
                cx="50%"
                cy="50%"
                innerRadius={55}
                outerRadius={95}
                dataKey="count"
                nameKey="method"
                label={({ method, percent }: any) => `${method} ${(percent * 100).toFixed(0)}%`}
                labelLine={false}
              >
                {methodData.map((_, i) => (
                  <Cell key={i} fill={METHOD_COLORS[i % METHOD_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Days to payment histogram */}
        <ChartCard title="Days to Payment" subtitle="Time from issued to cleared">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={daysData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="bucket" tick={{ fill: '#94a3b8', fontSize: 10 }} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: 8, color: '#e2e8f0' }} />
              <Bar dataKey="count" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  )
}
