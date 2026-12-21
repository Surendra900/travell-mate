import { useLocation, useNavigate } from 'react-router-dom'
import { Compass, Flame, ShieldCheck, Ticket } from 'lucide-react'

export default function MobileBottomNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const currentPath = location.pathname
  const searchParams = new URLSearchParams(location.search)
  const isTatkal = currentPath === '/planner' && searchParams.get('mode') === 'tatkal'

  const navItems = [
    {
      id: 'search',
      label: 'Search',
      icon: Compass,
      path: '/',
      active: currentPath === '/' || (currentPath === '/planner' && !isTatkal)
    },
    {
      id: 'tatkal',
      label: 'Tatkal Desk',
      icon: Flame,
      path: '/planner?mode=tatkal',
      active: isTatkal
    },
    {
      id: 'passes',
      label: 'Passes',
      icon: Ticket,
      path: '/passes',
      active: currentPath === '/passes'
    },
    {
      id: 'safety',
      label: 'Safety',
      icon: ShieldCheck,
      path: '/safety',
      active: currentPath === '/safety'
    }
  ]

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-light-surface-container-lowest/95 backdrop-blur-md border-t border-light-outline-variant pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-4px_16px_rgba(24,29,23,0.06)]"
    >
      <div className="grid grid-cols-4 h-15 max-w-lg mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon
          const isActive = item.active
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.path)}
              className={[
                'flex flex-col items-center justify-center gap-1 w-full h-full py-1.5 transition-colors duration-state-change select-none cursor-pointer',
                isActive ? 'text-light-primary' : 'text-light-on-surface-variant hover:text-light-on-surface'
              ].join(' ')}
              aria-current={isActive ? 'page' : undefined}
            >
              <div className="relative">
                <Icon size={20} className={isActive ? 'stroke-[2.5]' : 'stroke-[1.8]'} />
                {item.id === 'tatkal' && (
                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-orange-500 ring-2 ring-white animate-pulse" />
                )}
              </div>
              <span className={`text-[11px] leading-none ${isActive ? 'font-bold' : 'font-medium'}`}>
                {item.label}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
