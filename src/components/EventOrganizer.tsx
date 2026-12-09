import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Plus,
  CalendarDays,
  CheckSquare,
  Users,
  QrCode,
  Wallet,
  Briefcase,
  Printer,
  CreditCard,
  AlertCircle,
  FileCheck2,
} from 'lucide-react';
import { db, getAuthHeaders } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { uploadUserPhoto } from '../lib/marketplaceService';
import {
  EVENT_CATEGORIES,
  formatDateEs,
  formatMXN,
  type ContractRecord,
  type EventExpense,
  type EventGuest,
  type EventStatus,
  type EventTable,
  type EventTask,
  type FestivaEvent,
  type FestivaTransaction,
  type InviteTheme,
  type InvitationRsvp,
  type Quote,
  type TaskPhase,
  type TaskPriority,
  type TransactionMethod,
  type TransactionType,
} from '../types/festiva';
import { EmptyState, ErrorBanner, LoadingSkeleton } from './ui/UIStates';
import { FestivaMarkSVG } from './ui/FestivaLogo';
import {
  FestivaButton,
  FestivaCard,
  FestivaHighlightSection,
  FestivaStatCard,
  FestivaStatusBadge,
  festivaInputClass,
  festivaSelectClass,
} from './ui/FestivaUI';
import { EventOverviewPanel } from './events/EventOverviewPanel';
import { EventTasksPanel } from './events/EventTasksPanel';
import { EventGuestsPanel } from './events/EventGuestsPanel';
import { EventInvitationPanel } from './events/EventInvitationPanel';
import { EventProvidersPanel } from './events/EventProvidersPanel';
import { EventFormModal } from './events/EventFormModal';

export type WorkspaceSubTab = 'overview' | 'tasks' | 'guests' | 'invitation' | 'finances' | 'providers';

interface EventOrganizerProps {
  events: FestivaEvent[];
  selectedEventId: string | null;
  onSelectEventId: (id: string | null) => void;
  quotes: Quote[];
  contracts?: ContractRecord[];
  openCreateModalSignal: number;
  requestedSubTab?: WorkspaceSubTab;
  requestedCategory?: string | null;
  sectionMode?: 'events' | 'invitations' | 'budget';
  isLoading?: boolean;
  errorMessage?: string | null;
  onRequireAuth?: () => void;
  onRetry?: () => void;
  onNavigateMarketplace: (categorySlug?: string) => void;
  onOpenContracts?: (contractId?: string) => void;
}

const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  planning: 'En planeación',
  confirmed: 'Confirmado',
  in_progress: 'En curso',
  completed: 'Finalizado',
  cancelled: 'Cancelado',
};

