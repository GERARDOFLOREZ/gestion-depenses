import { useState, useCallback, useEffect } from 'react';
import { useExpenses } from './hooks/useExpenses';
import { useAuth } from './hooks/useAuth';
import { useView } from './hooks/useView';
import { useAccounts } from './hooks/useAccounts';
import { useViewTotals } from './hooks/useViewTotals';
import { useAutomation } from './hooks/useAutomation';
import { formatAmount, formatMonthLabel } from './utils/formatters';
import AuthForm from './components/AuthForm';
import ResetPasswordForm from './components/ResetPasswordForm';
import NavTabs from './components/NavTabs';
import { getMenuItem, menuFor, homeTabFor } from './data/menu';
import ViewBar from './components/ViewBar';
import ExpenseForm from './components/ExpenseForm';
import ExpenseFilters from './components/ExpenseFilters';
import BudgetManager from './components/BudgetManager';
import BudgetOverview from './components/BudgetOverview';
import CurrencySelector from './components/CurrencySelector';
import ExpenseChart from './components/ExpenseChart';
import MonthlyChart from './components/MonthlyChart';
import BudgetAlertsBanner from './components/BudgetAlertsBanner';
import BudgetToasts from './components/BudgetToasts';
import UpcomingCard from './components/UpcomingCard';
import PlannedExpenses from './components/PlannedExpenses';
import { useBudgetToasts } from './hooks/useBudgetAlerts';
import AccountBalances from './components/AccountBalances';
import AccountsPage from './components/AccountsPage';
import GoalsPage from './components/GoalsPage';
import ReservesPage from './components/ReservesPage';
import RecurringPage from './components/RecurringPage';
import DebtsPage from './components/DebtsPage';
import CategoriesPage from './components/CategoriesPage';
import ExpenseList from './components/ExpenseList';
import IncomeForm from './components/IncomeForm';
import IncomeList from './components/IncomeList';
import LanguageSelector from './components/LanguageSelector';
import SpaceSwitcher from './components/SpaceSwitcher';
import GuidedTour from './components/GuidedTour';
import TourWelcome from './components/TourWelcome';
import CashDayPage from './components/CashDayPage';
import SecurityPage from './components/SecurityPage';
import TrashPage from './components/TrashPage';
import ClosingPage from './components/ClosingPage';
import ArchivePage from './components/ArchivePage';
import ExportPage from './components/ExportPage';
import ExcelExportPage from './components/ExcelExportPage';
import InvoicesPage from './components/InvoicesPage';
import { takePendingTab } from './utils/pendingTab';
import HistoryPage from './components/HistoryPage';
import SuppliersPage from './components/SuppliersPage';
import StockPage from './components/StockPage';
import EmployeesPage from './components/EmployeesPage';
import GroupHome from './components/GroupHome';
import GroupLists from './components/GroupLists';
import PatronDashboard from './components/PatronDashboard';
import ModeBanner from './components/ModeBanner';
import CustomersPage from './components/CustomersPage';
import LiveSalesPage from './components/LiveSalesPage';
import LegalPage from './components/LegalPage';
import { hasDoneTour, hasSeenTour, markTourDone, markTourSeen } from './utils/tour';
import { useSpace } from './hooks/useSpace';
import { spaceLabel } from './utils/spaces';
import { useLanguage } from './hooks/useLanguage';
import { t } from './i18n';
import './App.css';

const VIEW_TABS = ['dashboard', 'expenses', 'incomes'];

function Dashboard({ onSeeBudgets, onSeePlanned, onSeeCash }) {
  const { viewCurrencyCode, isMixed } = useView();
  return (
    <section className="tab-panel">
      <div className="currency-bar">
        <CurrencySelector />
        <p className="hint">
          {isMixed
            ? t('Vos comptes ont des devises différentes : les graphiques sont en {code}. Changez la devise ici, ou choisissez un compte.', { code: viewCurrencyCode })
            : t('Utilisée pour vos budgets et pour les nouveaux comptes.')}
        </p>
      </div>
      <BudgetAlertsBanner onSeeBudgets={onSeeBudgets} />
      <UpcomingCard onSee={onSeePlanned} />
      <AccountBalances onCash={onSeeCash} />
      <MonthlyChart />
      <ExpenseChart />
    </section>
  );
}

