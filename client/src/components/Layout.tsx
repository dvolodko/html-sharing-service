import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { useLogout, useMe } from '../auth';
import { ThemeToggle } from './ThemeToggle';

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-semibold text-slate-900">
      <img src="/favicon.svg" alt="" className="h-7 w-7" />
      HTML Share
    </Link>
  );
}

export function Layout() {
  const { data: me } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const nav = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:text-slate-900'}`;

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <Logo />
          <nav className="flex gap-1">
            <NavLink to="/" end className={nav}>
              Документи
            </NavLink>
            {me?.role === 'admin' && (
              <>
                <NavLink to="/admin/users" className={nav}>
                  Користувачі
                </NavLink>
                <NavLink to="/admin/audit" className={nav}>
                  Журнал
                </NavLink>
              </>
            )}
          </nav>
          <ThemeToggle className="btn-ghost ml-auto px-2" />
          <div className="relative">
            <button className="btn-ghost" onClick={() => setMenu((v) => !v)}>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
                {me?.displayName.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden sm:inline">{me?.displayName}</span>
            </button>
            {menu && (
              <div className="card absolute right-0 mt-1 w-56 py-1 shadow-lg" onMouseLeave={() => setMenu(false)}>
                <div className="border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
                  @{me?.username} · {me?.role === 'admin' ? 'адміністратор' : 'модератор'}
                </div>
                <Link to="/account" className="block px-3 py-2 text-sm hover:bg-slate-50" onClick={() => setMenu(false)}>
                  Змінити пароль
                </Link>
                <button
                  className="block w-full px-3 py-2 text-left text-sm text-red-600 hover:bg-slate-50"
                  onClick={async () => {
                    await logout();
                    navigate('/login');
                  }}
                >
                  Вийти
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
