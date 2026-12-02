import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import {
  Plus,
  CalendarDays,
  CheckSquare,
  Users,
  QrCode,
  Wallet,
  Briefcase,
  Trash2,
  Edit3,
  Download,
  Share2,
  Copy,
  Printer,
  Check,
  Clock,
  MapPin,
  CreditCard,
  AlertCircle,
  FileCheck2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, getAuthHeaders } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { CONTRACT_STATUS_LABELS } from '../lib/contractEngine';
import {
  CURATED_COVERS,
  DEMO_BUDGET_ITEMS,
  DEMO_DASHBOARD_EVENTS,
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
import { DemoNoticeBanner, EmptyState, ErrorBanner, LoadingSkeleton } from './UIStates';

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
  isDemoSession?: boolean;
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
  isDemoSession = false,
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
  const [evCover, setEvCover] = useState<string>(CURATED_COVERS[0].url);
  const [evStatus, setEvStatus] = useState<EventStatus>('planning');
  const [savingEvent, setSavingEvent] = useState(false);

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

  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestGroup, setGuestGroup] = useState('Familia');
  const [guestCompanions, setGuestCompanions] = useState(1);
  const [tableName, setTableName] = useState('');
  const [tableCapacity, setTableCapacity] = useState(10);
  const [tableZone, setTableZone] = useState('Principal');

  const [expConcept, setExpConcept] = useState('');
  const [expCategory, setExpCategory] = useState('Salón y jardín');
  const [expProvider, setExpProvider] = useState('');
  const [expTotal, setExpTotal] = useState(0);
  const [expPaid, setExpPaid] = useState(0);
  const [expDueDate, setExpDueDate] = useState('');

  // Transaction / Payment modal
  const [txAmount, setTxAmount] = useState(0);
  const [txType, setTxType] = useState<TransactionType>('deposit');
  const [txMethod, setTxMethod] = useState<TransactionMethod>('bank_transfer');
  const [txProvider, setTxProvider] = useState('');
  const [txRef, setTxRef] = useState('');
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [cardGatewayReady, setCardGatewayReady] = useState(false);

  // Invitation form state
  const [inviteTheme, setInviteTheme] = useState<InviteTheme>('editorial');
  const [inviteMessage, setInviteMessage] = useState('');
  const [rsvpEnabled, setRsvpEnabled] = useState(true);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteSavedMsg, setInviteSavedMsg] = useState<string | null>(null);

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

  // Check server payment gateway readiness
  useEffect(() => {
    if (!user) return;
    getAuthHeaders()
      .then((headers) => fetch('/api/payments/config', { headers }))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { cardGatewayReady?: boolean } | null) => {
        if (data) setCardGatewayReady(Boolean(data.cardGatewayReady));
      })
      .catch(() => {});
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
      query(collection(db, 'events', evId, 'tasks'), where('ownerId', '==', user.uid)),
      (snap) => {
        setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventTask, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `events/${evId}/tasks`)
    );

    const unsubExpenses = onSnapshot(
      query(collection(db, 'events', evId, 'expenses'), where('ownerId', '==', user.uid)),
      (snap) => {
        setExpenses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventExpense, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `events/${evId}/expenses`)
    );

    const unsubGuests = onSnapshot(
      query(collection(db, 'events', evId, 'guests'), where('ownerId', '==', user.uid)),
      (snap) => {
        setGuests(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventGuest, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `events/${evId}/guests`)
    );

    const unsubTables = onSnapshot(
      query(collection(db, 'events', evId, 'tables'), where('ownerId', '==', user.uid)),
      (snap) => {
        setTables(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventTable, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `events/${evId}/tables`)
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), where('ownerId', '==', user.uid), where('eventId', '==', evId)),
      (snap) => {
        setTransactions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FestivaTransaction, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );

    const unsubRsvps = onSnapshot(
      query(collection(db, 'invitations', evId, 'rsvps'), where('ownerId', '==', user.uid)),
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
    setEvCity(profile?.city || 'Acámbaro');
    setEvGuests(100);
    setEvBudget(50000);
    setEvDesc('');
    setEvCover(CURATED_COVERS[0].url);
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
    setEvCover(ev.coverImage || CURATED_COVERS[0].url);
    setEvStatus(ev.status);
    setShowEventModal(true);
  }

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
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
    const path = `events/${eventId}`;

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
    } catch (err) {
      setFormError('No pudimos guardar tu evento. Revisa tu conexión e intenta de nuevo.');
      handleFirestoreError(err, editingEvent ? OperationType.UPDATE : OperationType.CREATE, path);
    } finally {
      setSavingEvent(false);
    }
  }

  async function handleDeleteEvent(evId: string) {
    try {
      await deleteDoc(doc(db, 'events', evId));
      onSelectEventId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${evId}`);
    }
  }

  // --- TASKS ---
  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || !taskTitle.trim()) return;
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
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${selectedEvent.id}/tasks/${taskId}`);
    }
  }

  async function handleToggleTask(task: EventTask) {
    if (!selectedEvent) return;
    try {
      await updateDoc(doc(db, 'events', selectedEvent.id, 'tasks', task.id), {
        completed: !task.completed,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${selectedEvent.id}/tasks/${task.id}`);
    }
  }

  async function handleDeleteTask(taskId: string) {
    if (!selectedEvent) return;
    try {
      await deleteDoc(doc(db, 'events', selectedEvent.id, 'tasks', taskId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${selectedEvent.id}/tasks/${taskId}`);
    }
  }

  // --- GUESTS & TABLES ---
  async function handleAddGuest(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || !guestName.trim()) return;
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
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${selectedEvent.id}/guests/${guestId}`);
    }
  }

  async function handleUpdateGuest(guestId: string, patch: Partial<EventGuest>) {
    if (!selectedEvent) return;
    try {
      await updateDoc(doc(db, 'events', selectedEvent.id, 'guests', guestId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${selectedEvent.id}/guests/${guestId}`);
    }
  }

  async function handleDeleteGuest(guestId: string) {
    if (!selectedEvent) return;
    try {
      await deleteDoc(doc(db, 'events', selectedEvent.id, 'guests', guestId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${selectedEvent.id}/guests/${guestId}`);
    }
  }

  async function handleAddTable(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || !tableName.trim()) return;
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
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${selectedEvent.id}/tables/${tableId}`);
    }
  }

  function handleExportGuestsCSV() {
    if (!selectedEvent) return;
    const headers = ['Nombre', 'Teléfono', 'Grupo', 'Estado RSVP', 'Acompañantes', 'Total Lugares', 'Mesa', 'Asistencia'];
    const rows = guests.map((g) => [
      `"${g.fullName.replace(/"/g, '""')}"`,
      `"${(g.phone || '').replace(/"/g, '""')}"`,
      `"${(g.groupName || '').replace(/"/g, '""')}"`,
      g.rsvpStatus,
      String(g.companions),
      String(1 + g.companions),
      `"${(g.tableName || 'Sin asignar').replace(/"/g, '""')}"`,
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
    if (!user || !selectedEvent) return;
    setInviteSavedMsg(null);
    const inviteId = selectedEvent.id;
    try {
      await updateDoc(doc(db, 'events', selectedEvent.id), {
        inviteTheme,
        inviteMessage: inviteMessage.trim().slice(0, 600),
        rsvpEnabled,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'invitations', inviteId), {
        eventId: selectedEvent.id,
        ownerId: user.uid,
        eventName: selectedEvent.name,
        category: selectedEvent.category,
        date: selectedEvent.date,
        time: selectedEvent.time || '',
        location: selectedEvent.location,
        hostName: profile?.displayName || user.displayName || 'Anfitrión',
        inviteTheme,
        inviteMessage: inviteMessage.trim().slice(0, 600),
        rsvpEnabled,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setInviteSavedMsg('¡Listo! Tu invitación ya está lista para mandarla por WhatsApp y QR.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `invitations/${inviteId}`);
    }
  }

  async function handleImportRsvpAsGuest(rsvp: InvitationRsvp) {
    if (!user || !selectedEvent) return;
    const guestId = `guest_rsvp_${rsvp.id}`;
    try {
      await setDoc(doc(db, 'events', selectedEvent.id, 'guests', guestId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        fullName: rsvp.guestName.slice(0, 120),
        phone: (rsvp.phone || '').slice(0, 30),
        groupName: 'Confirmación Web',
        rsvpStatus: rsvp.attending ? 'confirmed' : 'declined',
        companions: rsvp.companions,
        tableId: '',
        tableName: '',
        checkedIn: false,
        notes: (rsvp.message || '').slice(0, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${selectedEvent.id}/guests/${guestId}`);
    }
  }

  // --- EXPENSES & TRANSACTIONS ---
  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || !expConcept.trim()) return;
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
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${selectedEvent.id}/expenses/${expId}`);
    }
  }

  async function handleRegisterPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || txAmount <= 0) return;
    setPaymentNotice(null);

    if (txMethod === 'card_gateway_pending' && !cardGatewayReady) {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/payments/prepare-intent', {
          method: 'POST',
          headers,
          body: JSON.stringify({ amount: txAmount, eventId: selectedEvent.id }),
        });
        const data = (await res.json()) as { error?: string };
        setPaymentNotice(
          data.error ||
            'El pago con tarjeta en línea se activará cuando habilitemos el cobro con tarjeta; por ahora registra aquí tus transferencias o pagos en efectivo.'
        );
      } catch {
        setPaymentNotice('No pudimos validar el pago con tarjeta en este momento.');
      }
      return;
    }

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
      setPaymentNotice('¡Listo! Guardamos tu pago en los gastos del evento.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `transactions/${txId}`);
    }
  }

  async function handleMarkExpensePaid(exp: EventExpense) {
    if (!selectedEvent) return;
    try {
      await updateDoc(doc(db, 'events', selectedEvent.id, 'expenses', exp.id), {
        paidAmount: exp.totalAmount,
        status: 'paid',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${selectedEvent.id}/expenses/${exp.id}`);
    }
  }

  async function handleDeleteExpense(expId: string) {
    if (!selectedEvent) return;
    try {
      await deleteDoc(doc(db, 'events', selectedEvent.id, 'expenses', expId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${selectedEvent.id}/expenses/${expId}`);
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

  const featuredCardEvent = selectedEvent || DEMO_DASHBOARD_EVENTS[0];
  const isFeaturedDemo = !selectedEvent;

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

      {/* Header & Event Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-[#0F0F12]">{sectionDefaultTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {events.length > 0 && (
            <select
              value={selectedEvent?.id || ''}
              onChange={(e) => onSelectEventId(e.target.value)}
              className="min-h-[44px] rounded-2xl border border-[#E5E7EB] bg-white px-3.5 text-sm font-semibold text-[#0F0F12] focus:border-[#D90479] focus:outline-none"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} ({formatDateEs(ev.date)})
                </option>
              ))}
            </select>
          )}
          {sectionMode !== 'events' && (
            <button
              type="button"
              onClick={() => openNewEventModal()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#D90479] px-5 py-2 text-sm font-bold text-white hover:bg-[#B80366] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Nueva fiesta
            </button>
          )}
        </div>
      </div>

      {/* Page 5 Featured Next Event + Service Checklist + Dashed Nueva Fiesta Button */}
      {sectionMode === 'events' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-[#0F0F12] p-6 text-white shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                TU PRÓXIMA FIESTA{isFeaturedDemo ? ' · EJEMPLO' : ''}
              </p>
              {selectedEvent && (
                <span className="text-xs font-medium text-[#A1A1AA]">
                  {EVENT_STATUS_LABELS[selectedEvent.status]}
                </span>
              )}
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold text-white">
              {featuredCardEvent.name}
            </h2>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              {formatDateEs(featuredCardEvent.date)} · {featuredCardEvent.location}
              {featuredCardEvent.city ? `, ${featuredCardEvent.city}` : ''}
            </p>
          </div>

          <div className="festiva-card overflow-hidden rounded-3xl divide-y divide-[#E5E7EB]">
            {coreServiceRows.map((row) => {
              const rowStatus = getCoreRowStatus(row.keywords);
              return (
                <div
                  key={row.slug}
                  className="flex items-center justify-between gap-3 px-5 py-4"
                >
                  <span className="text-sm sm:text-base font-bold text-[#0F0F12]">{row.label}</span>
                  <div className="flex items-center gap-3">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${
                        rowStatus === 'Contratado'
                          ? 'bg-emerald-50 text-emerald-700'
                          : rowStatus === 'Cotizado'
                            ? 'bg-[#FDF2F8] text-[#D90479]'
                            : 'bg-[#F5F5F7] text-[#6B7280]'
                      }`}
                    >
                      {rowStatus}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigateMarketplace(row.slug)}
                      className="min-h-[38px] rounded-xl border-[1.5px] border-[#0F0F12] bg-white px-4 py-1 text-xs font-bold text-[#0F0F12] hover:bg-[#0F0F12] hover:text-white transition-colors"
                    >
                      Buscar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => openNewEventModal()}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#D1D5DB] bg-transparent px-4 py-3 text-sm font-bold text-[#0F0F12] hover:border-[#0F0F12] hover:bg-white transition-colors"
          >
            <Plus className="h-4 w-4" />
            Nueva fiesta
          </button>
        </div>
      )}

      {!selectedEvent ? (
        <div className="space-y-6">
          {sectionMode !== 'events' && (
            <EmptyState
              icon={sectionMode === 'invitations' ? QrCode : Wallet}
              title={
                sectionMode === 'invitations'
                  ? 'Todavía no tienes fiestas para invitar'
                  : 'Todavía no tienes fiestas con presupuesto'
              }
              description={
                isDemoSession
                  ? 'Estás viendo un ejemplo. Puedes probar cómo se arma una fiesta o entrar a tu cuenta para guardar la tuya.'
                  : '¿Qué vamos a celebrar? Elige fecha, lugar, invitados y lo que tienes para gastar para activar tus tareas, mesas, QR y cuentas.'
              }
              actionLabel="Crear mi fiesta"
              onAction={() => openNewEventModal()}
              secondaryLabel={isDemoSession && onRequireAuth ? 'Iniciar sesión' : undefined}
              onSecondaryAction={isDemoSession ? onRequireAuth : undefined}
            />
          )}

          <DemoNoticeBanner
            title="Vista de ejemplo · Así se verá tu fiesta"
            description={
              sectionMode === 'invitations'
                ? 'Así se ve tu invitación con QR y confirmaciones cuando armes tu primera fiesta.'
                : sectionMode === 'budget'
                  ? 'Un ejemplo claro de cómo llevas el control de tu dinero, anticipos y lo que falta por pagar en MXN.'
                  : 'Arriba ves un ejemplo de tu próxima fiesta. Crea la tuya para activar calendario, invitados, invitaciones QR y gastos en MXN.'
            }
            actionLabel={isDemoSession && onRequireAuth ? 'Iniciar sesión' : undefined}
            onAction={isDemoSession ? onRequireAuth : undefined}
          />

          {sectionMode === 'invitations' && (
            <div className="rounded-3xl border border-[#E5E7EB] bg-white p-6 flex flex-col sm:flex-row items-center gap-6">
              <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3 shrink-0">
                <QRCodeSVG
                  value={`${window.location.origin}/?demo=invitacion`}
                  size={132}
                  bgColor="#FFFFFF"
                  fgColor="#0F0F12"
                />
              </div>
              <div className="space-y-2 text-center sm:text-left">
                <p className="text-xs font-bold text-[#D90479]">Ejemplo ilustrativo</p>
                <h3 className="font-display text-2xl font-bold text-[#0F0F12]">
                  {DEMO_DASHBOARD_EVENTS[0].name}
                </h3>
                <p className="text-xs text-[#6B7280]">
                  {formatDateEs(DEMO_DASHBOARD_EVENTS[0].date)} · {DEMO_DASHBOARD_EVENTS[0].time} hrs ·{' '}
                  {DEMO_DASHBOARD_EVENTS[0].location}, {DEMO_DASHBOARD_EVENTS[0].city}
                </p>
                <p className="text-xs text-[#6B7280]">
                  Incluye enlace para mandar por WhatsApp, código QR y confirmaciones de tus invitados.
                </p>
              </div>
            </div>
          )}

          {sectionMode === 'budget' && (
            <div className="rounded-3xl border border-[#E5E7EB] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#0F0F12]">
                    Ejemplo de gastos en MXN
                  </h3>
                  <p className="text-xs text-[#6B7280]">
                    Presupuesto de ejemplo: {formatMXN(145000)} · Pagado: {formatMXN(44500)}
                  </p>
                </div>
                <span className="text-xs font-bold text-[#D90479]">Ejemplo</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                      <th className="py-2 pr-3 font-medium">Concepto</th>
                      <th className="py-2 pr-3 font-medium text-right">Total</th>
                      <th className="py-2 pr-3 font-medium text-right">Pagado</th>
                      <th className="py-2 pr-3 font-medium text-right">Pendiente</th>
                      <th className="py-2 font-medium">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {DEMO_BUDGET_ITEMS.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-bold text-[#0F0F12]">{item.concept}</p>
                          <p className="text-[11px] text-[#6B7280]">
                            {item.category} · {item.providerName}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{formatMXN(item.totalAmount)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-emerald-700 tabular-nums">
                          {formatMXN(item.paidAmount)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-amber-700 tabular-nums">
                          {formatMXN(Math.max(0, item.totalAmount - item.paidAmount))}
                        </td>
                        <td className="py-2.5 text-[#6B7280]">{item.statusLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {sectionMode === 'events' && (
            <div className="rounded-3xl border border-[#E5E7EB] bg-white p-5 space-y-3">
              <h3 className="font-display text-lg font-bold text-[#0F0F12]">
                ¿Qué vamos a celebrar?
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {EVENT_CATEGORIES.map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => openNewEventModal(category)}
                    className="flex min-h-[44px] items-center justify-between rounded-2xl border border-[#E5E7EB] bg-[#F5F5F7] px-3.5 py-2 text-left text-xs font-bold text-[#0F0F12] hover:border-[#D90479]/60 hover:bg-white transition-colors"
                  >
                    <span className="truncate">{category}</span>
                    <Plus className="h-3.5 w-3.5 shrink-0 text-[#D90479]" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Sub-navigation bar */}
          <div className="no-print flex items-center gap-1 overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-[#EAECEF] p-1">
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
                    active ? 'bg-[#0F0F12] text-white shadow-xs' : 'text-[#6B7280] hover:text-[#0F0F12]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#D90479]' : 'text-[#6B7280]'}`} />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* 1. OVERVIEW & CALENDAR */}
          {subTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-4">
                <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
                  <div className="h-44 bg-[#FDF2F8]">
                    <img
                      src={selectedEvent.coverImage || CURATED_COVERS[0].url}
                      alt={selectedEvent.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="p-5 space-y-3">
                    <p className="text-xs text-[#6B7280]">
                      {selectedEvent.category} · {EVENT_STATUS_LABELS[selectedEvent.status]}
                    </p>
                    <h2 className="font-display text-xl font-semibold text-[#0F0F12]">{selectedEvent.name}</h2>
                    {selectedEvent.description && (
                      <p className="text-xs leading-relaxed text-[#6B7280]">{selectedEvent.description}</p>
                    )}
                    <div className="space-y-1.5 pt-2 border-t border-[#E5E7EB] text-xs text-[#6B7280]">
                      <p className="flex items-center gap-2">
                        <CalendarDays className="h-3.5 w-3.5 text-[#D90479]" />
                        <span>{formatDateEs(selectedEvent.date)} {selectedEvent.time ? `· ${selectedEvent.time} hrs` : ''}</span>
                      </p>
                      <p className="flex items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 text-[#D90479]" />
                        <span>{selectedEvent.location}{selectedEvent.city ? `, ${selectedEvent.city}` : ''}</span>
                      </p>
                      <p className="flex items-center gap-2 tabular-nums">
                        <Users className="h-3.5 w-3.5 text-[#D90479]" />
                        <span>{selectedEvent.estimatedGuests} estimados · {confirmedSeats} lugares confirmados</span>
                      </p>
                      <p className="flex items-center gap-2 font-mono tabular-nums text-[#0F0F12]">
                        <Wallet className="h-3.5 w-3.5 text-[#D90479]" />
                        <span>Presupuesto: {formatMXN(selectedEvent.budget)}</span>
                      </p>
                    </div>

                    <div className="pt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditEventModal(selectedEvent)}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#0F0F12] hover:bg-[#F5F5F7]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar evento
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteEvent(selectedEvent.id)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Interactive Calendar & Reminders */}
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E5E7EB]">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Calendario del evento</h3>
                      <p className="text-xs text-[#6B7280]">Fecha principal, tareas programadas y vencimientos de pagos</p>
                    </div>
                    <input
                      type="month"
                      value={calYearMonth}
                      onChange={(e) => setCalYearMonth(e.target.value)}
                      className="min-h-[38px] rounded-lg border border-[#E5E7EB] px-2.5 text-xs font-mono"
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#6B7280]">
                    {['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((d) => (
                      <div key={d} className="py-1">{d}</div>
                    ))}
                  </div>
                  <div className="mt-1 grid grid-cols-7 gap-1">
                    {calendarDays.map((cell, idx) => {
                      if (!cell.day) return <div key={`empty-${idx}`} className="h-12" />;
                      const isEventDay = cell.iso === selectedEvent.date;
                      const dayTasks = tasks.filter((t) => t.dueDate === cell.iso && !t.completed);
                      const dayPayments = expenses.filter((ex) => ex.dueDate === cell.iso && ex.status !== 'paid');
                      return (
                        <div
                          key={cell.iso}
                          className={`h-14 rounded-lg border p-1.5 text-left transition-colors ${
                            isEventDay
                              ? 'border-[#D90479] bg-[#D90479]/10 text-[#D90479]'
                              : 'border-[#E5E7EB]/70 bg-[#F5F5F7]'
                          }`}
                        >
                          <span className="font-mono text-xs font-semibold tabular-nums">{cell.day}</span>
                          {isEventDay && <p className="text-[10px] font-semibold truncate">Día evento</p>}
                          {!isEventDay && dayTasks.length > 0 && (
                            <p className="text-[10px] text-[#0F0F12] truncate">{dayTasks.length} tarea</p>
                          )}
                          {!isEventDay && dayPayments.length > 0 && (
                            <p className="text-[10px] text-amber-800 truncate">Pago</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Recordatorios próximos */}
                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                  <h3 className="text-sm font-semibold text-[#0F0F12]">Recordatorios próximos</h3>
                  <div className="mt-3 space-y-2 text-xs">
                    {tasks.filter((t) => !t.completed).slice(0, 4).map((t) => (
                      <div key={t.id} className="flex items-center justify-between border-b border-[#E5E7EB] pb-2">
                        <span className="text-[#0F0F12]">{t.title}</span>
                        <span className="font-mono text-[#6B7280]">{t.dueDate ? formatDateEs(t.dueDate) : 'Sin fecha'}</span>
                      </div>
                    ))}
                    {tasks.filter((t) => !t.completed).length === 0 && (
                      <p className="text-[#6B7280]">No hay tareas pendientes registradas para este evento.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. TASKS & TIMELINE */}
          {subTab === 'tasks' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form onSubmit={handleAddTask} className="lg:col-span-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-3 h-fit">
                <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Agregar pendiente o actividad</h3>
                <div>
                  <label className="block text-xs font-medium mb-1">Descripción</label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Ej. Confirmar prueba de menú / Llegada del DJ"
                    className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium mb-1">Tipo</label>
                    <select
                      value={taskPhase}
                      onChange={(e) => setTaskPhase(e.target.value as TaskPhase)}
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-sm"
                    >
                      <option value="checklist">Lista de pendientes</option>
                      <option value="timeline">Cronograma del día</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Prioridad</label>
                    <select
                      value={taskPriority}
                      onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-sm"
                    >
                      <option value="alta">Alta</option>
                      <option value="media">Media</option>
                      <option value="baja">Baja</option>
                    </select>
                  </div>
                </div>
                {taskPhase === 'checklist' ? (
                  <div>
                    <label className="block text-xs font-medium mb-1">Fecha límite</label>
                    <input
                      type="date"
                      value={taskDueDate}
                      onChange={(e) => setTaskDueDate(e.target.value)}
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium mb-1">Horario (ej. 19:30)</label>
                    <input
                      type="time"
                      value={taskTimeSlot}
                      onChange={(e) => setTaskTimeSlot(e.target.value)}
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-lg bg-[#D90479] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#B80366]"
                >
                  Agregar al plan
                </button>
              </form>

              <div className="lg:col-span-8 space-y-6">
                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                  <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Lista de pendientes</h3>
                  {tasks.filter((t) => t.phase === 'checklist').length === 0 ? (
                    <p className="mt-3 text-xs text-[#6B7280]">Todavía no tienes pendientes. Agrega tus tareas o pídele ideas a tu asistente FESTIVA.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[#E5E7EB]">
                      {tasks
                        .filter((t) => t.phase === 'checklist')
                        .map((t) => (
                          <li key={t.id} className="py-3 flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => handleToggleTask(t)}
                              className="flex items-center gap-3 text-left flex-1 min-w-0"
                            >
                              <span
                                className={`flex h-5 w-5 items-center justify-center rounded border shrink-0 ${
                                  t.completed ? 'border-[#D90479] bg-[#D90479] text-white' : 'border-[#758195]'
                                }`}
                              >
                                {t.completed && <Check className="h-3.5 w-3.5" />}
                              </span>
                              <div className="min-w-0">
                                <p className={`text-sm truncate ${t.completed ? 'line-through text-[#6B7280]' : 'text-[#0F0F12]'}`}>
                                  {t.title}
                                </p>
                                <p className="text-xs text-[#6B7280]">
                                  Prioridad {t.priority} {t.dueDate ? `· ${formatDateEs(t.dueDate)}` : ''}
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="p-2 text-[#6B7280] hover:text-red-700"
                              aria-label="Eliminar tarea"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                  <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Cronograma del día del evento</h3>
                  {tasks.filter((t) => t.phase === 'timeline').length === 0 ? (
                    <p className="mt-3 text-xs text-[#6B7280]">Agrega horarios clave (recepción, banquete, vals, pastel) para coordinar tu evento.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[#E5E7EB]">
                      {tasks
                        .filter((t) => t.phase === 'timeline')
                        .sort((a, b) => (a.timeSlot || '').localeCompare(b.timeSlot || ''))
                        .map((t) => (
                          <li key={t.id} className="py-3 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono text-xs font-semibold text-[#D90479] tabular-nums shrink-0 flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5" />
                                {t.timeSlot || '--:--'}
                              </span>
                              <span className="text-sm text-[#0F0F12] truncate">{t.title}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="p-2 text-[#6B7280] hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. GUESTS & TABLES */}
          {subTab === 'guests' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <p className="text-xs text-[#6B7280]">Invitados registrados</p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{guests.length}</p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <p className="text-xs text-[#6B7280]">Lugares confirmados</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">{confirmedSeats}</p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <p className="text-xs text-[#6B7280]">Por confirmar</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">{pendingGuestsCount}</p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <p className="text-xs text-[#6B7280]">Mesas creadas</p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{tables.length}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-4 space-y-5">
                  <form onSubmit={handleAddGuest} className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-3">
                    <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Registrar invitado</h3>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Nombre completo"
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="tel"
                        maxLength={30}
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        placeholder="WhatsApp"
                        className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={guestGroup}
                        onChange={(e) => setGuestGroup(e.target.value)}
                        placeholder="Grupo (ej. Familia)"
                        className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Acompañantes adicionales</label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={guestCompanions}
                        onChange={(e) => setGuestCompanions(Number(e.target.value))}
                        className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm tabular-nums"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-lg bg-[#D90479] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#B80366]"
                    >
                      Agregar invitado
                    </button>
                  </form>

                  <form onSubmit={handleAddTable} className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-3">
                    <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Distribución de mesas</h3>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={tableName}
                      onChange={(e) => setTableName(e.target.value)}
                      placeholder="Ej. Mesa 1 - Novios"
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={tableCapacity}
                        onChange={(e) => setTableCapacity(Number(e.target.value))}
                        placeholder="Lugares"
                        className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm tabular-nums"
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={tableZone}
                        onChange={(e) => setTableZone(e.target.value)}
                        placeholder="Zona"
                        className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] bg-[#F5F5F7] px-4 py-2 text-sm font-medium text-[#0F0F12] hover:bg-[#F5F5F7]"
                    >
                      Crear mesa
                    </button>

                    {tables.length > 0 && (
                      <div className="pt-2 space-y-2">
                        {tables.map((tbl) => {
                          const assignedSeats = guests
                            .filter((g) => g.tableId === tbl.id)
                            .reduce((s, g) => s + 1 + g.companions, 0);
                          return (
                            <div key={tbl.id} className="rounded-lg border border-[#E5E7EB] p-2.5 text-xs">
                              <div className="flex items-center justify-between font-medium">
                                <span>{tbl.name}</span>
                                <span className="font-mono tabular-nums">{assignedSeats}/{tbl.capacity}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </form>
                </div>

                <div className="lg:col-span-8 rounded-2xl border border-[#E5E7EB] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
                    <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Invitados</h3>
                    <button
                      type="button"
                      onClick={handleExportGuestsCSV}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E5E7EB] px-3.5 py-1.5 text-xs font-medium text-[#0F0F12] hover:bg-[#F5F5F7]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Exportar CSV
                    </button>
                  </div>

                  {guests.length === 0 ? (
                    <p className="mt-4 text-xs text-[#6B7280]">Todavía no tienes invitados en la lista.</p>
                  ) : (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                            <th className="py-2.5 pr-3 font-medium">Invitado</th>
                            <th className="py-2.5 pr-3 font-medium">Lugares</th>
                            <th className="py-2.5 pr-3 font-medium">RSVP</th>
                            <th className="py-2.5 pr-3 font-medium">Mesa</th>
                            <th className="py-2.5 pr-3 font-medium">Asistencia</th>
                            <th className="py-2.5 text-right font-medium">Acción</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E7EB]">
                          {guests.map((g) => (
                            <tr key={g.id} className="hover:bg-[#F5F5F7]">
                              <td className="py-2.5 pr-3">
                                <p className="font-medium text-[#0F0F12]">{g.fullName}</p>
                                <p className="text-[11px] text-[#6B7280]">{g.groupName} {g.phone ? `· ${g.phone}` : ''}</p>
                              </td>
                              <td className="py-2.5 pr-3 font-mono tabular-nums">1 + {g.companions}</td>
                              <td className="py-2.5 pr-3">
                                <select
                                  value={g.rsvpStatus}
                                  onChange={(e) => handleUpdateGuest(g.id, { rsvpStatus: e.target.value as EventGuest['rsvpStatus'] })}
                                  className="rounded border border-[#E5E7EB] bg-white px-2 py-1 text-xs"
                                >
                                  <option value="pending">Pendiente</option>
                                  <option value="confirmed">Confirmado</option>
                                  <option value="declined">No asiste</option>
                                </select>
                              </td>
                              <td className="py-2.5 pr-3">
                                <select
                                  value={g.tableId || ''}
                                  onChange={(e) => {
                                    const tbl = tables.find((t) => t.id === e.target.value);
                                    handleUpdateGuest(g.id, {
                                      tableId: tbl?.id || '',
                                      tableName: tbl?.name || '',
                                    });
                                  }}
                                  className="rounded border border-[#E5E7EB] bg-white px-2 py-1 text-xs"
                                >
                                  <option value="">Sin asignar</option>
                                  {tables.map((t) => (
                                    <option key={t.id} value={t.id}>{t.name}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2.5 pr-3">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateGuest(g.id, { checkedIn: !g.checkedIn })}
                                  className={`rounded px-2 py-1 text-[11px] font-medium ${
                                    g.checkedIn ? 'bg-emerald-100 text-emerald-800' : 'bg-[#F5F5F7] text-[#6B7280]'
                                  }`}
                                >
                                  {g.checkedIn ? 'Presente' : 'Marcar entrada'}
                                </button>
                              </td>
                              <td className="py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteGuest(g.id)}
                                  className="p-1.5 text-[#6B7280] hover:text-red-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 4. DIGITAL INVITATION & QR */}
          {subTab === 'invitation' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form onSubmit={handlePublishInvitation} className="lg:col-span-5 rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-4">
                <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Arma tu invitación</h3>
                <div>
                  <label className="block text-xs font-medium mb-1">Estilo visual</label>
                  <select
                    value={inviteTheme}
                    onChange={(e) => setInviteTheme(e.target.value as InviteTheme)}
                    className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm"
                  >
                    <option value="editorial">Editorial Blanco & Azul Noche</option>
                    <option value="jardin">Jardín Botánico</option>
                    <option value="nocturno">Azul Noche & Eléctrico</option>
                    <option value="clasico">Clásico Hacienda</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Mensaje para tus invitados</label>
                  <textarea
                    rows={4}
                    maxLength={600}
                    value={inviteMessage}
                    onChange={(e) => setInviteMessage(e.target.value)}
                    className="w-full rounded-lg border border-[#E5E7EB] p-3 text-sm"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={rsvpEnabled}
                    onChange={(e) => setRsvpEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#D90479]"
                  />
                  <span>Dejar que confirmen asistencia en línea</span>
                </label>

                {inviteSavedMsg && (
                  <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-900">{inviteSavedMsg}</p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-lg bg-[#D90479] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#B80366]"
                >
                  Guardar y publicar invitación
                </button>

                <div className="pt-3 border-t border-[#E5E7EB] flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(inviteUrl);
                      setInviteCopied(true);
                      setTimeout(() => setInviteCopied(false), 2000);
                    }}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 py-2 text-xs font-medium hover:bg-[#F5F5F7]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {inviteCopied ? 'Enlace copiado' : 'Copiar enlace'}
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `¡Hola! Te invito a ${selectedEvent.name} el ${formatDateEs(selectedEvent.date)} en ${selectedEvent.location}. Confirma tu asistencia aquí: ${inviteUrl}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Mandar por WhatsApp
                  </a>
                </div>
              </form>

              <div className="lg:col-span-7 space-y-5">
                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 flex flex-col sm:flex-row items-center gap-6">
                  <div className="rounded-xl border border-[#E5E7EB] bg-white p-3 shrink-0">
                    <QRCodeSVG value={inviteUrl} size={148} bgColor="#FFFFFF" fgColor="#0F0F12" />
                  </div>
                  <div className="space-y-2 text-center sm:text-left">
                    <p className="text-xs font-medium text-[#D90479]">Así se ve tu invitación</p>
                    <h3 className="font-display text-2xl font-semibold text-[#0F0F12]">{selectedEvent.name}</h3>
                    <p className="text-xs text-[#6B7280]">
                      {formatDateEs(selectedEvent.date)} {selectedEvent.time ? `· ${selectedEvent.time} hrs` : ''} · {selectedEvent.location}
                    </p>
                    <p className="text-xs text-[#6B7280] italic">"{inviteMessage}"</p>
                    <a
                      href={inviteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block pt-1 text-xs font-semibold text-[#D90479] hover:underline"
                    >
                      Ver como invitado →
                    </a>
                  </div>
                </div>

                {/* Live RSVPs received from invitation link */}
                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                  <h3 className="font-display text-lg font-semibold text-[#0F0F12]">
                    Quienes ya respondieron ({rsvps.length})
                  </h3>
                  {rsvps.length === 0 ? (
                    <p className="mt-2 text-xs text-[#6B7280]">
                      Cuando compartas tu enlace por WhatsApp o QR, aquí irás viendo quién confirma.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[#E5E7EB]">
                      {rsvps.map((r) => (
                        <li key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-semibold text-[#0F0F12]">{r.guestName}</p>
                            <p className="text-[#6B7280]">
                              {r.attending ? `Asiste (+${r.companions} acompañantes)` : 'No asiste'}
                              {r.message ? ` · "${r.message}"` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleImportRsvpAsGuest(r)}
                            className="rounded-lg border border-[#E5E7EB] px-3 py-1.5 font-medium hover:bg-[#F5F5F7]"
                          >
                            Pasar a lista de invitados
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 5. FINANCES & PAYMENTS */}
          {subTab === 'finances' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <p className="text-xs text-[#6B7280]">Tu presupuesto</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums">{formatMXN(selectedEvent.budget)}</p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <p className="text-xs text-[#6B7280]">Ya comprometido</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-[#D90479] tabular-nums">{formatMXN(totalCommitted)}</p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <p className="text-xs text-[#6B7280]">Ya pagado</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">{formatMXN(totalPaid)}</p>
                </div>
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <p className="text-xs text-[#6B7280]">Falta por pagar</p>
                  <p className="mt-1 font-mono text-xl font-semibold text-amber-700 tabular-nums">{formatMXN(totalPendingDebt)}</p>
                </div>
              </div>

              {/* Budget vs Real Bar */}
              <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#0F0F12]">Así va tu dinero</h3>
                    <p className="text-xs text-[#6B7280] tabular-nums">
                      Llevas usado el {budgetPct}% · Lo que tienes para gastar: {formatMXN(Math.max(0, selectedEvent.budget - totalCommitted))}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="no-print inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E5E7EB] px-3.5 py-1.5 text-xs font-medium hover:bg-[#F5F5F7]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimir cuentas
                  </button>
                </div>
                <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-[#F5F5F7]">
                  <div
                    className={`h-full transition-all ${totalCommitted > selectedEvent.budget ? 'bg-red-600' : 'bg-[#D90479]'}`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="no-print lg:col-span-4 space-y-5">
                  <form onSubmit={handleAddExpense} className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-3">
                    <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Registrar gasto o contrato</h3>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={expConcept}
                      onChange={(e) => setExpConcept(e.target.value)}
                      placeholder="Concepto (ej. Renta de salón)"
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={expCategory}
                        onChange={(e) => setExpCategory(e.target.value)}
                        placeholder="Categoría"
                        className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                      />
                      <input
                        type="text"
                        maxLength={120}
                        value={expProvider}
                        onChange={(e) => setExpProvider(e.target.value)}
                        placeholder="Proveedor"
                        className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium mb-1">Costo total (MXN)</label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={expTotal}
                          onChange={(e) => setExpTotal(Number(e.target.value))}
                          className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Anticipo pagado</label>
                        <input
                          type="number"
                          min={0}
                          value={expPaid}
                          onChange={(e) => setExpPaid(Number(e.target.value))}
                          className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm tabular-nums"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Fecha límite de liquidación</label>
                      <input
                        type="date"
                        value={expDueDate}
                        onChange={(e) => setExpDueDate(e.target.value)}
                        className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-lg bg-[#D90479] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#B80366]"
                    >
                      Agregar al presupuesto
                    </button>
                  </form>

                  {/* Payment & Transfers Architecture */}
                  <form onSubmit={handleRegisterPayment} className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-[#D90479]" />
                      <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Registrar pago o anticipo</h3>
                    </div>
                    <p className="text-xs text-[#6B7280]">
                      {cardGatewayReady
                        ? 'Ya puedes pagar con tarjeta en línea o anotar tus transferencias SPEI.'
                        : 'Los pagos con tarjeta en línea estarán disponibles cuando activemos el cobro con tarjeta; por ahora anota aquí tus transferencias o pagos en efectivo.'}
                    </p>
                    {paymentNotice && (
                      <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{paymentNotice}</span>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2.5">
                      <select
                        value={txType}
                        onChange={(e) => setTxType(e.target.value as TransactionType)}
                        className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs"
                      >
                        <option value="deposit">Anticipo</option>
                        <option value="partial">Abono parcial</option>
                        <option value="final">Liquidación final</option>
                        <option value="refund_request">Solicitud reembolso</option>
                      </select>
                      <select
                        value={txMethod}
                        onChange={(e) => setTxMethod(e.target.value as TransactionMethod)}
                        className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs"
                      >
                        <option value="bank_transfer">Transferencia SPEI</option>
                        <option value="cash">Efectivo con recibo</option>
                        <option value="card_gateway_pending">Tarjeta (requiere pasarela)</option>
                      </select>
                    </div>
                    <input
                      type="number"
                      min={1}
                      required
                      value={txAmount || ''}
                      onChange={(e) => setTxAmount(Number(e.target.value))}
                      placeholder="Monto en MXN"
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm tabular-nums"
                    />
                    <input
                      type="text"
                      maxLength={120}
                      value={txProvider}
                      onChange={(e) => setTxProvider(e.target.value)}
                      placeholder="Proveedor destinatario"
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                    />
                    <input
                      type="text"
                      maxLength={120}
                      value={txRef}
                      onChange={(e) => setTxRef(e.target.value)}
                      placeholder="Folio o referencia bancaria"
                      className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                    />
                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-lg bg-[#0F0F12] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#2a2a28]"
                    >
                      Guardar movimiento
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-8 space-y-5">
                  <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                    <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Desglose de gastos y adeudos</h3>
                    {expenses.length === 0 ? (
                      <p className="mt-3 text-xs text-[#6B7280]">Aún no hay gastos registrados.</p>
                    ) : (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                              <th className="py-2 pr-3 font-medium">Concepto</th>
                              <th className="py-2 pr-3 font-medium text-right">Total</th>
                              <th className="py-2 pr-3 font-medium text-right">Pagado</th>
                              <th className="py-2 pr-3 font-medium text-right">Pendiente</th>
                              <th className="py-2 pr-3 font-medium">Estado</th>
                              <th className="no-print py-2 text-right font-medium">Acciones</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5E7EB]">
                            {expenses.map((ex) => {
                              const debt = Math.max(0, ex.totalAmount - ex.paidAmount);
                              return (
                                <tr key={ex.id}>
                                  <td className="py-2.5 pr-3">
                                    <p className="font-medium text-[#0F0F12]">{ex.concept}</p>
                                    <p className="text-[11px] text-[#6B7280]">{ex.category} {ex.providerName ? `· ${ex.providerName}` : ''}</p>
                                  </td>
                                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{formatMXN(ex.totalAmount)}</td>
                                  <td className="py-2.5 pr-3 text-right font-mono text-emerald-700 tabular-nums">{formatMXN(ex.paidAmount)}</td>
                                  <td className="py-2.5 pr-3 text-right font-mono text-amber-700 tabular-nums">{formatMXN(debt)}</td>
                                  <td className="py-2.5 pr-3">
                                    {ex.status === 'paid' ? 'Liquidado' : ex.status === 'deposit_paid' ? 'Anticipo' : 'Pendiente'}
                                  </td>
                                  <td className="no-print py-2.5 text-right space-x-2">
                                    {ex.status !== 'paid' && (
                                      <button
                                        type="button"
                                        onClick={() => handleMarkExpensePaid(ex)}
                                        className="text-[#D90479] font-medium hover:underline"
                                      >
                                        Liquidar
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteExpense(ex.id)}
                                      className="text-[#6B7280] hover:text-red-700"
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
                  </div>

                  <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                    <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Historial de pagos ({transactions.length})</h3>
                    {transactions.length === 0 ? (
                      <p className="mt-2 text-xs text-[#6B7280]">Todavía no has anotado pagos o anticipos.</p>
                    ) : (
                      <ul className="mt-3 divide-y divide-[#E5E7EB] text-xs">
                        {transactions.map((t) => (
                          <li key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                            <div>
                              <p className="font-medium text-[#0F0F12]">
                                {t.providerName || 'Movimiento'} · {t.type === 'deposit' ? 'Anticipo' : t.type === 'final' ? 'Liquidación' : t.type === 'refund_request' ? 'Reembolso' : 'Abono'}
                              </p>
                              <p className="text-[#6B7280]">
                                {t.method === 'bank_transfer' ? 'Transferencia SPEI' : 'Efectivo'} {t.reference ? `· Ref: ${t.reference}` : ''}
                              </p>
                            </div>
                            <span className="font-mono font-semibold text-[#0F0F12] tabular-nums">{formatMXN(t.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 6. PROVIDERS & QUOTES FOR EVENT */}
          {subTab === 'providers' && (
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#0F0F12]">Proveedores de este evento</h3>
                  <p className="text-xs text-[#6B7280]">Precios que pediste y servicios contratados</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateMarketplace()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#D90479] px-4 py-2 text-xs font-medium text-white hover:bg-[#B80366] transition-colors"
                >
                  Encuentra todo para tu evento
                </button>
              </div>

              {eventQuotes.length === 0 ? (
                <p className="text-sm text-[#6B7280]">
                  Todavía no has pedido precios para {selectedEvent.name}. Entra a Encuentra todo para tu evento y pide precios reales.
                </p>
              ) : (
                <div className="divide-y divide-[#E5E7EB]">
                  {eventQuotes.map((q) => {
                    const linkedContract = contracts.find((c) => c.quoteId === q.id);
                    return (
                      <div key={q.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-[#0F0F12]">{q.providerName}</p>
                          <p className="text-xs text-[#6B7280]">
                            {q.serviceCategory || 'Servicio'} · Estado: <strong className="text-[#0F0F12]">{q.status}</strong>
                            {linkedContract ? ` · Contrato ${linkedContract.folio} (${CONTRACT_STATUS_LABELS[linkedContract.status]})` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          {typeof q.proposedAmount === 'number' && (
                            <span className="font-mono text-sm font-semibold text-[#D90479] tabular-nums">
                              {formatMXN(q.proposedAmount)}
                            </span>
                          )}
                          {(linkedContract || q.status === 'hired') && onOpenContracts && (
                            <button
                              type="button"
                              onClick={() => onOpenContracts(linkedContract?.id)}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0F0F12] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#27272F]"
                            >
                              <FileCheck2 className="h-3.5 w-3.5 text-[#D90479]" />
                              {linkedContract ? 'Ver contrato' : 'Contratos PDF'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* CREATE / EDIT EVENT MODAL */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <h2 className="font-display text-2xl font-semibold text-[#0F0F12]">
              {editingEvent ? 'Editar mi plan' : '¿Qué vamos a celebrar?'}
            </h2>
            <p className="mt-1 text-xs text-[#6B7280]">
              Cuéntanos lo básico de tu evento y lo que quieres gastar en MXN.
            </p>
            {formError && (
              <div className="mt-4">
                <ErrorBanner
                  title="Atención"
                  message={formError}
                  onDismiss={() => setFormError(null)}
                />
                {!user && onRequireAuth && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowEventModal(false);
                      onRequireAuth();
                    }}
                    className="mt-2 inline-flex min-h-[42px] w-full items-center justify-center rounded-lg bg-[#0F0F12] px-4 py-2 text-xs font-medium text-white hover:bg-[#2a2a28]"
                  >
                    Iniciar sesión o crear cuenta para guardar
                  </button>
                )}
              </div>
            )}
            <form onSubmit={handleSaveEvent} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium mb-1">Nombre del evento</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={evName}
                  onChange={(e) => setEvName(e.target.value)}
                  placeholder="Ej. Boda de Sofía y Diego / XV Años de Valeria"
                  className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Categoría</label>
                  <select
                    value={evCategory}
                    onChange={(e) => setEvCategory(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm"
                  >
                    {EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Estado</label>
                  <select
                    value={evStatus}
                    onChange={(e) => setEvStatus(e.target.value as EventStatus)}
                    className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm"
                  >
                    <option value="planning">En planeación</option>
                    <option value="confirmed">Confirmado</option>
                    <option value="in_progress">En curso</option>
                    <option value="completed">Finalizado</option>
                    <option value="cancelled">Cancelado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Fecha</label>
                  <input
                    type="date"
                    required
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Hora</label>
                  <input
                    type="time"
                    value={evTime}
                    onChange={(e) => setEvTime(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Ubicación / Salón</label>
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={evLocation}
                    onChange={(e) => setEvLocation(e.target.value)}
                    placeholder="Ej. Jardín Las Fuentes, Centro"
                    className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Ciudad</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={evCity}
                    onChange={(e) => setEvCity(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Invitados estimados</label>
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    required
                    value={evGuests}
                    onChange={(e) => setEvGuests(Number(e.target.value))}
                    className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Presupuesto (MXN)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={evBudget}
                    onChange={(e) => setEvBudget(Number(e.target.value))}
                    className="w-full min-h-[44px] rounded-lg border border-[#E5E7EB] px-3 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Imagen de portada</label>
                <div className="grid grid-cols-5 gap-2">
                  {CURATED_COVERS.map((cov) => (
                    <button
                      key={cov.id}
                      type="button"
                      onClick={() => setEvCover(cov.url)}
                      className={`overflow-hidden rounded-lg border-2 h-12 ${
                        evCover === cov.url ? 'border-[#D90479]' : 'border-transparent'
                      }`}
                    >
                      <img src={cov.url} alt={cov.label} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Descripción o notas</label>
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={evDesc}
                  onChange={(e) => setEvDesc(e.target.value)}
                  className="w-full rounded-lg border border-[#E5E7EB] p-3 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="min-h-[44px] rounded-lg border border-[#E5E7EB] px-4 py-2 text-sm font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEvent}
                  className="min-h-[44px] rounded-lg bg-[#D90479] px-5 py-2 text-sm font-medium text-white hover:bg-[#B80366] disabled:opacity-60"
                >
                  {savingEvent ? 'Guardando...' : editingEvent ? 'Guardar cambios' : 'Organizar mi evento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