function App() {
  const { user, loading, signOut, recovering } = useAuth();
  useLanguage(); // se réabonne : tout l'arbre se réaffiche quand la langue change
  const { business: bizOn, inActivity: inAct } = useSpace();
  const startScope = bizOn ? (inAct ? 'activity' : 'group') : 'normal';
  const [activeTab, setActiveTab] = useState(() => takePendingTab() || homeTabFor(startScope));
  const [editingExpense, setEditingExpense] = useState(null);
  const [editingIncome, setEditingIncome] = useState(null);
  const [legalDoc, setLegalDoc] = useState(null); // 'terms' | 'privacy' | null
  const closeLegal = useCallback(() => setLegalDoc(null), []);
  const legal = legalDoc && <LegalPage doc={legalDoc} onClose={closeLegal} onSwitch={setLegalDoc} />;

  if (loading) {
    return <div className="auth-loading">{t('Chargement...')}</div>;
  }

  if (recovering) {
    return <ResetPasswordForm />;
  }

  if (!user) {
    return (
      <>
        <AuthForm onLegal={setLegalDoc} />
        {legal}
      </>
    );
  }

  return (
    <div className="app">
      <Shell
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        signOut={signOut}
        editingExpense={editingExpense}
        setEditingExpense={setEditingExpense}
        editingIncome={editingIncome}
        setEditingIncome={setEditingIncome}
        onLegal={setLegalDoc}
      />
      {legal}
    </div>
  );
}

