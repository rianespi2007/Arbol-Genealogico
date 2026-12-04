import { useMemo, useState, type ReactNode } from 'react';
import {
  BookOpen,
  Clock,
  GitBranch,
  Home,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Menu,
  Search,
  Settings,
  Shield,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatLifespan, formatRoleLabel, getFullName } from '../lib/formatters';
import type { FamilySettings, Person, UserProfile } from '../types/genealogy';
import { PortraitAvatar } from './PortraitAvatar';

export type AppSection =
  | 'dashboard'
  | 'tree'
  | 'members'
  | 'gallery'
  | 'history'
  | 'users'
  | 'settings';

interface AppShellProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  profile: UserProfile | null;
  settings: FamilySettings | null;
  persons: Person[];
  onSelectPerson: (personId: string) => void;
  onCreatePerson: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

export function AppShell({
  activeSection,
  onNavigate,
  profile,
  settings,
  persons,
  onSelectPerson,
  onCreatePerson,
  onOpenAuth,
  onSignOut,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const canEdit = profile?.role === 'admin' || profile?.role === 'editor';
  const isAdmin = profile?.role === 'admin';

  const navItems: Array<{
    id: AppSection;
    label: string;
    icon: typeof Home;
    adminOnly?: boolean;
    editorOnly?: boolean;
  }> = [
    { id: 'dashboard', label: 'Inicio', icon: Home },
    { id: 'tree', label: 'Árbol genealógico', icon: GitBranch },
    { id: 'members', label: 'Integrantes', icon: Users },
    { id: 'gallery', label: 'Galería familiar', icon: ImageIcon },
    { id: 'history', label: 'Historia y línea de tiempo', icon: Clock },
    { id: 'users', label: 'Seguridad y auditoría', icon: Shield, adminOnly: true },
    { id: 'settings', label: 'Configuración y respaldo', icon: Settings, editorOnly: true },
  ];

  const searchMatches = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return [];
    return persons
      .filter((p) => `${p.first_name} ${p.last_name}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [persons, quickSearch]);

  const activeLabel = navItems.find((i) => i.id === activeSection)?.label || 'Archivo Familiar';

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E4DDD0]">
      <div className="px-5 py-5 border-b border-[#E4DDD0] flex items-center gap-3">
        <div className="h-9 w-9 rounded-lg bg-[#14532D] text-[#FBF9F5] flex items-center justify-center shrink-0">
          <BookOpen className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="font-serif text-xl font-semibold text-[#1C1917] truncate leading-tight">
            {settings?.family_name || 'Archivo Familiar'}
          </div>
          <div className="text-[11px] text-[#785E3A] truncate">Legado Genealógico</div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems
          .filter((item) => {
            if (item.adminOnly && !isAdmin) return false;
            if (item.editorOnly && !canEdit) return false;
            return true;
          })
          .map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#14532D] text-white'
                    : 'text-[#44403C] hover:bg-[#F3EFE6] hover:text-[#1C1917]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-[#785E3A]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
      </nav>

      <div className="p-4 border-t border-[#E4DDD0] bg-[#FBF9F5]">
        {profile ? (
          <>
            <div className="text-xs font-medium text-[#1C1917] truncate">
              {profile.full_name || profile.email}
            </div>
            <div className="mt-0.5 text-[11px] text-[#785E3A] truncate">
              {formatRoleLabel(profile.role)} · {profile.email}
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-[#57534E] bg-white border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6] hover:text-[#1C1917] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </button>
          </>
        ) : (
          <>
            <div className="text-xs font-medium text-[#1C1917]">Archivo público</div>
            <div className="mt-0.5 text-[11px] text-[#78716C]">
              Consulta abierta en modo solo lectura
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAuth();
              }}
              className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-[#57534E] bg-white border border-[#E4DDD0] rounded-lg hover:bg-[#F3EFE6] hover:text-[#1C1917] transition-colors"
            >
              <LogIn className="h-3.5 w-3.5 text-[#14532D]" />
              Acceso Admin
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex">
      {/* Barra lateral escritorio */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Drawer móvil */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1C1917]/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-3 p-1.5 rounded-lg text-[#57534E] hover:bg-[#F3EFE6]"
              aria-label="Cerrar menú"
            >
              <X className="h-5 w-5" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Contenido principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-[#FBF9F5]/95 backdrop-blur-sm border-b border-[#E4DDD0] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#1C1917] hover:bg-[#F3EFE6]"
              aria-label="Abrir navegación"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-serif text-xl font-semibold text-[#1C1917] truncate">
              {activeLabel}
            </span>
          </div>

          {/* Buscador rápido de integrantes */}
          <div className="relative flex-1 max-w-xs hidden sm:block">
            <Search className="h-4 w-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={quickSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder="Buscar familiar..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-[#E4DDD0] rounded-lg focus:outline-none focus:border-[#14532D]"
            />

            {searchFocused && searchMatches.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-[#E4DDD0] rounded-xl shadow-lg py-1.5 z-30">
                {searchMatches.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onMouseDown={() => {
                      setQuickSearch('');
                      onSelectPerson(person.id);
                    }}
                    className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-[#F3EFE6]"
                  >
                    <PortraitAvatar person={person} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-[#1C1917] truncate">
                        {getFullName(person)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#78716C]">
                        {formatLifespan(person)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="shrink-0">
            {canEdit ? (
              <button
                type="button"
                onClick={onCreatePerson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#14532D] hover:bg-[#0F3D22] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Nuevo integrante</span>
              </button>
            ) : !profile ? (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#57534E] bg-white border border-[#E4DDD0] hover:bg-[#F3EFE6] hover:text-[#1C1917] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Shield className="h-3.5 w-3.5 text-[#14532D]" />
                <span>Acceso Admin</span>
              </button>
            ) : (
              <span className="text-xs text-[#78716C] whitespace-nowrap">Solo lectura</span>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
