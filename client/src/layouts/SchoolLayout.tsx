import React, { Suspense, lazy, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppProvider, useApp } from '../context/AppContext';
import { Header } from '../components/Header';
import { Sidebar, TabKey, getNavItems } from '../components/Sidebar';
import { OverviewTab } from '../components/Dashboard/OverviewTab';
import { StudentsTab } from '../components/Students/StudentsTab';
import { AcademicsTab } from '../components/Academics/AcademicsTab';
import { ScheduleTab } from '../components/Schedule/ScheduleTab';
import { GradesTab } from '../components/Grades/GradesTab';
import { AbsencesTab } from '../components/Absences/AbsencesTab';
import { FinancesTab } from '../components/Finances/FinancesTab';
import { HomeworkTab } from '../components/Homework/HomeworkTab';
import { MessagingTab } from '../components/Messaging/MessagingTab';
import { AuditTab } from '../components/Audit/AuditTab';
import { PrintableReportCardModal } from '../components/Modals/PrintableReportCardModal';
import { PrintableReceiptModal } from '../components/Modals/PrintableReceiptModal';
import { AccountsPage } from '../pages/school/AccountsPage';
import { EstablishmentPage } from '../pages/school/EstablishmentPage';
import { EvaluationsTab } from '../components/Evaluations/EvaluationsTab';
import { CalendarTab } from '../components/Calendar/CalendarTab';
// Chargé à la demande : la librairie de graphiques n'est téléchargée que par la direction / la comptabilité
const BITab = lazy(() => import('../components/BI/BITab').then((m) => ({ default: m.BITab })));
import { Student, Payment } from '../types';

type Term = 'Trimestre 1' | 'Trimestre 2' | 'Trimestre 3';

const Workspace: React.FC = () => {
  const { tab } = useParams<{ tab: string }>();
  const navigate = useNavigate();
  const { students, currentUser, loading } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportCardStudent, setReportCardStudent] = useState<Student | null>(null);
  const [reportCardTerm, setReportCardTerm] = useState<Term>('Trimestre 1');
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  const allowed = getNavItems(currentUser.role).map((i) => i.key);
  if (!tab || !allowed.includes(tab as TabKey)) return <Navigate to="/app/dashboard" replace />;
  const activeTab = tab as TabKey;

  const openReportCard = (studentId: string, term: Term = 'Trimestre 1') => {
    const st = students.find((s) => s.id === studentId);
    if (st) { setReportCardStudent(st); setReportCardTerm(term); }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col antialiased">
      <Header onMenu={() => setMenuOpen(true)} />
      <div className="flex-1 flex overflow-hidden">
        <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full min-w-0">
          {loading ? (
            <div className="flex items-center justify-center py-32 text-slate-500 gap-2 text-sm"><Loader2 className="w-5 h-5 animate-spin" /> Chargement des données…</div>
          ) : (
            <>
              {activeTab === 'dashboard' && <OverviewTab onNavigate={(t) => navigate(`/app/${t}`)} onOpenReportCard={(id) => openReportCard(id, 'Trimestre 1')} />}
              {activeTab === 'students' && <StudentsTab onOpenReportCard={(id) => openReportCard(id, 'Trimestre 1')} />}
              {activeTab === 'academics' && <AcademicsTab />}
              {activeTab === 'schedule' && <ScheduleTab />}
              {activeTab === 'grades' && <GradesTab onOpenReportCard={openReportCard} />}
              {activeTab === 'absences' && <AbsencesTab />}
              {activeTab === 'finances' && <FinancesTab onOpenReceipt={setReceiptPayment} />}
              {activeTab === 'homework' && <HomeworkTab />}
              {activeTab === 'messaging' && <MessagingTab />}
              {activeTab === 'audit' && <AuditTab />}
              {activeTab === 'accounts' && <AccountsPage />}
              {activeTab === 'establishment' && <EstablishmentPage />}
              {activeTab === 'evaluations' && <EvaluationsTab />}
              {activeTab === 'calendar' && <CalendarTab />}
              {activeTab === 'bi' && (
                <Suspense fallback={<div className="flex items-center justify-center py-32 text-slate-500 gap-2 text-sm"><Loader2 className="w-5 h-5 animate-spin" /> Chargement des tableaux de bord…</div>}>
                  <BITab />
                </Suspense>
              )}
            </>
          )}
        </main>
      </div>
      {reportCardStudent && <PrintableReportCardModal student={reportCardStudent} term={reportCardTerm} onClose={() => setReportCardStudent(null)} />}
      {receiptPayment && <PrintableReceiptModal payment={receiptPayment} onClose={() => setReceiptPayment(null)} />}
    </div>
  );
};

export const SchoolLayout: React.FC = () => (
  <AppProvider>
    <Workspace />
  </AppProvider>
);
