import React, { useState } from 'react'
import PortfolioOverview from './PortfolioOverview'
import ClaimsExplorer from './ClaimsExplorer'
import DenialAnalytics from './DenialAnalytics'
import ProductPerformance from './ProductPerformance'
import PaymentAnalysis from './PaymentAnalysis'
import TerritoryView from './TerritoryView'
import {
  LayoutDashboard, FileSearch, ShieldAlert, Package, CreditCard, MapPin,
  ChevronLeft, Menu, X
} from 'lucide-react'

type Section = 'overview' | 'claims' | 'denials' | 'products' | 'payments' | 'territories'

const NAV_ITEMS: { id: Section; label: string; icon: React.ElementType }[] = [
  { id: 'overview', label: 'Portfolio Overview', icon: LayoutDashboard },
  { id: 'claims', label: 'Claims Explorer', icon: FileSearch },
  { id: 'denials', label: 'Denial Analytics', icon: ShieldAlert },
  { id: 'products', label: 'Product Performance', icon: Package },
  { id: 'payments', label: 'Payment Analysis', icon: CreditCard },
  { id: 'territories', label: 'Territory View', icon: MapPin },
]

export default function AnalyticsDashboard({ onBack }: { onBack: () => void }) {
  const [activeSection, setActiveSection] = useState<Section>('overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  function renderSection() {
    switch (activeSection) {
      case 'overview': return <PortfolioOverview />
      case 'claims': return <ClaimsExplorer />
      case 'denials': return <DenialAnalytics />
      case 'products': return <ProductPerformance />
      case 'payments': return <PaymentAnalysis />
      case 'territories': return <TerritoryView />
    }
  }

  const currentNav = NAV_ITEMS.find(n => n.id === activeSection)

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Mobile header */}
      <div className="lg:hidden sticky top-0 z-40 bg-slate-900/95 backdrop-blur-sm border-b border-slate-700/50 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:bg-slate-800"
            >
              <ChevronLeft size={18} />
            </button>
            <div>
              <h1 className="text-sm font-bold text-white">Insurance Analytics</h1>
              <p className="text-[10px] text-slate-400">{currentNav?.label}</p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:bg-slate-800"
          >
            {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        {/* Mobile nav dropdown */}
        {sidebarOpen && (
          <div className="mt-3 space-y-1">
            {NAV_ITEMS.map(item => {
              const Icon = item.icon
              const isActive = activeSection === item.id
              return (
                <button
                  key={item.id}
                  onClick={() => { setActiveSection(item.id); setSidebarOpen(false) }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
                    isActive
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon size={16} />
                  {item.label}
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="flex">
        {/* Desktop sidebar */}
        <aside className="hidden lg:flex flex-col w-60 min-h-screen bg-slate-900/50 border-r border-slate-700/50 p-4 sticky top-0">
          <div className="flex items-center gap-2 mb-6">
            <button
              onClick={onBack}
              className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:bg-slate-800 transition-colors"
            >
              <ChevronLeft size={16} />
            </button>
            <div>
              <h1 className="text-sm font-bold text-white">Insurance Analytics</h1>
              <p className="text-[10px] text-slate-500">Pet Claim Helper</p>
            </div>
          </div>

          <nav className="space-y-1 flex-1">
            {NAV_ITEMS.map(item => {
              const Icon = item.icon
              const isActive = activeSection === item.id
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-all ${
                    isActive
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-sm shadow-emerald-500/5'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  <Icon size={16} />
                  <span className="font-medium">{item.label}</span>
                </button>
              )
            })}
          </nav>

          <div className="mt-auto pt-4 border-t border-slate-700/50">
            <div className="text-[10px] text-slate-600 text-center">
              Analytics Dashboard v1.0
            </div>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 p-4 lg:p-6 min-w-0">
          {renderSection()}
        </main>
      </div>
    </div>
  )
}
