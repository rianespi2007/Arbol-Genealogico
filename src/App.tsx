import { useCallback, useEffect, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { AppShell, type AppSection } from './components/AppShell';
import { AdminUsersView } from './components/AdminUsersView';
import { DashboardView } from './components/DashboardView';
import { FamilyTreeView } from './components/FamilyTreeView';
import { GalleryView } from './components/GalleryView';
import { HistoryTimelineView } from './components/HistoryTimelineView';
import { IdleWarningModal } from './components/IdleWarningModal';
import { MembersDirectoryView } from './components/MembersDirectoryView';
import { PersonDetailDrawer } from './components/PersonDetailDrawer';
import { PersonFormModal, type LinkContext } from './components/PersonFormModal';
import { RelationModal } from './components/RelationModal';
import { SettingsBackupView } from './components/SettingsBackupView';
import { SetupGuideScreen } from './components/SetupGuideScreen';
import { AuthProvider, useAuth } from './context/AuthContext';
import { api } from './lib/api';
import type { DashboardSummary, Person, Story, TreeDataset, TreeFocusMode } from './types/genealogy';

function GenealogyWorkspace() {
  const {
    loading,
    health,
    user,
    profile,
    settings,
    idleWarningSecondsLeft,
    idleLogoutNotice,
    clearIdleLogoutNotice,
    extendSession,
    refreshHealth,
    signOut,
    reloadMe,
  } = useAuth();

  const [section, setSection] = useState<AppSection>('dashboard');
  const [treeDataset, setTreeDataset] = useState<TreeDataset | null>(null);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [stories, setStories] = useState<Story[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [focusMode, setFocusMode] = useState<TreeFocusMode>('all');
  const [focusPersonId, setFocusPersonId] = useState<string | null>(null);

  const [personModalOpen, setPersonModalOpen] = useState(false);
  const [personToEdit, setPersonToEdit] = useState<Person | null>(null);
  const [linkContext, setLinkContext] = useState<LinkContext | null>(null);

  const [relationModalOpen, setRelationModalOpen] = useState(false);
  const [relationAnchor, setRelationAnchor] = useState<Person | null>(null);

  const isSchemaReady = Boolean(health?.configured && health?.schemaReady);

  const loadWorkspaceData = useCallback(async () => {
    if (!isSchemaReady) return;
    setDataLoading(true);
    try {
      const [treeRes, dashRes, storiesRes] = await Promise.all([
        api.getTree(),
        api.getDashboard(),
        api.getStories(),
      ]);
      setTreeDataset(treeRes);
      setDashboardSummary(dashRes);
      setStories(storiesRes);
    } catch (err) {
      console.error('Error al cargar datos del archivo:', err);
    } finally {
      setDataLoading(false);
    }
  }, [isSchemaReady]);

  useEffect(() => {
    if (isSchemaReady && !loading) {
      loadWorkspaceData();
    }
  }, [isSchemaReady, loading, user?.id, profile?.role, loadWorkspaceData]);

  const canEdit = profile?.role === 'admin' || profile?.role === 'editor';
  const isAdmin = profile?.role === 'admin';

  useEffect(() => {
    if (section === 'users' && !isAdmin) {
      setSection('dashboard');
    }
    if (section === 'settings' && !canEdit) {
      setSection('dashboard');
    }
  }, [section, isAdmin, canEdit]);

  const refreshAll = useCallback(async () => {
    if (user) {
      await Promise.all([loadWorkspaceData(), reloadMe()]);
    } else {
      await loadWorkspaceData();
    }
  }, [loadWorkspaceData, reloadMe, user]);

  const handleLoadSample = useCallback(async () => {
    setSampleBusy(true);
    try {
      await api.loadSampleData();
      await loadWorkspaceData();
    } finally {
      setSampleBusy(false);
    }
  }, [loadWorkspaceData]);

  const handleClearSample = useCallback(async () => {
    setSampleBusy(true);
    try {
      await api.clearSampleData();
      setSelectedPersonId(null);
      setFocusPersonId(null);
      setFocusMode('all');
      await loadWorkspaceData();
    } finally {
      setSampleBusy(false);
    }
  }, [loadWorkspaceData]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center">
        <p className="font-serif text-xl text-[#57534E]">Abriendo Archivo Familiar...</p>
      </div>
    );
  }

  if (!health?.configured || !health?.schemaReady) {
    return (
      <SetupGuideScreen
        health={
          health || {
            configured: false,
            schemaReady: false,
            hasServiceRole: false,
            missingVars: ['SUPABASE_URL', 'SUPABASE_ANON_KEY'],
            message: 'Verifica la conexión con Supabase.',
          }
        }
        onRecheck={refreshHealth}
      />
    );
  }

  const openCreatePerson = () => {
    if (!canEdit) return;
    setPersonToEdit(null);
    setLinkContext(null);
    setPersonModalOpen(true);
  };

  const openQuickAddFromTree = (
    targetPerson: Person,
    relationKind: LinkContext['relationKind']
  ) => {
    if (!canEdit) return;
    setPersonToEdit(null);
    setLinkContext({ targetPerson, relationKind });
    setPersonModalOpen(true);
  };

  return (
    <AppShell
      activeSection={section}
      onNavigate={setSection}
      profile={profile}
      settings={treeDataset?.settings || settings}
      persons={treeDataset?.persons || []}
      onSelectPerson={(id) => setSelectedPersonId(id)}
      onCreatePerson={openCreatePerson}
      onOpenAuth={() => setAuthModalOpen(true)}
      onSignOut={async () => {
        await signOut('manual');
        setSection('dashboard');
      }}
    >
      {idleLogoutNotice && (
        <div className="mb-5 p-3.5 rounded-xl bg-white border border-[#E4DDD0] flex items-center justify-between gap-4 text-xs text-[#57534E]">
          <span>{idleLogoutNotice}</span>
          <button
            type="button"
            onClick={clearIdleLogoutNotice}
            className="font-medium text-[#14532D] hover:underline shrink-0"
          >
            Cerrar aviso
          </button>
        </div>
      )}

      {section === 'dashboard' && (
        <DashboardView
          summary={dashboardSummary}
          settings={treeDataset?.settings || settings}
          loading={dataLoading}
          canEdit={canEdit}
          isAuthenticated={Boolean(user)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onNavigateTree={() => setSection('tree')}
          onNavigateHistory={() => setSection('history')}
          onSelectPerson={(id) => setSelectedPersonId(id)}
          onCreatePerson={openCreatePerson}
          onLoadSample={handleLoadSample}
          onClearSample={handleClearSample}
        />
      )}

      {section === 'tree' && (
        <FamilyTreeView
          dataset={treeDataset}
          loading={dataLoading}
          canEdit={canEdit}
          isAuthenticated={Boolean(user)}
          onOpenAuth={() => setAuthModalOpen(true)}
          focusMode={focusMode}
          focusPersonId={focusPersonId}
          onChangeFocusMode={setFocusMode}
          onChangeFocusPersonId={setFocusPersonId}
          onSelectPerson={(id) => setSelectedPersonId(id)}
          onQuickAddRelative={openQuickAddFromTree}
          onCreateFirstPerson={openCreatePerson}
          onLoadSample={handleLoadSample}
          loadingSample={sampleBusy}
          onDataChanged={loadWorkspaceData}
        />
      )}

      {section === 'members' && (
        <MembersDirectoryView
          dataset={treeDataset}
          canEdit={canEdit}
          onSelectPerson={(id) => setSelectedPersonId(id)}
          onCreatePerson={openCreatePerson}
          onOpenRelationModal={(p) => {
            setRelationAnchor(p || null);
            setRelationModalOpen(true);
          }}
          onFocusInTree={(id) => {
            setFocusPersonId(id);
            setFocusMode('branch');
            setSection('tree');
          }}
        />
      )}

      {section === 'gallery' && (
        <GalleryView
          persons={treeDataset?.persons || []}
          stories={stories}
          canEdit={canEdit}
          onSelectPerson={(id) => setSelectedPersonId(id)}
          onDataChanged={loadWorkspaceData}
        />
      )}

      {section === 'history' && (
        <HistoryTimelineView
          stories={stories}
          persons={treeDataset?.persons || []}
          canEdit={canEdit}
          onSelectPerson={(id) => setSelectedPersonId(id)}
          onRefresh={loadWorkspaceData}
        />
      )}

      {section === 'users' && isAdmin && user && <AdminUsersView currentUserId={user.id} />}

      {section === 'settings' && canEdit && (
        <SettingsBackupView
          settings={treeDataset?.settings || settings}
          isAdmin={isAdmin}
          canEdit={canEdit}
          hasSampleData={Boolean(treeDataset?.hasSampleData)}
          onRefreshAll={refreshAll}
          onLoadSample={handleLoadSample}
          onClearSample={handleClearSample}
        />
      )}

      <PersonDetailDrawer
        personId={selectedPersonId}
        canEdit={canEdit}
        onClose={() => setSelectedPersonId(null)}
        onSelectPerson={(id) => setSelectedPersonId(id)}
        onEditPerson={(person) => {
          setPersonToEdit(person);
          setLinkContext(null);
          setPersonModalOpen(true);
        }}
        onFocusInTree={(id) => {
          setSelectedPersonId(null);
          setFocusPersonId(id);
          setFocusMode('branch');
          setSection('tree');
        }}
        onOpenRelationModal={(person) => {
          setRelationAnchor(person);
          setRelationModalOpen(true);
        }}
        onDeleted={() => {
          setSelectedPersonId(null);
          loadWorkspaceData();
        }}
        onUpdated={loadWorkspaceData}
      />

      <PersonFormModal
        open={personModalOpen}
        personToEdit={personToEdit}
        linkContext={linkContext}
        onClose={() => setPersonModalOpen(false)}
        onSaved={async (saved) => {
          setPersonModalOpen(false);
          await loadWorkspaceData();
          setSelectedPersonId(saved.id);
        }}
      />

      <RelationModal
        open={relationModalOpen}
        persons={treeDataset?.persons || []}
        anchorPerson={relationAnchor}
        onClose={() => setRelationModalOpen(false)}
        onLinked={async () => {
          setRelationModalOpen(false);
          await loadWorkspaceData();
        }}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />

      <IdleWarningModal
        secondsLeft={idleWarningSecondsLeft}
        onExtend={extendSession}
        onLogoutNow={() => signOut('manual')}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <GenealogyWorkspace />
    </AuthProvider>
  );
}