// Séparé pour que les hooks de données ne tournent que lorsque l'utilisateur est connecté.
function Shell({
  activeTab, setActiveTab, signOut,
  editingExpense, setEditingExpense, editingIncome, setEditingIncome, onLegal,
}) {
  useAutomation();
  useExpenses();
  const { toasts, dismissToast } = useBudgetToasts();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const { user } = useAuth();
  const userId = user?.id;

  // Visite guidée : s'ouvre toute seule la première fois (sur cet appareil), jamais obligatoire.
  // Première connexion : une grande fenêtre de bienvenue propose la visite (« Plus tard » possible).
  const [welcomeOpen, setWelcomeOpen] = useState(() => Boolean(userId) && !hasSeenTour(userId));
  const [tourOpen, setTourOpen] = useState(false);
  const [tourDone, setTourDone] = useState(() => !userId || hasDoneTour(userId));
  useEffect(() => {
    if (welcomeOpen && userId) markTourSeen(userId);
  }, [welcomeOpen, userId]);
  const startTour = useCallback(() => {
    setMenuOpen(false);
    setWelcomeOpen(false);
    setTourOpen(true);
    setTourDone(true);
    if (userId) markTourDone(userId);
  }, [userId]);
  const closeWelcome = useCallback(() => setWelcomeOpen(false), []);
  const closeTour = useCallback(() => setTourOpen(false), []);
  const finishTour = useCallback(() => {
    setTourOpen(false);
    setActiveTab('expenses');
    setTimeout(() => document.getElementById('label')?.focus(), 150);
  }, [setActiveTab]);

  const { month, accountId } = useView();
  const { getAccount } = useAccounts();
  const { spaces, currentSpace, canWrite, isOwner, business, inActivity, entitled, showBusinessSwitch, setBusinessMode, can } = useSpace();
  const [attachDebt, setAttachDebt] = useState(null); // dette à relier à une facture reçue
  const scope = business ? (inActivity ? 'activity' : 'group') : 'normal';
  const groupView = scope === 'group';
  const current = getMenuItem(activeTab, scope);
  // Si la page ouverte n'existe pas dans ce menu (on change de mode ou d'activité), retour à l'accueil du menu.
  useEffect(() => {
    if (!getMenuItem(activeTab, scope)) setActiveTab(homeTabFor(scope));
  }, [activeTab, scope, setActiveTab]);
  const totals = useViewTotals();
  useLanguage();

  const scopeLabel = [
    spaces.length > 1 ? spaceLabel(currentSpace) : null,
    month === 'all' ? t('Toute la période') : formatMonthLabel(month),
    accountId === 'all' ? t('Tous les comptes') : getAccount(accountId)?.name,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={`app-layout${tourOpen ? ' tour-open' : ''}`}>
      <NavTabs
        groups={menuFor(scope)}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        open={menuOpen}
        onClose={closeMenu}
        onTour={startTour}
        tourPending={!tourDone}
        onLegal={onLegal}
        mode={{
          visible: showBusinessSwitch,
          entitled,
          on: business,
          owner: isOwner,
          can,
          onToggle: () => (entitled
            ? setBusinessMode(!business)
            : window.alert(t("Le mode entreprise est inclus dans l'abonnement Entreprise. Bientôt disponible."))),
        }}
      />

      <div className="app-content">
      <header className="app-header">
        <div className="app-header-top">
          <button type="button" className={`menu-btn${tourDone ? '' : ' has-dot'}`} onClick={() => setMenuOpen(true)} aria-label={t('Ouvrir le menu')}>
            <span className="menu-btn-icon">☰</span>
            <span className="menu-btn-label">{t('Menu')}</span>
            {!tourDone && <span className="tour-dot" aria-hidden="true" />}
          </button>
          <div className="header-title">
            <h1>💰 {t('Gestion des finances')}</h1>
            {!groupView && <p className="header-scope">{scopeLabel}</p>}
          </div>
          <div className="header-actions">
            {!groupView && (!business || inActivity) && <SpaceSwitcher />}
            <LanguageSelector className="header-lang" />
            <button type="button" className="logout-btn" onClick={signOut}>
              {t('Déconnexion')}
            </button>
          </div>
        </div>
        {!groupView && <div className="balance-summary">
          <div className="balance-item balance-income">
            <span className="balance-label">{t('Revenus')}</span>
            {totals.map((tot) => (
              <span key={tot.currency.code} className="balance-value">+ {formatAmount(tot.income, tot.currency)}</span>
            ))}
          </div>
          <div className="balance-item balance-expense">
            <span className="balance-label">{t('Dépenses')}</span>
            {totals.map((tot) => (
              <span key={tot.currency.code} className="balance-value">− {formatAmount(tot.expense, tot.currency)}</span>
            ))}
          </div>
          <div
            className={`balance-item balance-total ${totals.every((tot) => tot.balance >= 0) ? 'positive' : 'negative'}`}
          >
            <span className="balance-label">{t('Solde')}</span>
            {totals.map((tot) => (
              <span key={tot.currency.code} className="balance-value">{formatAmount(tot.balance, tot.currency)}</span>
            ))}
            {totals.some((tot) => tot.opening) && (
              <span className="balance-carry">
                {t('dont reporté : {amount}', { amount: totals.filter((tot) => tot.opening).map((tot) => formatAmount(tot.opening, tot.currency)).join(' · ') })}
              </span>
            )}
          </div>
        </div>}
      </header>

      {business && <ModeBanner />}

      <h2 className="page-title">
        {current?.icon} {current && t(current.label)}
      </h2>

      {VIEW_TABS.includes(activeTab) && <ViewBar />}

      {!canWrite && <p className="readonly-note" role="status">👁 {t('Accès en lecture seule : vous pouvez tout consulter, mais pas modifier.')}</p>}

      <main className={`app-main${canWrite ? '' : ' is-readonly'}`}>
        {activeTab === 'dashboard' && <Dashboard onSeeBudgets={() => setActiveTab('budgets')} onSeePlanned={() => setActiveTab('expenses')} onSeeCash={() => setActiveTab('accounts')} />}

        {activeTab === 'incomes' && (
          <section className="tab-panel">
            <IncomeForm editingIncome={editingIncome} onFinishEdit={() => setEditingIncome(null)} />
            <IncomeList onEdit={setEditingIncome} />
          </section>
        )}

        {activeTab === 'expenses' && (
          <section className="tab-panel">
            <BudgetAlertsBanner onSeeBudgets={() => setActiveTab('budgets')} />
            <ExpenseForm editingExpense={editingExpense} onFinishEdit={() => setEditingExpense(null)} />
            <PlannedExpenses onEdit={setEditingExpense} />
            <ExpenseFilters />
            <ExpenseList onEdit={setEditingExpense} />
          </section>
        )}

        {activeTab === 'g-home' && groupView && <section className="tab-panel"><GroupHome onOpen={setActiveTab} /></section>}
        {activeTab === 'g-incomes' && groupView && <section className="tab-panel"><GroupLists kind="incomes" /></section>}
        {activeTab === 'g-expenses' && groupView && <section className="tab-panel"><GroupLists kind="expenses" /></section>}
        {activeTab === 'g-accounts' && groupView && <section className="tab-panel"><GroupLists kind="accounts" /></section>}
        {activeTab === 'patron' && inActivity && <section className="tab-panel"><PatronDashboard onDebts={() => setActiveTab('debts')} shops={[currentSpace]} defaultPeriod="today" title={t("Tableau de bord de l'activité")} /></section>}

        {activeTab === 'live' && inActivity && <section className="tab-panel"><LiveSalesPage /></section>}

        {activeTab === 'suppliers' && inActivity && <section className="tab-panel"><SuppliersPage onEdit={(e) => { setEditingExpense(e); setActiveTab('expenses'); }} /></section>}

        {activeTab === 'employees' && inActivity && isOwner && <section className="tab-panel"><EmployeesPage /></section>}

        {activeTab === 'archive' && inActivity && can('exports') && <section className="tab-panel"><ArchivePage /></section>}
        {activeTab === 'closing' && inActivity && <section className="tab-panel"><ClosingPage /></section>}
        {activeTab === 'history' && inActivity && <section className="tab-panel"><HistoryPage /></section>}

        {activeTab === 'customers' && inActivity && <section className="tab-panel"><CustomersPage onDebts={() => setActiveTab('debts')} /></section>}
        {activeTab === 'stock' && inActivity && isOwner && <section className="tab-panel"><StockPage /></section>}
        {activeTab === 'invoices' && inActivity && isOwner && <section className="tab-panel"><InvoicesPage attachDebt={attachDebt} onAttachDone={() => setAttachDebt(null)} onDebts={() => setActiveTab('debts')} /></section>}
        {activeTab === 'cash' && inActivity && <section className="tab-panel"><CashDayPage /></section>}

        {activeTab === 'accounts' && (
          <section className="tab-panel"><AccountsPage /></section>
        )}

        {activeTab === 'budgets' && (
          <section className="tab-panel">
            <BudgetManager />
            <BudgetOverview />
          </section>
        )}

        {activeTab === 'reserves' && inActivity && <section className="tab-panel"><ReservesPage /></section>}
        {activeTab === 'trash' && can('trash') && <section className="tab-panel"><TrashPage /></section>}
        {activeTab === 'export' && can('exports') && <section className="tab-panel"><ExportPage /></section>}
        {activeTab === 'excel' && can('exports') && <section className="tab-panel"><ExcelExportPage /></section>}
        {activeTab === 'security' && can('security') && <section className="tab-panel"><SecurityPage /></section>}
        {activeTab === 'goals' && <section className="tab-panel"><GoalsPage /></section>}
        {activeTab === 'recurring' && <section className="tab-panel"><RecurringPage /></section>}
        {activeTab === 'debts' && <section className="tab-panel"><DebtsPage onAttachInvoice={isOwner && inActivity ? (d) => { setAttachDebt(d); setActiveTab('invoices'); } : undefined} /></section>}
        {activeTab === 'categories' && <section className="tab-panel"><CategoriesPage /></section>}
      </main>
      </div>

      <BudgetToasts toasts={toasts} onClose={dismissToast} />
      {welcomeOpen && <TourWelcome onStart={startTour} onLater={closeWelcome} />}
      {tourOpen && <GuidedTour onNavigate={setActiveTab} onClose={closeTour} onFinish={finishTour} />}
    </div>
  );
}

export default App;