export const EventOrganizer: React.FC<EventOrganizerProps> = ({
  events,
  selectedEventId,
  onSelectEventId,
  quotes,
  contracts = [],
  openCreateModalSignal,
  requestedSubTab,
  requestedCategory,
  sectionMode = 'events',
  isLoading = false,
  errorMessage = null,
  onRequireAuth,
  onRetry,
  onNavigateMarketplace,
  onOpenContracts,
}) => {
  const { user, profile } = useAuth();
  const [subTab, setSubTab] = useState<WorkspaceSubTab>(requestedSubTab || 'overview');
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<FestivaEvent | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Event Form state
  const [evName, setEvName] = useState('');
  const [evCategory, setEvCategory] = useState<string>(EVENT_CATEGORIES[0]);
  const [evDate, setEvDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 2);
    return d.toISOString().slice(0, 10);
  });
  const [evTime, setEvTime] = useState('18:00');
  const [evLocation, setEvLocation] = useState('');
  const [evCity, setEvCity] = useState('Acámbaro');
  const [evGuests, setEvGuests] = useState(120);
  const [evBudget, setEvBudget] = useState(60000);
  const [evDesc, setEvDesc] = useState('');
  const [evCover, setEvCover] = useState<string>('');
  const [evStatus, setEvStatus] = useState<EventStatus>('planning');

  const [savingEvent, setSavingEvent] = useState(false);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);

  // Selected event subcollections
  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || events[0] || null,
    [events, selectedEventId]
  );

  const [tasks, setTasks] = useState<EventTask[]>([]);
  const [expenses, setExpenses] = useState<EventExpense[]>([]);
  const [guests, setGuests] = useState<EventGuest[]>([]);
  const [tables, setTables] = useState<EventTable[]>([]);
  const [transactions, setTransactions] = useState<FestivaTransaction[]>([]);
  const [rsvps, setRsvps] = useState<InvitationRsvp[]>([]);

  // Sub-forms state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPhase, setTaskPhase] = useState<TaskPhase>('checklist');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('media');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskTimeSlot, setTaskTimeSlot] = useState('');
  const [savingTask, setSavingTask] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestGroup, setGuestGroup] = useState('Familia');
  const [guestCompanions, setGuestCompanions] = useState(1);
  const [savingGuest, setSavingGuest] = useState(false);
  const [busyGuestId, setBusyGuestId] = useState<string | null>(null);
  const [tableName, setTableName] = useState('');
  const [tableCapacity, setTableCapacity] = useState(10);
  const [tableZone, setTableZone] = useState('Principal');
  const [savingTable, setSavingTable] = useState(false);
  const [busyTableId, setBusyTableId] = useState<string | null>(null);

  const [expConcept, setExpConcept] = useState('');
  const [expCategory, setExpCategory] = useState('Salón y jardín');
  const [expProvider, setExpProvider] = useState('');
  const [expTotal, setExpTotal] = useState(0);
  const [expPaid, setExpPaid] = useState(0);
  const [expDueDate, setExpDueDate] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);
  const [busyExpenseId, setBusyExpenseId] = useState<string | null>(null);

  // Transaction / Payment modal
  const [txAmount, setTxAmount] = useState(0);
  const [txType, setTxType] = useState<TransactionType>('deposit');
  const [txMethod, setTxMethod] = useState<TransactionMethod>('bank_transfer');
  const [txContractId, setTxContractId] = useState('');
  const [txProvider, setTxProvider] = useState('');
  const [txRef, setTxRef] = useState('');
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [paymentNoticeTone, setPaymentNoticeTone] = useState<'info' | 'success' | 'error'>('info');
  const [cardGatewayReady, setCardGatewayReady] = useState(false);
  const [startingCheckout, setStartingCheckout] = useState(false);
  const [savingTransaction, setSavingTransaction] = useState(false);

  // Invitation form state
  const [inviteTheme, setInviteTheme] = useState<InviteTheme>('editorial');
  const [inviteMessage, setInviteMessage] = useState('');
  const [rsvpEnabled, setRsvpEnabled] = useState(true);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteSavedMsg, setInviteSavedMsg] = useState<string | null>(null);
  const [publishingInvite, setPublishingInvite] = useState(false);
  const [busyRsvpId, setBusyRsvpId] = useState<string | null>(null);

  // Calendar month state
  const [calYearMonth, setCalYearMonth] = useState(() => new Date().toISOString().slice(0, 7));

  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(requestedSubTab);
    }
  }, [requestedSubTab]);

  useEffect(() => {
    if (openCreateModalSignal > 0) {
      openNewEventModal(requestedCategory || undefined);
    }
  }, [openCreateModalSignal]);

  useEffect(() => {
    if (selectedEvent) {
      setInviteTheme(selectedEvent.inviteTheme || 'editorial');
      setInviteMessage(
        selectedEvent.inviteMessage ||
          `Nos dará mucha alegría contar con tu presencia en ${selectedEvent.name}.`
      );
      setRsvpEnabled(selectedEvent.rsvpEnabled ?? true);
      if (selectedEvent.date) {
        setCalYearMonth(selectedEvent.date.slice(0, 7));
      }
    }
  }, [selectedEvent?.id]);

  // Check server payment gateway readiness & verify any Mercado Pago redirect via backend
  useEffect(() => {
    if (!user) return;
    getAuthHeaders()
      .then((headers) => fetch('/api/payments/config', { headers }))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { cardGatewayReady?: boolean } | null) => {
        if (data) setCardGatewayReady(Boolean(data.cardGatewayReady));
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const mpReturn = params.get('mp_return');
    const returnedPaymentId = params.get('paymentId');
    if (returnedPaymentId) {
      setSubTab('finances');
      setPaymentNoticeTone('info');
      setPaymentNotice('Verificando confirmación oficial con Mercado Pago en el servidor...');
      getAuthHeaders()
        .then((headers) => fetch(`/api/payments/mercado-pago/status/${encodeURIComponent(returnedPaymentId)}`, { headers }))
        .then(async (res) => {
          const payload = (await res.json().catch(() => ({}))) as {
            paymentStatus?: string;
            appliedToContract?: boolean;
            contractFolio?: string;
            verifiedAmount?: number | null;
            contractPendingBalance?: number;
            error?: string;
          };
          if (!res.ok) {
            setPaymentNoticeTone('error');
            setPaymentNotice(payload.error || 'No se pudo consultar el estado del pago en el servidor.');
            return;
          }
          if (payload.paymentStatus === 'approved' && payload.appliedToContract) {
            setPaymentNoticeTone('success');
            setPaymentNotice(
              `Pago verificado oficialmente para el contrato ${payload.contractFolio || ''} por ${formatMXN(payload.verifiedAmount || 0)}. Saldo pendiente: ${formatMXN(payload.contractPendingBalance || 0)}.`
            );
          } else if (payload.paymentStatus === 'under_review') {
            setPaymentNoticeTone('error');
            setPaymentNotice('El pago quedó en revisión de conciliación. No se acreditó automáticamente al contrato.');
          } else if (payload.paymentStatus === 'rejected' || payload.paymentStatus === 'cancelled') {
            setPaymentNoticeTone('error');
            setPaymentNotice('El cobro no fue aprobado por Mercado Pago. No se registró cargo en tu contrato.');
          } else {
            setPaymentNoticeTone('info');
            setPaymentNotice(
              'Tu pago sigue en proceso de validación por Mercado Pago. Se reflejará automáticamente en tu contrato al recibirse el webhook oficial.'
            );
          }
        })
        .catch(() => {
          setPaymentNoticeTone('info');
          setPaymentNotice('Regresaste de Mercado Pago. El saldo del contrato se actualizará al confirmarse el webhook oficial.');
        });
    } else if (mpReturn) {
      setSubTab('finances');
      setPaymentNoticeTone('info');
      setPaymentNotice('La redirección por sí sola no confirma el pago; espera la verificación automática del servidor.');
    }
  }, [user]);

  // Subscribe to subcollections for the selected event
  useEffect(() => {
    if (!user || !selectedEvent) {
      setTasks([]);
      setExpenses([]);
      setGuests([]);
      setTables([]);
      setTransactions([]);
      setRsvps([]);
      return;
    }

    const evId = selectedEvent.id;

    const unsubTasks = onSnapshot(
      query(collection(db, 'events', evId, 'tasks'), where('ownerId', '==', user.uid), limit(150)),
      (snap) => {
        setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventTask, 'id'>) })));
      },
      () => setActionError('No pudimos cargar la lista de tareas.')
    );

    const unsubExpenses = onSnapshot(
      query(collection(db, 'events', evId, 'expenses'), where('ownerId', '==', user.uid), limit(150)),
      (snap) => {
        setExpenses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventExpense, 'id'>) })));
      },
      () => setActionError('No pudimos cargar el desglose de gastos.')
    );

    const unsubGuests = onSnapshot(
      query(collection(db, 'events', evId, 'guests'), where('ownerId', '==', user.uid), limit(150)),
      (snap) => {
        setGuests(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventGuest, 'id'>) })));
      },
      () => setActionError('No pudimos cargar la lista de invitados.')
    );

    const unsubTables = onSnapshot(
      query(collection(db, 'events', evId, 'tables'), where('ownerId', '==', user.uid), limit(150)),
      (snap) => {
        setTables(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventTable, 'id'>) })));
      },
      () => setActionError('No pudimos cargar las mesas del evento.')
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), where('ownerId', '==', user.uid), where('eventId', '==', evId), limit(150)),
      (snap) => {
        setTransactions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FestivaTransaction, 'id'>) })));
      },
      () => setActionError('No pudimos cargar el historial de pagos.')
    );

    const unsubRsvps = onSnapshot(
      query(collection(db, 'invitations', evId, 'rsvps'), where('ownerId', '==', user.uid), limit(150)),
      (snap) => {
        setRsvps(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvitationRsvp, 'id'>) })));
      },
      () => setRsvps([])
    );

    return () => {
      unsubTasks();
      unsubExpenses();
      unsubGuests();
      unsubTables();
      unsubTx();
      unsubRsvps();
    };
  }, [user, selectedEvent?.id]);

  const [uploadingCover, setUploadingCover] = useState(false);
  const coverFileInputRef = React.useRef<HTMLInputElement | null>(null);

  async function handleUploadCoverFile(file: File, targetEventId?: string) {
    if (!user) return;
    setUploadingCover(true);
    setFormError(null);
    setActionError(null);
    try {
      const res = await uploadUserPhoto({
        file,
        userId: user.uid,
        scope: targetEventId ? `event_${targetEventId}` : 'event_cover',
      });
      setEvCover(res.imageUrl);
      if (targetEventId) {
        await updateDoc(doc(db, 'events', targetEventId), {
          coverImage: res.imageUrl,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo subir la fotografía.';
      setFormError(msg);
      setActionError(msg);
    } finally {
      setUploadingCover(false);
    }
  }

  function openNewEventModal(defaultCategory?: string) {
    setEditingEvent(null);
    setFormError(null);
    setEvName('');
    setEvCategory(
      defaultCategory && EVENT_CATEGORIES.includes(defaultCategory as (typeof EVENT_CATEGORIES)[number])
        ? defaultCategory
        : EVENT_CATEGORIES[0]
    );
    const d = new Date();
    d.setMonth(d.getMonth() + 2);
    setEvDate(d.toISOString().slice(0, 10));
    setEvTime('18:00');
    setEvLocation('');
    setEvCity('Acámbaro');
    setEvGuests(100);
    setEvBudget(50000);
    setEvDesc('');
    setEvCover('');
    setEvStatus('planning');
    setShowEventModal(true);
  }

  function openEditEventModal(ev: FestivaEvent) {
    setEditingEvent(ev);
    setFormError(null);
    setEvName(ev.name);
    setEvCategory(ev.category);
    setEvDate(ev.date);
    setEvTime(ev.time || '18:00');
    setEvLocation(ev.location);
    setEvCity(ev.city || 'Acámbaro');
    setEvGuests(ev.estimatedGuests);
    setEvBudget(ev.budget);
    setEvDesc(ev.description || '');
    setEvCover(ev.coverImage || '');
    setEvStatus(ev.status);

    setShowEventModal(true);
  }

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
    if (savingEvent) return;
    setFormError(null);

    if (!evName.trim() || !evLocation.trim() || !evDate) {
      setFormError('Ponle nombre, fecha y lugar a tu evento para poder guardarlo.');
      return;
    }

    if (!user) {
      setFormError(
        'Estás viendo un ejemplo. Entra a tu cuenta para guardar tu evento real.'
      );
      return;
    }

    setSavingEvent(true);
    const eventId = editingEvent ? editingEvent.id : `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    try {
      if (editingEvent) {
        await updateDoc(doc(db, 'events', eventId), {
          name: evName.trim().slice(0, 140),
          category: evCategory.slice(0, 60),
          date: evDate.slice(0, 30),
          time: evTime.slice(0, 20),
          location: evLocation.trim().slice(0, 180),
          city: evCity.trim().slice(0, 80),
          estimatedGuests: Math.max(1, Math.min(50000, Math.round(Number(evGuests) || 1))),
          budget: Math.max(0, Number(evBudget) || 0),
          description: evDesc.trim().slice(0, 1500),
          coverImage: evCover.slice(0, 500),
          status: evStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'events', eventId), {
          ownerId: user.uid,
          name: evName.trim().slice(0, 140),
          category: evCategory.slice(0, 60),
          date: evDate.slice(0, 30),
          time: evTime.slice(0, 20),
          location: evLocation.trim().slice(0, 180),
          city: evCity.trim().slice(0, 80),
          estimatedGuests: Math.max(1, Math.min(50000, Math.round(Number(evGuests) || 1))),
          budget: Math.max(0, Number(evBudget) || 0),
          description: evDesc.trim().slice(0, 1500),
          coverImage: evCover.slice(0, 500),
          status: evStatus,
          inviteTheme: 'editorial',
          inviteMessage: `Nos dará mucha alegría celebrar contigo ${evName.trim()}.`,
          rsvpEnabled: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onSelectEventId(eventId);
      }
      setShowEventModal(false);
    } catch {
      setFormError('No pudimos guardar tu evento. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setSavingEvent(false);
    }
  }

  async function handleDeleteEvent(evId: string) {
    if (!user || deletingEventId === evId) return;
    setDeletingEventId(evId);
    setActionError(null);
    try {
      const subNames = ['tasks', 'expenses', 'guests', 'tables'] as const;
      const refsToDelete = [];
      for (const sub of subNames) {
        const snap = await getDocs(
          query(collection(db, 'events', evId, sub), where('ownerId', '==', user.uid))
        );
        for (const d of snap.docs) {
          refsToDelete.push(d.ref);
        }
      }
      try {
        const rsvpSnap = await getDocs(
          query(collection(db, 'invitations', evId, 'rsvps'), where('ownerId', '==', user.uid))
        );
        for (const d of rsvpSnap.docs) {
          refsToDelete.push(d.ref);
        }
      } catch {
        // Invitation may not have been published yet
      }

      for (let i = 0; i < refsToDelete.length; i += 400) {
        const batch = writeBatch(db);
        for (const ref of refsToDelete.slice(i, i + 400)) {
          batch.delete(ref);
        }
        await batch.commit();
      }

      try {
        await deleteDoc(doc(db, 'invitations', evId));
      } catch {
        // Ignore if invitation doc does not exist
      }

      await deleteDoc(doc(db, 'events', evId));
      onSelectEventId(null);
    } catch {
      setActionError('No pudimos eliminar el evento. Intenta de nuevo.');
    } finally {
      setDeletingEventId(null);
    }
  }

  // --- TASKS ---
  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || savingTask || !taskTitle.trim()) return;
    setSavingTask(true);
    setActionError(null);
    const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'events', selectedEvent.id, 'tasks', taskId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        title: taskTitle.trim().slice(0, 160),
        dueDate: taskDueDate.slice(0, 30),
        timeSlot: taskTimeSlot.slice(0, 20),
        phase: taskPhase,
        priority: taskPriority,
        completed: false,
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTaskTitle('');
      setTaskTimeSlot('');
    } catch {
      setActionError('No pudimos guardar la tarea. Intenta de nuevo.');
    } finally {
      setSavingTask(false);
    }
  }

  async function handleToggleTask(task: EventTask) {
    if (!selectedEvent || busyTaskId === task.id) return;
    setBusyTaskId(task.id);
    setActionError(null);
    try {
      await updateDoc(doc(db, 'events', selectedEvent.id, 'tasks', task.id), {
        completed: !task.completed,
        updatedAt: serverTimestamp(),
      });
    } catch {
      setActionError('No pudimos actualizar la tarea.');
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleDeleteTask(taskId: string) {
    if (!selectedEvent || busyTaskId === taskId) return;
    setBusyTaskId(taskId);
    setActionError(null);
    try {
      await deleteDoc(doc(db, 'events', selectedEvent.id, 'tasks', taskId));
    } catch {
      setActionError('No pudimos eliminar la tarea.');
    } finally {
      setBusyTaskId(null);
    }
  }

  // --- GUESTS & TABLES ---
  async function handleAddGuest(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || savingGuest || !guestName.trim()) return;
    setSavingGuest(true);
    setActionError(null);
    const guestId = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'events', selectedEvent.id, 'guests', guestId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        fullName: guestName.trim().slice(0, 120),
        phone: guestPhone.trim().slice(0, 30),
        groupName: guestGroup.trim().slice(0, 60),
        rsvpStatus: 'pending',
        companions: Math.max(0, Math.min(20, Math.round(Number(guestCompanions) || 0))),
        tableId: '',
        tableName: '',
        checkedIn: false,
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setGuestName('');
      setGuestPhone('');
    } catch {
      setActionError('No pudimos agregar al invitado.');
    } finally {
      setSavingGuest(false);
    }
  }

  async function handleUpdateGuest(guestId: string, patch: Partial<EventGuest>) {
    if (!selectedEvent || busyGuestId === guestId) return;
    setBusyGuestId(guestId);
    setActionError(null);
    try {
      await updateDoc(doc(db, 'events', selectedEvent.id, 'guests', guestId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch {
      setActionError('No pudimos actualizar los datos del invitado.');
    } finally {
      setBusyGuestId(null);
    }
  }

  async function handleDeleteGuest(guestId: string) {
    if (!selectedEvent || busyGuestId === guestId) return;
    setBusyGuestId(guestId);
    setActionError(null);
    try {
      await deleteDoc(doc(db, 'events', selectedEvent.id, 'guests', guestId));
    } catch {
      setActionError('No pudimos eliminar al invitado.');
    } finally {
      setBusyGuestId(null);
    }
  }

  async function handleAddTable(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || savingTable || !tableName.trim()) return;
    setSavingTable(true);
    setActionError(null);
    const tableId = `tbl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'events', selectedEvent.id, 'tables', tableId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        name: tableName.trim().slice(0, 60),
        capacity: Math.max(1, Math.min(50, Math.round(Number(tableCapacity) || 10))),
        zone: tableZone.trim().slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTableName('');
    } catch {
      setActionError('No pudimos registrar la mesa.');
    } finally {
      setSavingTable(false);
    }
  }

  async function handleDeleteTable(tableId: string) {
    if (!selectedEvent || busyTableId === tableId) return;
    setBusyTableId(tableId);
    setActionError(null);
    try {
      const batch = writeBatch(db);
      for (const g of guests) {
        if (g.tableId === tableId) {
          batch.update(doc(db, 'events', selectedEvent.id, 'guests', g.id), {
            tableId: '',
            tableName: '',
            updatedAt: serverTimestamp(),
          });
        }
      }
      batch.delete(doc(db, 'events', selectedEvent.id, 'tables', tableId));
      await batch.commit();
    } catch {
      setActionError('No pudimos eliminar la mesa.');
    } finally {
      setBusyTableId(null);
    }
  }

  function handleExportGuestsCSV() {
    if (!selectedEvent) return;
    const csvCell = (raw: string): string => {
      const str = String(raw || '');
      const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };
    const headers = ['Nombre', 'Teléfono', 'Grupo', 'Estado RSVP', 'Acompañantes', 'Total Lugares', 'Mesa', 'Asistencia'];
    const rows = guests.map((g) => [
      csvCell(g.fullName),
      csvCell(g.phone || ''),
      csvCell(g.groupName || ''),
      csvCell(g.rsvpStatus),
      String(g.companions),
      String(1 + g.companions),
      csvCell(g.tableName || 'Sin asignar'),
      g.checkedIn ? 'Sí' : 'No',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `invitados-${selectedEvent.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // --- INVITATION ---
  async function handlePublishInvitation(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || publishingInvite) return;
    setPublishingInvite(true);
    setInviteSavedMsg(null);
    setActionError(null);
    const inviteId = selectedEvent.id;
    const sanitizedMessage = inviteMessage.trim().slice(0, 600);
    const sanitizedRsvp = Boolean(rsvpEnabled);

    try {
      await updateDoc(doc(db, 'events', selectedEvent.id), {
        inviteTheme,
        inviteMessage: sanitizedMessage,
        rsvpEnabled: sanitizedRsvp,
        updatedAt: serverTimestamp(),
      });

      const inviteRef = doc(db, 'invitations', inviteId);
      const invitationFields = {
        eventName: selectedEvent.name.trim().slice(0, 140),
        category: (selectedEvent.category || '').trim().slice(0, 60),
        date: selectedEvent.date.trim().slice(0, 30),
        time: (selectedEvent.time || '').trim().slice(0, 20),
        location: selectedEvent.location.trim().slice(0, 180),
        hostName: (profile?.displayName || user.displayName || 'Anfitrión').trim().slice(0, 100),
        inviteTheme,
        inviteMessage: sanitizedMessage,
        rsvpEnabled: sanitizedRsvp,
      };

      const existingInvite = await getDoc(inviteRef);
      if (existingInvite.exists()) {
        await updateDoc(inviteRef, {
          ...invitationFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(inviteRef, {
          eventId: selectedEvent.id,
          ownerId: user.uid,
          ...invitationFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setInviteSavedMsg('¡Listo! Tu invitación ya está lista para mandarla por WhatsApp y QR.');
    } catch {
      setActionError('No pudimos publicar o actualizar la invitación.');
    } finally {
      setPublishingInvite(false);
    }
  }

  async function handleImportRsvpAsGuest(rsvp: InvitationRsvp) {
    if (!user || !selectedEvent || busyRsvpId === rsvp.id) return;
    setBusyRsvpId(rsvp.id);
    setActionError(null);
    const guestId = `guest_rsvp_${rsvp.id}`;
    const guestRef = doc(db, 'events', selectedEvent.id, 'guests', guestId);
    const existingGuest = guests.some((g) => g.id === guestId);
    const guestFields = {
      fullName: rsvp.guestName.trim().slice(0, 120),
      phone: (rsvp.phone || '').trim().slice(0, 30),
      groupName: 'Confirmación Web',
      rsvpStatus: (rsvp.attending ? 'confirmed' : 'declined') as 'confirmed' | 'declined',
      companions: Math.max(0, Math.min(20, Math.round(Number(rsvp.companions) || 0))),
      notes: (rsvp.message || '').trim().slice(0, 300),
    };
    try {
      if (existingGuest) {
        await updateDoc(guestRef, {
          ...guestFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(guestRef, {
          ownerId: user.uid,
          eventId: selectedEvent.id,
          ...guestFields,
          tableId: '',
          tableName: '',
          checkedIn: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      setActionError('No pudimos importar la confirmación a tu lista de invitados.');
    } finally {
      setBusyRsvpId(null);
    }
  }

  // --- EXPENSES & TRANSACTIONS ---
  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || savingExpense || !expConcept.trim()) return;
    setSavingExpense(true);
    setActionError(null);
    const expId = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const total = Math.max(0, Number(expTotal) || 0);
    const paid = Math.max(0, Math.min(total, Number(expPaid) || 0));
    const status = paid >= total && total > 0 ? 'paid' : paid > 0 ? 'deposit_paid' : 'pending';
    try {
      await setDoc(doc(db, 'events', selectedEvent.id, 'expenses', expId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        concept: expConcept.trim().slice(0, 140),
        category: expCategory.slice(0, 80),
        providerName: expProvider.trim().slice(0, 120),
        totalAmount: total,
        paidAmount: paid,
        status,
        dueDate: expDueDate.slice(0, 30),
        paymentMethod: 'bank_transfer',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setExpConcept('');
      setExpProvider('');
      setExpTotal(0);
      setExpPaid(0);
    } catch {
      setActionError('No pudimos guardar el gasto.');
    } finally {
      setSavingExpense(false);
    }
  }

  async function handleRegisterPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || startingCheckout || savingTransaction) return;
    setPaymentNotice(null);
    setActionError(null);

    if (txMethod === 'card_gateway_pending') {
      if (!cardGatewayReady) {
        setPaymentNoticeTone('error');
        setPaymentNotice('El pago con tarjeta en línea requiere configurar y activar Mercado Pago en el servidor. Por ahora, registra tus transferencias SPEI o pagos en efectivo.');
        return;
      }
      if (!selectedPayableContract) {
        setPaymentNoticeTone('error');
        setPaymentNotice('Selecciona un contrato formalizado con saldo pendiente antes de iniciar un cobro en Mercado Pago.');
        return;
      }
      setStartingCheckout(true);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/payments/mercado-pago/preference', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contractId: selectedPayableContract.id,
            paymentType: effectiveGatewayType,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          initPoint?: string;
          sandboxInitPoint?: string;
          error?: string;
        };
        const checkoutUrl = data.initPoint || data.sandboxInitPoint;
        if (res.ok && checkoutUrl) {
          let parsedCheckoutUrl: URL | null = null;
          try {
            parsedCheckoutUrl = new URL(checkoutUrl);
          } catch {
            parsedCheckoutUrl = null;
          }
          if (parsedCheckoutUrl && parsedCheckoutUrl.protocol === 'https:') {
            window.location.href = parsedCheckoutUrl.toString();
            return;
          }
        }
        setPaymentNoticeTone('error');
        setPaymentNotice(data.error || 'No se pudo iniciar la sesión de pago con Mercado Pago.');
      } catch {
        setPaymentNoticeTone('error');
        setPaymentNotice('Error al conectar con la pasarela de pagos.');
      } finally {
        setStartingCheckout(false);
      }
      return;
    }

    if (txAmount <= 0) return;

    setSavingTransaction(true);
    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'transactions', txId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        quoteId: '',
        providerName: txProvider.trim().slice(0, 120),
        amount: Number(txAmount),
        currency: 'MXN',
        type: txType,
        method: txMethod,
        reference: txRef.trim().slice(0, 120),
        status: txType === 'refund_request' ? 'pending' : 'recorded',
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTxAmount(0);
      setTxProvider('');
      setTxRef('');
      setPaymentNoticeTone('success');
      setPaymentNotice('¡Listo! Guardamos tu movimiento manual en el historial del evento.');
    } catch {
      setPaymentNoticeTone('error');
      setPaymentNotice('No pudimos guardar el movimiento en tu historial.');
    } finally {
      setSavingTransaction(false);
    }
  }

  async function handleMarkExpensePaid(exp: EventExpense) {
    if (!selectedEvent || busyExpenseId === exp.id) return;
    setBusyExpenseId(exp.id);
    setActionError(null);
    try {
      await updateDoc(doc(db, 'events', selectedEvent.id, 'expenses', exp.id), {
        paidAmount: exp.totalAmount,
        status: 'paid',
        updatedAt: serverTimestamp(),
      });
    } catch {
      setActionError('No pudimos actualizar el pago del gasto.');
    } finally {
      setBusyExpenseId(null);
    }
  }

  async function handleDeleteExpense(expId: string) {
    if (!selectedEvent || busyExpenseId === expId) return;
    setBusyExpenseId(expId);
    setActionError(null);
    try {
      await deleteDoc(doc(db, 'events', selectedEvent.id, 'expenses', expId));
    } catch {
      setActionError('No pudimos eliminar el gasto.');
    } finally {
      setBusyExpenseId(null);
    }
  }

  // Computed metrics for selected event
  const totalCommitted = expenses.reduce((s, e) => s + (e.status === 'cancelled' ? 0 : e.totalAmount), 0);
  const totalPaid = expenses.reduce((s, e) => s + (e.status === 'cancelled' ? 0 : e.paidAmount), 0);
  const totalPendingDebt = Math.max(0, totalCommitted - totalPaid);
  const budgetPct = selectedEvent && selectedEvent.budget > 0 ? Math.min(100, Math.round((totalCommitted / selectedEvent.budget) * 100)) : 0;

  const confirmedSeats = guests
    .filter((g) => g.rsvpStatus === 'confirmed')
    .reduce((s, g) => s + 1 + (g.companions || 0), 0);
  const pendingGuestsCount = guests.filter((g) => g.rsvpStatus === 'pending').length;

  const eventQuotes = quotes.filter((q) => selectedEvent && q.eventId === selectedEvent.id);

  const payableContracts = useMemo(() => {
    if (!selectedEvent || !user) return [];
    return contracts.filter((c) => {
      if (c.eventId !== selectedEvent.id || c.clientId !== user.uid) return false;
      if (c.status !== 'formalized') return false;
      const total = Number(c.totalAmount) || 0;
      const paid = Math.max(0, Number(c.paidAmount) || 0);
      return total - paid > 0;
    });
  }, [contracts, selectedEvent?.id, user?.uid]);

  const selectedPayableContract = useMemo(
    () => payableContracts.find((c) => c.id === txContractId) || payableContracts[0] || null,
    [payableContracts, txContractId]
  );

  const depositPendingForSelected = selectedPayableContract
    ? Math.max(0, (Number(selectedPayableContract.depositAmount) || 0) - Math.max(0, Number(selectedPayableContract.paidAmount) || 0))
    : 0;
  const totalPendingForSelected = selectedPayableContract
    ? Math.max(0, (Number(selectedPayableContract.totalAmount) || 0) - Math.max(0, Number(selectedPayableContract.paidAmount) || 0))
    : 0;

  const effectiveGatewayType: 'deposit' | 'final' =
    txType === 'deposit' && depositPendingForSelected > 0 ? 'deposit' : 'final';
  const gatewayPreviewAmount =
    effectiveGatewayType === 'deposit'
      ? Math.min(totalPendingForSelected, depositPendingForSelected)
      : totalPendingForSelected;

  // Calendar builder for calYearMonth
  const calendarDays = useMemo(() => {
    const [yStr, mStr] = calYearMonth.split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const month = (Number(mStr) || 1) - 1;
    const firstDay = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, iso: '' });
    for (let d = 1; d <= totalDays; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [calYearMonth]);

  const inviteUrl = selectedEvent ? `${window.location.origin}/?invitacion=${encodeURIComponent(selectedEvent.id)}` : '';

  if (isLoading) {
    return <LoadingSkeleton variant="page" label="Abriendo tus planes..." />;
  }

  const sectionKicker =
    sectionMode === 'invitations'
      ? 'Invitaciones y confirmaciones'
      : sectionMode === 'budget'
        ? 'Tu dinero y pagos en MXN'
        : 'Todo para tu evento';

  const sectionDefaultTitle =
    sectionMode === 'invitations'
      ? 'Invitaciones'
      : sectionMode === 'budget'
        ? 'Tu presupuesto'
        : 'Mis fiestas';

  const handleCopyInviteUrl = () => {
    if (!inviteUrl) return;
    navigator.clipboard?.writeText(inviteUrl);
    setInviteCopied(true);
    setTimeout(() => setInviteCopied(false), 2000);
  };

  const coreServiceRows: Array<{ label: string; slug: string; keywords: string[] }> = [
    { label: 'Salón', slug: 'salones-jardines', keywords: ['salón', 'salon', 'jardín', 'jardin', 'quinta', 'hacienda'] },
    { label: 'Música', slug: 'djs-musica', keywords: ['música', 'musica', 'dj', 'audio', 'grupo', 'sonido'] },
    { label: 'Banquete', slug: 'banquetes-catering', keywords: ['banquete', 'comida', 'catering', 'menú', 'menu', 'taquiza'] },
    { label: 'Decoración', slug: 'decoracion', keywords: ['decoración', 'decoracion', 'flores', 'florista', 'centro'] },
  ];

  const getCoreRowStatus = (keywords: string[]): 'Contratado' | 'Cotizado' | 'Pendiente' => {
    if (!selectedEvent) return 'Pendiente';
    const hired = eventQuotes.some(
      (q) =>
        q.status === 'hired' &&
        keywords.some((kw) => `${q.serviceCategory || ''} ${q.providerName}`.toLowerCase().includes(kw))
    );
    const paidExp = expenses.some(
      (ex) =>
        ex.status !== 'cancelled' &&
        keywords.some((kw) => `${ex.category} ${ex.concept}`.toLowerCase().includes(kw))
    );
    if (hired || paidExp) return 'Contratado';
    const quoted = eventQuotes.some(
      (q) =>
        (q.status === 'requested' || q.status === 'quoted' || q.status === 'accepted') &&
        keywords.some((kw) => `${q.serviceCategory || ''} ${q.providerName}`.toLowerCase().includes(kw))
    );
    if (quoted) return 'Cotizado';
    return 'Pendiente';
  };

  return (
    <div className="space-y-6">
      {errorMessage && (
        <ErrorBanner
          title="No pudimos cargar tus fiestas"
          message={errorMessage}
          onRetry={onRetry}
        />
      )}

      {actionError && (
        <ErrorBanner
          title="Atención"
          message={actionError}
          onDismiss={() => setActionError(null)}
        />
      )}

      {/* Header & Event Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <FestivaMarkSVG className="h-9 w-9 shrink-0" />
          <div>
            {sectionKicker && sectionMode !== 'events' && (
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#2E7D32] mb-0.5">
                {sectionKicker}
              </p>
            )}
            <h1 className="font-display text-3xl font-extrabold text-[#1F1112]">{sectionDefaultTitle}</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {events.length > 0 && (
            <select
              value={selectedEvent?.id || ''}
              onChange={(e) => onSelectEventId(e.target.value)}
              className={`${festivaSelectClass} w-auto font-semibold rounded-2xl`}
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} ({formatDateEs(ev.date)})
                </option>
              ))}
            </select>
          )}
          {sectionMode !== 'events' && (
            <FestivaButton
              variant="primary"
              onClick={() => openNewEventModal()}
            >
              <Plus className="h-4 w-4" />
              Nueva fiesta
            </FestivaButton>
          )}
        </div>
      </div>

      {/* Page 5 Featured Next Event + Service Checklist + Dashed Nueva Fiesta Button */}
      {sectionMode === 'events' && selectedEvent && (
        <div className="space-y-4">
          <FestivaHighlightSection
            kicker="TU PRÓXIMA FIESTA"
            title={selectedEvent.name}
            subtitle={`${formatDateEs(selectedEvent.date)} · ${selectedEvent.location}${selectedEvent.city ? `, ${selectedEvent.city}` : ''}`}
            rightBadge={
              <span className="text-xs font-medium text-[#FADADD]">
                {EVENT_STATUS_LABELS[selectedEvent.status]}
              </span>
            }
          />

          <FestivaCard padding="none" className="overflow-hidden border-t-4 border-t-[#2E7D32] divide-y divide-[#E5D7D3]">
            {coreServiceRows.map((row) => {
              const rowStatus = getCoreRowStatus(row.keywords);
              const badgeTone =
                rowStatus === 'Contratado' ? 'success' : rowStatus === 'Cotizado' ? 'magenta' : 'neutral';
              return (
                <div
                  key={row.slug}
                  className="flex items-center justify-between gap-3 px-5 py-4"
                >
                  <span className="text-sm sm:text-base font-bold text-[#1F1112]">{row.label}</span>
                  <div className="flex items-center gap-3">
                    <FestivaStatusBadge tone={badgeTone}>
                      {rowStatus}
                    </FestivaStatusBadge>
                    <FestivaButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onNavigateMarketplace(row.slug)}
                    >
                      Buscar
                    </FestivaButton>
                  </div>
                </div>
              );
            })}
          </FestivaCard>

          <button
            type="button"
            onClick={() => openNewEventModal()}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#E5D7D3] bg-transparent px-4 py-3 text-sm font-bold text-[#1F1112] hover:border-[#2E7D32] hover:bg-[#EDF7EE]/50 transition-colors"
          >
            <Plus className="h-4 w-4 text-[#2E7D32]" />
            Nueva fiesta
          </button>
        </div>
      )}

      {!selectedEvent ? (
        <div className="space-y-6">
          <EmptyState
            icon={sectionMode === 'invitations' ? QrCode : sectionMode === 'budget' ? Wallet : CalendarDays}
            title={
              sectionMode === 'invitations'
                ? 'No tienes eventos para enviar invitaciones'
                : sectionMode === 'budget'
                  ? 'No tienes presupuestos registrados'
                  : 'Aún no has creado tu primer evento'
            }
            description="Elige fecha, lugar en Acámbaro y número de invitados para activar tareas, mesas, invitaciones QR y control de presupuesto."
            actionLabel="Crear mi fiesta en Acámbaro"
            onAction={() => openNewEventModal()}
          />

          <FestivaCard className="space-y-3">
            <h3 className="font-display text-lg font-extrabold text-[#1F1112]">
              ¿Qué vamos a celebrar en Acámbaro?
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {EVENT_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => openNewEventModal(category)}
                  className="flex min-h-[44px] items-center justify-between rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] px-3.5 py-2 text-left text-xs font-bold text-[#1F1112] hover:border-[#C81E2B]/60 hover:bg-white transition-colors"
                >
                  <span className="truncate">{category}</span>
                  <Plus className="h-3.5 w-3.5 shrink-0 text-[#C81E2B]" />
                </button>
              ))}
            </div>
          </FestivaCard>
        </div>
      ) : (
        <>
          {/* Sub-navigation bar */}
          <div className="no-print flex items-center gap-1 overflow-x-auto rounded-2xl border border-[#E5D7D3] bg-[#F2EAE7] p-1">
            {[
              { id: 'overview', label: 'Resumen y fechas', icon: CalendarDays },
              { id: 'tasks', label: `Pendientes (${tasks.length})`, icon: CheckSquare },
              { id: 'guests', label: `Invitados (${guests.length})`, icon: Users },
              { id: 'invitation', label: 'Invitación y QR', icon: QrCode },
              { id: 'finances', label: 'Dinero y pagos', icon: Wallet },
              { id: 'providers', label: `Proveedores (${eventQuotes.length})`, icon: Briefcase },
            ].map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id as WorkspaceSubTab)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'bg-[#2E7D32] text-white shadow-xs' : 'text-[#6E5A58] hover:text-[#1F1112]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-white' : 'text-[#6E5A58]'}`} />
                  {item.label}
                </button>
              );
            })}
          </div>

          <input
            ref={coverFileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file && selectedEvent) {
                handleUploadCoverFile(file, selectedEvent.id);
              }
              e.target.value = '';
            }}
          />

          {/* 1. OVERVIEW & CALENDAR */}
          {subTab === 'overview' && (
            <EventOverviewPanel
              selectedEvent={selectedEvent}
              statusLabels={EVENT_STATUS_LABELS}
              confirmedSeats={confirmedSeats}
              uploadingCover={uploadingCover}
              deletingEvent={deletingEventId === selectedEvent.id}
              onTriggerCoverUpload={() => coverFileInputRef.current?.click()}
              onEditEvent={openEditEventModal}
              onDeleteEvent={handleDeleteEvent}
              calYearMonth={calYearMonth}
              onChangeCalYearMonth={setCalYearMonth}
              calendarDays={calendarDays}
              tasks={tasks}
              expenses={expenses}
            />
          )}

          {/* 2. TASKS & SCHEDULE */}
          {subTab === 'tasks' && (
            <EventTasksPanel
              tasks={tasks}
              taskTitle={taskTitle}
              taskPhase={taskPhase}
              taskPriority={taskPriority}
              taskDueDate={taskDueDate}
              taskTimeSlot={taskTimeSlot}
              savingTask={savingTask}
              busyTaskId={busyTaskId}
              onChangeTitle={setTaskTitle}
              onChangePhase={setTaskPhase}
              onChangePriority={setTaskPriority}
              onChangeDueDate={setTaskDueDate}
              onChangeTimeSlot={setTaskTimeSlot}
              onAddTask={handleAddTask}
              onToggleTask={handleToggleTask}
              onDeleteTask={handleDeleteTask}
            />
          )}

          {/* 3. GUESTS & TABLES */}
          {subTab === 'guests' && (
            <EventGuestsPanel
              guests={guests}
              tables={tables}
              confirmedSeats={confirmedSeats}
              pendingGuestsCount={pendingGuestsCount}
              guestName={guestName}
              guestPhone={guestPhone}
              guestGroup={guestGroup}
              guestCompanions={guestCompanions}
              tableName={tableName}
              tableCapacity={tableCapacity}
              tableZone={tableZone}
              savingGuest={savingGuest}
              busyGuestId={busyGuestId}
              savingTable={savingTable}
              busyTableId={busyTableId}
              onChangeGuestName={setGuestName}
              onChangeGuestPhone={setGuestPhone}
              onChangeGuestGroup={setGuestGroup}
              onChangeGuestCompanions={setGuestCompanions}
              onChangeTableName={setTableName}
              onChangeTableCapacity={setTableCapacity}
              onChangeTableZone={setTableZone}
              onAddGuest={handleAddGuest}
              onAddTable={handleAddTable}
              onUpdateGuest={handleUpdateGuest}
              onDeleteGuest={handleDeleteGuest}
              onDeleteTable={handleDeleteTable}
              onExportGuestsCSV={handleExportGuestsCSV}
            />
          )}

          {/* 4. DIGITAL INVITATION & QR */}
          {subTab === 'invitation' && (
            <EventInvitationPanel
              selectedEvent={selectedEvent}
              inviteTheme={inviteTheme}
              inviteMessage={inviteMessage}
              rsvpEnabled={rsvpEnabled}
              inviteSavedMsg={inviteSavedMsg}
              inviteCopied={inviteCopied}
              inviteUrl={inviteUrl}
              rsvps={rsvps}
              publishingInvite={publishingInvite}
              busyRsvpId={busyRsvpId}
              onChangeTheme={setInviteTheme}
              onChangeMessage={setInviteMessage}
              onChangeRsvpEnabled={setRsvpEnabled}
              onCopyUrl={handleCopyInviteUrl}
              onPublishInvitation={handlePublishInvitation}
              onImportRsvpAsGuest={handleImportRsvpAsGuest}
            />
          )}

          {/* 5. FINANCES & PAYMENTS */}
          {subTab === 'finances' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <FestivaStatCard label="Tu presupuesto" value={formatMXN(selectedEvent.budget)} />
                <FestivaStatCard label="Ya comprometido" value={formatMXN(totalCommitted)} valueTone="magenta" />
                <FestivaStatCard label="Ya pagado" value={formatMXN(totalPaid)} valueTone="success" />
                <FestivaStatCard label="Falta por pagar" value={formatMXN(totalPendingDebt)} valueTone="warning" />
              </div>

              {/* Budget vs Real Bar */}
              <FestivaCard>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#1F1112]">Así va tu dinero</h3>
                    <p className="text-xs text-[#6E5A58] tabular-nums">
                      Llevas usado el {budgetPct}% · Lo que tienes para gastar: {formatMXN(Math.max(0, selectedEvent.budget - totalCommitted))}
                    </p>
                  </div>
                  <FestivaButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => window.print()}
                    className="no-print"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimir cuentas
                  </FestivaButton>
                </div>
                <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-[#F2EAE7]">
                  <div
                    className={`h-full transition-all ${totalCommitted > selectedEvent.budget ? 'bg-red-600' : 'bg-[#C81E2B]'}`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
              </FestivaCard>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="no-print lg:col-span-4 space-y-5">
                  <form onSubmit={handleAddExpense} className="festiva-card rounded-3xl p-5 space-y-3">
                    <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Registrar gasto o contrato</h3>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={expConcept}
                      onChange={(e) => setExpConcept(e.target.value)}
                      placeholder="Concepto (ej. Renta de salón)"
                      className={festivaInputClass}
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={expCategory}
                        onChange={(e) => setExpCategory(e.target.value)}
                        placeholder="Categoría"
                        className={festivaInputClass}
                      />
                      <input
                        type="text"
                        maxLength={120}
                        value={expProvider}
                        onChange={(e) => setExpProvider(e.target.value)}
                        placeholder="Proveedor"
                        className={festivaInputClass}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-[#1F1112] mb-1">Costo total (MXN)</label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={expTotal}
                          onChange={(e) => setExpTotal(Number(e.target.value))}
                          className={`${festivaInputClass} tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1F1112] mb-1">Anticipo pagado</label>
                        <input
                          type="number"
                          min={0}
                          value={expPaid}
                          onChange={(e) => setExpPaid(Number(e.target.value))}
                          className={`${festivaInputClass} tabular-nums`}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1F1112] mb-1">Fecha límite de liquidación</label>
                      <input
                        type="date"
                        value={expDueDate}
                        onChange={(e) => setExpDueDate(e.target.value)}
                        className={festivaInputClass}
                      />
                    </div>
                    <FestivaButton type="submit" variant="primary" disabled={savingExpense} className="w-full">
                      {savingExpense ? 'Guardando...' : 'Agregar al presupuesto'}
                    </FestivaButton>
                  </form>

                  {/* Payment & Transfers Architecture */}
                  <form onSubmit={handleRegisterPayment} className="festiva-card rounded-3xl p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-[#C81E2B]" />
                      <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Registrar pago o anticipo</h3>
                    </div>
                    <p className="text-xs text-[#6E5A58]">
                      {txMethod === 'card_gateway_pending'
                        ? 'Los cobros en línea se vinculan directamente a un contrato formalizado y su importe se calcula y verifica en el servidor.'
                        : cardGatewayReady
                          ? 'Paga un contrato formalizado con tarjeta vía Mercado Pago o registra tus transferencias SPEI y pagos en efectivo.'
                          : 'Los pagos con tarjeta en línea estarán disponibles al activar Mercado Pago en el servidor; por ahora registra aquí tus transferencias SPEI o pagos en efectivo.'}
                    </p>
                    {paymentNotice && (
                      <div
                        className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                          paymentNoticeTone === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : paymentNoticeTone === 'error'
                              ? 'bg-red-50 border-red-200 text-red-900'
                              : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{paymentNotice}</span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <select
                        value={txMethod}
                        onChange={(e) => {
                          setTxMethod(e.target.value as TransactionMethod);
                          setPaymentNotice(null);
                        }}
                        className={festivaSelectClass}
                      >
                        <option value="bank_transfer">Transferencia SPEI</option>
                        <option value="cash">Efectivo con recibo</option>
                        <option value="card_gateway_pending">Tarjeta en línea (Mercado Pago)</option>
                      </select>

                      {txMethod === 'card_gateway_pending' ? (
                        <select
                          value={effectiveGatewayType}
                          onChange={(e) => setTxType(e.target.value as TransactionType)}
                          className={festivaSelectClass}
                        >
                          {depositPendingForSelected > 0 && <option value="deposit">Anticipo del contrato</option>}
                          <option value="final">Liquidación / saldo pendiente</option>
                        </select>
                      ) : (
                        <select
                          value={txType}
                          onChange={(e) => setTxType(e.target.value as TransactionType)}
                          className={festivaSelectClass}
                        >
                          <option value="deposit">Anticipo</option>
                          <option value="partial">Abono parcial</option>
                          <option value="final">Liquidación final</option>
                          <option value="refund_request">Solicitud reembolso</option>
                        </select>
                      )}
                    </div>

                    {txMethod === 'card_gateway_pending' ? (
                      <div className="space-y-3">
                        {payableContracts.length === 0 ? (
                          <div className="rounded-2xl border border-[#E5D7D3] bg-[#FAF7F5] p-3.5 text-xs space-y-2">
                            <p className="font-semibold text-[#1F1112]">
                              No tienes contratos formalizados con saldo pendiente para este evento.
                            </p>
                            <p className="text-[#6E5A58]">
                              Para proteger tu dinero, Mercado Pago solo cobra sobre contratos aceptados por cliente y proveedor.
                            </p>
                            {onOpenContracts && (
                              <FestivaButton
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => onOpenContracts()}
                              >
                                <FileCheck2 className="h-3.5 w-3.5 text-[#2E7D32]" />
                                Revisar contratos
                              </FestivaButton>
                            )}
                          </div>
                        ) : (
                          <>
                            <div>
                              <label className="block text-xs font-semibold text-[#1F1112] mb-1">
                                Contrato formalizado a pagar
                              </label>
                              <select
                                value={selectedPayableContract?.id || ''}
                                onChange={(e) => setTxContractId(e.target.value)}
                                className={festivaSelectClass}
                              >
                                {payableContracts.map((c) => {
                                  const pend = Math.max(0, (Number(c.totalAmount) || 0) - Math.max(0, Number(c.paidAmount) || 0));
                                  return (
                                    <option key={c.id} value={c.id}>
                                      {c.folio} · {c.providerBusinessName} (Saldo: {formatMXN(pend)})
                                    </option>
                                  );
                                })}
                              </select>
                            </div>

                            {selectedPayableContract && (
                              <div className="rounded-2xl border border-emerald-200 bg-[#EDF7EE]/70 p-3 text-xs space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-[#4A3537]">Total pactado:</span>
                                  <span className="font-mono font-bold text-[#1F1112]">
                                    {formatMXN(selectedPayableContract.totalAmount)}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-[#4A3537]">Pagado verificado:</span>
                                  <span className="font-mono font-semibold text-emerald-800">
                                    {formatMXN(selectedPayableContract.paidAmount || 0)}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between border-t border-emerald-200 pt-1.5 mt-1.5">
                                  <span className="font-bold text-[#1F1112]">Importe verificado a cobrar:</span>
                                  <span className="font-mono text-sm font-extrabold text-[#C81E2B]">
                                    {formatMXN(gatewayPreviewAmount)}
                                  </span>
                                </div>
                              </div>
                            )}

                            <FestivaButton
                              type="submit"
                              variant="dark"
                              disabled={startingCheckout || !selectedPayableContract}
                              className="w-full"
                            >
                              {startingCheckout ? 'Conectando con Mercado Pago...' : 'Pagar con Mercado Pago'}
                            </FestivaButton>
                          </>
                        )}
                      </div>
                    ) : (
                      <>
                        <input
                          type="number"
                          min={1}
                          required
                          value={txAmount || ''}
                          onChange={(e) => setTxAmount(Number(e.target.value))}
                          placeholder="Monto en MXN"
                          className={`${festivaInputClass} tabular-nums`}
                        />
                        <input
                          type="text"
                          maxLength={120}
                          value={txProvider}
                          onChange={(e) => setTxProvider(e.target.value)}
                          placeholder="Proveedor destinatario"
                          className={festivaInputClass}
                        />
                        <input
                          type="text"
                          maxLength={120}
                          value={txRef}
                          onChange={(e) => setTxRef(e.target.value)}
                          placeholder="Folio o referencia bancaria"
                          className={festivaInputClass}
                        />
                        <FestivaButton type="submit" variant="dark" disabled={savingTransaction} className="w-full">
                          {savingTransaction ? 'Guardando movimiento...' : 'Guardar movimiento'}
                        </FestivaButton>
                      </>
                    )}
                  </form>
                </div>

                <div className="lg:col-span-8 space-y-5">
                  <FestivaCard>
                    <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Desglose de gastos y adeudos</h3>
                    {expenses.length === 0 ? (
                      <p className="mt-3 text-xs text-[#6E5A58]">Aún no hay gastos registrados.</p>
                    ) : (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#E5D7D3] text-[#6E5A58]">
                              <th className="py-2 pr-3 font-semibold">Concepto</th>
                              <th className="py-2 pr-3 font-semibold text-right">Total</th>
                              <th className="py-2 pr-3 font-semibold text-right">Pagado</th>
                              <th className="py-2 pr-3 font-semibold text-right">Pendiente</th>
                              <th className="py-2 pr-3 font-semibold">Estado</th>
                              <th className="no-print py-2 text-right font-semibold">Acciones</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5D7D3]">
                            {expenses.map((ex) => {
                              const debt = Math.max(0, ex.totalAmount - ex.paidAmount);
                              return (
                                <tr key={ex.id}>
                                  <td className="py-2.5 pr-3">
                                    <p className="font-semibold text-[#1F1112]">{ex.concept}</p>
                                    <p className="text-[11px] text-[#6E5A58]">{ex.category} {ex.providerName ? `· ${ex.providerName}` : ''}</p>
                                  </td>
                                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#1F1112]">{formatMXN(ex.totalAmount)}</td>
                                  <td className="py-2.5 pr-3 text-right font-mono text-emerald-700 tabular-nums">{formatMXN(ex.paidAmount)}</td>
                                  <td className="py-2.5 pr-3 text-right font-mono text-amber-700 tabular-nums">{formatMXN(debt)}</td>
                                  <td className="py-2.5 pr-3 text-[#1F1112]">
                                    {ex.status === 'paid' ? 'Liquidado' : ex.status === 'deposit_paid' ? 'Anticipo' : 'Pendiente'}
                                  </td>
                                  <td className="no-print py-2.5 text-right space-x-2">
                                    {ex.status !== 'paid' && (
                                      <button
                                        type="button"
                                        disabled={busyExpenseId === ex.id}
                                        onClick={() => handleMarkExpensePaid(ex)}
                                        className="text-[#C81E2B] font-bold hover:underline disabled:opacity-50"
                                      >
                                        Liquidar
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={busyExpenseId === ex.id}
                                      onClick={() => handleDeleteExpense(ex.id)}
                                      className="text-[#6E5A58] hover:text-red-700 disabled:opacity-50"
                                    >
                                      Eliminar
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </FestivaCard>

                  <FestivaCard>
                    <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Historial de pagos ({transactions.length})</h3>
                    {transactions.length === 0 ? (
                      <p className="mt-2 text-xs text-[#6E5A58]">Todavía no has anotado pagos o anticipos.</p>
                    ) : (
                      <ul className="mt-3 divide-y divide-[#E5D7D3] text-xs">
                        {transactions.map((t) => (
                          <li key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                            <div>
                              <p className="font-semibold text-[#1F1112]">
                                {t.providerName || 'Movimiento'} · {t.type === 'deposit' ? 'Anticipo' : t.type === 'final' ? 'Liquidación' : t.type === 'refund_request' ? 'Reembolso' : 'Abono'}
                              </p>
                              <p className="text-[#6E5A58]">
                                {t.method === 'bank_transfer'
                                  ? 'Transferencia SPEI'
                                  : t.method === 'card_gateway_pending'
                                    ? 'Mercado Pago en línea'
                                    : 'Efectivo'}{' '}
                                {t.reference ? `· Ref: ${t.reference}` : ''}{' '}
                                ·{' '}
                                <span className={t.status === 'verified' ? 'font-bold text-emerald-700' : ''}>
                                  {t.status === 'verified'
                                    ? 'Verificado'
                                    : t.status === 'pending'
                                      ? 'Pendiente'
                                      : t.status === 'cancelled'
                                        ? 'Cancelado'
                                        : 'Registrado'}
                                </span>
                              </p>
                            </div>
                            <span className="font-mono font-bold text-[#1F1112] tabular-nums">{formatMXN(t.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </FestivaCard>
                </div>
              </div>
            </div>
          )}

          {/* 6. PROVIDERS & QUOTES FOR EVENT */}
          {subTab === 'providers' && (
            <EventProvidersPanel
              selectedEvent={selectedEvent}
              eventQuotes={eventQuotes}
              contracts={contracts}
              onNavigateMarketplace={onNavigateMarketplace}
              onOpenContracts={onOpenContracts}
            />
          )}
        </>
      )}

      {/* CREATE / EDIT EVENT MODAL */}
      <EventFormModal
        isOpen={showEventModal}
        editingEvent={editingEvent}
        isAuthenticated={Boolean(user)}
        formError={formError}
        evName={evName}
        evCategory={evCategory}
        evStatus={evStatus}
        evDate={evDate}
        evTime={evTime}
        evLocation={evLocation}
        evCity={evCity}
        evGuests={evGuests}
        evBudget={evBudget}
        evCover={evCover}
        evDesc={evDesc}
        uploadingCover={uploadingCover}
        savingEvent={savingEvent}
        onChangeName={setEvName}
        onChangeCategory={setEvCategory}
        onChangeStatus={setEvStatus}
        onChangeDate={setEvDate}
        onChangeTime={setEvTime}
        onChangeLocation={setEvLocation}
        onChangeCity={setEvCity}
        onChangeGuests={setEvGuests}
        onChangeBudget={setEvBudget}
        onChangeCover={setEvCover}
        onChangeDesc={setEvDesc}
        onDismissError={() => setFormError(null)}
        onRequireAuth={onRequireAuth}
        onUploadCoverFile={handleUploadCoverFile}
        onSubmit={handleSaveEvent}
        onClose={() => setShowEventModal(false)}
      />
    </div>
  );
};
