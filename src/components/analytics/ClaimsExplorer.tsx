import React, { useEffect, useState, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import ChartCard from './shared/ChartCard'
import StatusBadge from './shared/StatusBadge'
import LoadingSkeleton from './shared/LoadingSkeleton'
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Filter, Search } from 'lucide-react'

type Claim = {
  id: string
  service_date: string
  diagnosis: string
  total_amount: number
  filing_status: string
  clinic_name: string
  pet_name: string
  species: string
}

type ClaimEvent = {
  id: string
  event_type: string
  occurred_at: string
  submitted_amount: number | null
  approved_amount: number | null
  denial_reason: string | null
  actor: string
  notes: string
}

type Filters = {
  species: string
  status: string
  minAmount: string
  maxAmount: string
  dateFrom: string
  dateTo: string
}

const PAGE_SIZE = 50

export default function ClaimsExplorer() {
  const [claims, setClaims] = useState<Claim[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [events, setEvents] = useState<ClaimEvent[]>([])
  const [eventsLoading, setEventsLoading] = useState(false)
  const [sortCol, setSortCol] = useState<string>('service_date')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [showFilters, setShowFilters] = useState(false)
  const [filters, setFilters] = useState<Filters>({
    species: '', status: '', minAmount: '', maxAmount: '', dateFrom: '', dateTo: ''
  })

  const loadClaims = useCallback(async () => {
    setLoading(true)
    try {
      let query = supabase
        .from('claims')
        .select('id, service_date, diagnosis, total_amount, filing_status, clinic_name, pet_id, pets(name, species)', { count: 'exact' })

      if (filters.status) query = query.eq('filing_status', filters.status)
      if (filters.minAmount) query = query.gte('total_amount', Number(filters.minAmount))
      if (filters.maxAmount) query = query.lte('total_amount', Number(filters.maxAmount))
      if (filters.dateFrom) query = query.gte('service_date', filters.dateFrom)
      if (filters.dateTo) query = query.lte('service_date', filters.dateTo)

      const ascending = sortDir === 'asc'
      query = query.order(sortCol, { ascending })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)

      const { data, count, error } = await query
      if (error) throw error

      const mapped = (data || []).map((c: any) => ({
        id: c.id,
        service_date: c.service_date,
        diagnosis: c.diagnosis,
        total_amount: c.total_amount,
        filing_status: c.filing_status,
        clinic_name: c.clinic_name,
        pet_name: c.pets?.name || 'Unknown',
        species: c.pets?.species || 'unknown',
      }))

      // Client-side species filter (since it's a join)
      const filtered = filters.species
        ? mapped.filter(c => c.species === filters.species)
        : mapped

      setClaims(filtered)
      setTotalCount(count || 0)
    } catch (err) {
      console.error('[ClaimsExplorer] load error:', err)
    } finally {
      setLoading(false)
    }
  }, [page, sortCol, sortDir, filters])

  useEffect(() => {
    loadClaims()
  }, [loadClaims])

  async function loadEvents(claimId: string) {
    if (expandedId === claimId) {
      setExpandedId(null)
      return
    }
    setExpandedId(claimId)
    setEventsLoading(true)
    try {
      const { data } = await supabase
        .from('claim_events')
        .select('id, event_type, occurred_at, submitted_amount, approved_amount, denial_reason, actor, notes')
        .eq('claim_id', claimId)
        .order('occurred_at', { ascending: true })

      setEvents(data || [])
    } catch (err) {
      console.error('[ClaimsExplorer] events error:', err)
    } finally {
      setEventsLoading(false)
    }
  }

  function handleSort(col: string) {
    if (sortCol === col) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortCol(col)
      setSortDir('desc')
    }
    setPage(0)
  }

  function applyFilters() {
    setPage(0)
    loadClaims()
    setShowFilters(false)
  }

  function clearFilters() {
    setFilters({ species: '', status: '', minAmount: '', maxAmount: '', dateFrom: '', dateTo: '' })
    setPage(0)
  }

  const totalPages = Math.ceil(totalCount / PAGE_SIZE)
  const fmtMoney = (v: number) => `$${Number(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`

  const SortIcon = ({ col }: { col: string }) => {
    if (sortCol !== col) return null
    return sortDir === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />
  }

  return (
    <div className="space-y-4">
      {/* Header with filters */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white">Claims Explorer</h3>
          <p className="text-xs text-slate-400">{totalCount.toLocaleString()} total claims</p>
        </div>
        <button
          onClick={() => setShowFilters(!showFilters)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-600 text-slate-300 text-xs hover:bg-slate-700 transition-colors"
        >
          <Filter size={14} />
          Filters
          {(filters.species || filters.status || filters.minAmount || filters.maxAmount || filters.dateFrom || filters.dateTo) && (
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
          )}
        </button>
      </div>

      {/* Filters panel */}
      {showFilters && (
        <div className="rounded-xl border border-slate-700/50 bg-slate-800/50 p-4 space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Species</label>
              <select
                value={filters.species}
                onChange={e => setFilters(f => ({ ...f, species: e.target.value }))}
                className="w-full rounded-lg bg-slate-900 border border-slate-600 text-sm text-white px-2 py-1.5"
              >
                <option value="">All</option>
                <option value="dog">Dog</option>
                <option value="cat">Cat</option>
                <option value="horse">Horse</option>
                <option value="bird">Bird</option>
                <option value="rabbit">Rabbit</option>
                <option value="reptile">Reptile</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Status</label>
              <select
                value={filters.status}
                onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}
                className="w-full rounded-lg bg-slate-900 border border-slate-600 text-sm text-white px-2 py-1.5"
              >
                <option value="">All</option>
                <option value="not_filed">Not Filed</option>
                <option value="filed">Filed</option>
                <option value="approved">Approved</option>
                <option value="denied">Denied</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Date From</label>
              <input
                type="date"
                value={filters.dateFrom}
                onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value }))}
                className="w-full rounded-lg bg-slate-900 border border-slate-600 text-sm text-white px-2 py-1.5"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Date To</label>
              <input
                type="date"
                value={filters.dateTo}
                onChange={e => setFilters(f => ({ ...f, dateTo: e.target.value }))}
                className="w-full rounded-lg bg-slate-900 border border-slate-600 text-sm text-white px-2 py-1.5"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Min Amount</label>
              <input
                type="number"
                value={filters.minAmount}
                onChange={e => setFilters(f => ({ ...f, minAmount: e.target.value }))}
                placeholder="0"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 text-sm text-white px-2 py-1.5"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">Max Amount</label>
              <input
                type="number"
                value={filters.maxAmount}
                onChange={e => setFilters(f => ({ ...f, maxAmount: e.target.value }))}
                placeholder="99999"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 text-sm text-white px-2 py-1.5"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={applyFilters} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700">Apply</button>
            <button onClick={clearFilters} className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-300 text-xs hover:bg-slate-700">Clear</button>
          </div>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <LoadingSkeleton type="table" rows={10} />
      ) : (
        <div className="rounded-xl border border-slate-700/50 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-800/80 text-slate-400 text-xs uppercase tracking-wider">
                  <th className="px-3 py-2.5 text-left cursor-pointer hover:text-white" onClick={() => handleSort('service_date')}>
                    <span className="flex items-center gap-1">Date <SortIcon col="service_date" /></span>
                  </th>
                  <th className="px-3 py-2.5 text-left">Pet</th>
                  <th className="px-3 py-2.5 text-left hidden md:table-cell">Diagnosis</th>
                  <th className="px-3 py-2.5 text-right cursor-pointer hover:text-white" onClick={() => handleSort('total_amount')}>
                    <span className="flex items-center justify-end gap-1">Amount <SortIcon col="total_amount" /></span>
                  </th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  <th className="px-3 py-2.5 text-center w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {claims.map(c => (
                  <React.Fragment key={c.id}>
                    <tr
                      className="bg-slate-900/50 hover:bg-slate-800/50 cursor-pointer transition-colors"
                      onClick={() => loadEvents(c.id)}
                    >
                      <td className="px-3 py-2.5 text-slate-300 text-xs">{c.service_date}</td>
                      <td className="px-3 py-2.5">
                        <div className="text-white text-xs font-medium">{c.pet_name}</div>
                        <div className="text-slate-500 text-[10px]">{c.species}</div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-300 text-xs hidden md:table-cell max-w-[200px] truncate">{c.diagnosis}</td>
                      <td className="px-3 py-2.5 text-right text-white text-xs font-medium">{fmtMoney(c.total_amount)}</td>
                      <td className="px-3 py-2.5 text-center"><StatusBadge status={c.filing_status} /></td>
                      <td className="px-3 py-2.5 text-center">
                        {expandedId === c.id ? <ChevronUp size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
                      </td>
                    </tr>
                    {/* Expanded events timeline */}
                    {expandedId === c.id && (
                      <tr>
                        <td colSpan={6} className="bg-slate-800/30 px-4 py-3">
                          {eventsLoading ? (
                            <div className="text-xs text-slate-400 animate-pulse">Loading events...</div>
                          ) : events.length === 0 ? (
                            <div className="text-xs text-slate-500">No claim events recorded</div>
                          ) : (
                            <div className="space-y-2">
                              <div className="text-xs font-medium text-slate-300 mb-2">Claim Lifecycle</div>
                              <div className="relative pl-4 border-l-2 border-slate-600 space-y-3">
                                {events.map((evt, i) => (
                                  <div key={evt.id} className="relative">
                                    <div className="absolute -left-[21px] w-3 h-3 rounded-full bg-slate-600 border-2 border-slate-800" />
                                    <div className="flex items-start justify-between gap-2">
                                      <div>
                                        <StatusBadge status={evt.event_type} size="sm" />
                                        {evt.denial_reason && (
                                          <span className="ml-2 text-[10px] text-rose-400">{evt.denial_reason}</span>
                                        )}
                                        {evt.approved_amount && (
                                          <span className="ml-2 text-[10px] text-emerald-400">{fmtMoney(evt.approved_amount)}</span>
                                        )}
                                      </div>
                                      <div className="text-[10px] text-slate-500 whitespace-nowrap">
                                        {new Date(evt.occurred_at).toLocaleDateString()}
                                        <span className="ml-1 text-slate-600">{evt.actor}</span>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between px-4 py-3 bg-slate-800/50 border-t border-slate-700/50">
            <div className="text-xs text-slate-400">
              Page {page + 1} of {totalPages.toLocaleString()} ({totalCount.toLocaleString()} claims)
            </div>
            <div className="flex gap-1">
              <button
                onClick={() => setPage(p => Math.max(0, p - 1))}
                disabled={page === 0}
                className="p-1.5 rounded-lg border border-slate-600 text-slate-400 hover:bg-slate-700 disabled:opacity-30"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
                className="p-1.5 rounded-lg border border-slate-600 text-slate-400 hover:bg-slate-700 disabled:opacity-30"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
