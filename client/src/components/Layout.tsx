import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useLogout, useMe } from '../auth';
import { ThemeToggle } from './ThemeToggle';

export function Logo() {
  return (
    <Link to="/" className="flex shrink-0 items-center gap-2 font-semibold text-slate-900">
      <img src="/favicon.svg" alt="" className="h-7 w-7" />
      HTML Share
    </Link>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
    </svg>
  );
}

export function Layout() {
  const { data: me } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  // Account dropdown (desktop) and the full menu (mobile, below md).
  const [menu, setMenu] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    setMenu(false);
    setMobileMenu(false);
  }, [location.pathname]);

  const links = [
    { to: '/', label: 'Документи', end: true },
    ...(me?.role === 'admin'
      ? [
          { to: '/admin/users', label: 'Користувачі', end: false },
          { to: '/admin/audit', label: 'Журнал', end: false },
        ]
      : []),
  ];
  const nav = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:text-slate-900'}`;
  const mobileNav = ({ isActive }: { isActive: boolean }) =>
    `block rounded-lg px-3 py-2.5 font-medium ${isActive ? 'bg-slate-100 text-slate-900' : 'text-slate-700 hover:bg-slate-50'}`;

  async function signOut() {
    await logout();
    navigate('/login');
  }

  const avatar = (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
      {me?.displayName.slice(0, 1).toUpperCase()}
    </span>
  );
  const roleText = me?.role === 'admin' ? 'адміністратор' : 'модератор';

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <Logo />
          <nav className="hidden gap-1 md:flex">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={nav}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle className="btn-ghost px-2" />
            <div className="relative hidden md:block">
              <button className="btn-ghost" onClick={() => setMenu((v) => !v)}>
                {avatar}
                <span className="max-w-40 truncate">{me?.displayName}</span>
              </button>
              {menu && (
                <div className="card absolute right-0 mt-1 w-56 py-1 shadow-lg" onMouseLeave={() => setMenu(false)}>
                  <div className="border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
                    @{me?.username} · {roleText}
                  </div>
                  <Link to="/account" className="block px-3 py-2 text-sm hover:bg-slate-50">
                    Профіль і API-токени
                  </Link>
                  <button className="block w-full px-3 py-2 text-left text-sm text-red-600 hover:bg-slate-50" onClick={signOut}>
                    Вийти
                  </button>
                </div>
              )}
            </div>
            <button
              className="btn-ghost px-2 md:hidden"
              onClick={() => setMobileMenu((v) => !v)}
              aria-label={mobileMenu ? 'Закрити меню' : 'Меню'}
              aria-expanded={mobileMenu}
            >
              <MenuIcon open={mobileMenu} />
            </button>
          </div>
        </div>
        {mobileMenu && (
          <div className="border-t border-slate-200 bg-surface px-4 pb-4 pt-2 shadow-lg md:hidden">
            <nav className="space-y-1">
              {links.map((l) => (
                <NavLink key={l.to} to={l.to} end={l.end} className={mobileNav}>
                  {l.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-3 border-t border-slate-200 pt-3">
              <div className="flex items-center gap-3 px-3 pb-2">
                {avatar}
                <div className="min-w-0">
                  <div className="truncate font-medium">{me?.displayName}</div>
                  <div className="text-xs text-slate-500">
                    @{me?.username} · {roleText}
                  </div>
                </div>
              </div>
              <NavLink to="/account" className={mobileNav}>
                Профіль і API-токени
              </NavLink>
              <button className="block w-full rounded-lg px-3 py-2.5 text-left font-medium text-red-600 hover:bg-slate-50" onClick={signOut}>
                Вийти
              </button>
            </div>
          </div>
        )}
      </header>
      {mobileMenu && <div className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={() => setMobileMenu(false)} />}
      <main className="mx-auto max-w-6xl px-4 py-6 md:py-8">
        <Outlet />
      </main>
    </div>
  );
}
