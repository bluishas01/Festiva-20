import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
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
  Camera,
  Upload,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, getAuthHeaders } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { CONTRACT_STATUS_LABELS } from '../lib/contractEngine';
import { uploadUserPhoto } from '../lib/marketplaceService';
import {
  EVENT_CATEGORIES,
  OPERATING_ZONE,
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
import { EmptyState, ErrorBanner, LoadingSkeleton } from './UIStates';
import { AppleMiniPair } from './AppleIllustrations';
import {
  FestivaButton,
  FestivaCard,
  FestivaHighlightSection,
  FestivaStatCard,
  FestivaStatusBadge,
  festivaInputClass,
  festivaSelectClass,
  festivaTextareaClass,
} from './FestivaUI';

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
  const [evCover, setEvCover] = useState<string>('');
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

  const [uploadingCover, setUploadingCover] = useState(false);
  const coverFileInputRef = React.useRef<HTMLInputElement | null>(null);

  async function handleUploadCoverFile(file: File, targetEventId?: string) {
    if (!user) return;
    setUploadingCover(true);
    setFormError(null);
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
      setFormError(err instanceof Error ? err.message : 'No se pudo subir la fotografía.');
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
    setEvCity('Acámbaro');
    setEvGuests(ev.estimatedGuests);
    setEvBudget(ev.budget);
    setEvDesc(ev.description || '');
    setEvCover(ev.coverImage || '');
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
    const sanitizedMessage = inviteMessage.trim().slice(0, 600);
    const sanitizedRsvp = Boolean(rsvpEnabled);

    try {
      await updateDoc(doc(db, 'events', selectedEvent.id), {
        inviteTheme,
        inviteMessage: sanitizedMessage,
        rsvpEnabled: sanitizedRsvp,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${selectedEvent.id}`);
    }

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

    let opType = OperationType.WRITE;
    try {
      const existingInvite = await getDoc(inviteRef);
      if (existingInvite.exists()) {
        opType = OperationType.UPDATE;
        await updateDoc(inviteRef, {
          ...invitationFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        opType = OperationType.CREATE;
        await setDoc(inviteRef, {
          eventId: selectedEvent.id,
          ownerId: user.uid,
          ...invitationFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setInviteSavedMsg('¡Listo! Tu invitación ya está lista para mandarla por WhatsApp y QR.');
    } catch (err) {
      handleFirestoreError(err, opType, `invitations/${inviteId}`);
    }
  }

  async function handleImportRsvpAsGuest(rsvp: InvitationRsvp) {
    if (!user || !selectedEvent) return;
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
    } catch (err) {
      handleFirestoreError(
        err,
        existingGuest ? OperationType.UPDATE : OperationType.CREATE,
        `events/${selectedEvent.id}/guests/${guestId}`
      );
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

    if (txMethod === 'card_gateway_pending') {
      if (!cardGatewayReady) {
        setPaymentNotice('El pago con tarjeta en línea requiere configurar y activar las llaves de Mercado Pago o Stripe en el servidor. Por ahora, registra tus transferencias SPEI o pagos en efectivo.');
        return;
      }
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/payments/mercado-pago/preference', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            amount: txAmount,
            title: `Pago servicio - ${txProvider || selectedEvent.name}`,
            quoteId: selectedEvent.id,
          }),
        });
        const data = (await res.json()) as { initPoint?: string; sandboxInitPoint?: string; error?: string };
        if (res.ok && (data.initPoint || data.sandboxInitPoint)) {
          window.location.href = data.initPoint || data.sandboxInitPoint!;
          return;
        } else {
          setPaymentNotice(data.error || 'No se pudo iniciar la sesión de pago con el proveedor.');
        }
      } catch {
        setPaymentNotice('Error al conectar con la pasarela de pagos.');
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

  const featuredCardEvent = selectedEvent || events[0] || {
    name: 'Mi Fiesta en Acámbaro',
    date: '2026-10-24',
    location: 'Zona Centro',
    city: 'Acámbaro',
    status: 'planning',
  };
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
        <div className="flex items-center gap-3">
          <AppleMiniPair className="h-9 w-12 shrink-0" />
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

          {/* 1. OVERVIEW & CALENDAR */}
          {subTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-4">
                <FestivaCard padding="none" className="overflow-hidden">
                  <div className="relative h-44 bg-[#FDF1F2] group overflow-hidden flex items-center justify-center">
                    {selectedEvent.coverImage ? (
                      <img
                        src={selectedEvent.coverImage}
                        alt={selectedEvent.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="text-center p-4 space-y-1">
                        <Camera className="mx-auto h-8 w-8 text-[#C81E2B]/60" />
                        <p className="text-xs font-bold text-[#1F1112]">Sin fotografía de portada</p>
                        <p className="text-[11px] text-[#6E5A58]">Sube tu propia foto del evento</p>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => coverFileInputRef.current?.click()}
                      disabled={uploadingCover}
                      className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-xl border border-white/40 bg-black/65 px-3 py-1.5 text-xs font-semibold text-white shadow-md backdrop-blur-xs hover:bg-black/80 transition-colors"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {uploadingCover ? 'Subiendo...' : selectedEvent.coverImage ? 'Cambiar foto' : 'Subir foto'}
                    </button>
                  </div>

                  <div className="p-5 space-y-3">
                    <p className="text-xs text-[#6E5A58]">
                      {selectedEvent.category} · {EVENT_STATUS_LABELS[selectedEvent.status]}
                    </p>
                    <h2 className="font-display text-xl font-extrabold text-[#1F1112]">{selectedEvent.name}</h2>
                    {selectedEvent.description && (
                      <p className="text-xs leading-relaxed text-[#6E5A58]">{selectedEvent.description}</p>
                    )}
                    <div className="space-y-1.5 pt-2 border-t border-[#E5D7D3] text-xs text-[#6E5A58]">
                      <p className="flex items-center gap-2">
                        <CalendarDays className="h-3.5 w-3.5 text-[#C81E2B]" />
                        <span>{formatDateEs(selectedEvent.date)} {selectedEvent.time ? `· ${selectedEvent.time} hrs` : ''}</span>
                      </p>
                      <p className="flex items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 text-[#C81E2B]" />
                        <span>{selectedEvent.location}{selectedEvent.city ? `, ${selectedEvent.city}` : ''}</span>
                      </p>
                      <p className="flex items-center gap-2 tabular-nums">
                        <Users className="h-3.5 w-3.5 text-[#C81E2B]" />
                        <span>{selectedEvent.estimatedGuests} estimados · {confirmedSeats} lugares confirmados</span>
                      </p>
                      <p className="flex items-center gap-2 font-mono tabular-nums text-[#1F1112]">
                        <Wallet className="h-3.5 w-3.5 text-[#C81E2B]" />
                        <span>Presupuesto: {formatMXN(selectedEvent.budget)}</span>
                      </p>
                    </div>

                    <div className="pt-3 flex items-center gap-2">
                      <FestivaButton
                        variant="secondary"
                        size="sm"
                        onClick={() => openEditEventModal(selectedEvent)}
                        className="flex-1"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar evento
                      </FestivaButton>
                      <FestivaButton
                        variant="danger"
                        size="sm"
                        onClick={() => handleDeleteEvent(selectedEvent.id)}
                        aria-label="Eliminar evento"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </FestivaButton>
                    </div>
                  </div>
                </FestivaCard>
              </div>

              {/* Interactive Calendar & Reminders */}
              <div className="lg:col-span-7 space-y-4">
                <FestivaCard>
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E5D7D3]">
                    <div>
                      <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Calendario del evento</h3>
                      <p className="text-xs text-[#6E5A58]">Fecha principal, tareas programadas y vencimientos de pagos</p>
                    </div>
                    <input
                      type="month"
                      value={calYearMonth}
                      onChange={(e) => setCalYearMonth(e.target.value)}
                      className="min-h-[38px] rounded-lg border border-[#E5D7D3] px-2.5 text-xs font-mono text-[#1F1112] focus:border-[#C81E2B] focus:outline-none"
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#6E5A58]">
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
                              ? 'border-[#C81E2B] bg-[#FDF1F2] text-[#C81E2B]'
                              : 'border-[#E5D7D3]/80 bg-[#FAF7F5]'
                          }`}
                        >
                          <span className="font-mono text-xs font-semibold tabular-nums">{cell.day}</span>
                          {isEventDay && <p className="text-[10px] font-semibold truncate">Día evento</p>}
                          {!isEventDay && dayTasks.length > 0 && (
                            <p className="text-[10px] text-[#1F1112] truncate">{dayTasks.length} tarea</p>
                          )}
                          {!isEventDay && dayPayments.length > 0 && (
                            <p className="text-[10px] text-amber-800 truncate">Pago</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </FestivaCard>

                {/* Recordatorios próximos */}
                <FestivaCard>
                  <h3 className="text-sm font-bold text-[#1F1112]">Recordatorios próximos</h3>
                  <div className="mt-3 space-y-2 text-xs">
                    {tasks.filter((t) => !t.completed).slice(0, 4).map((t) => (
                      <div key={t.id} className="flex items-center justify-between border-b border-[#E5D7D3] pb-2">
                        <span className="text-[#1F1112]">{t.title}</span>
                        <span className="font-mono text-[#6E5A58]">{t.dueDate ? formatDateEs(t.dueDate) : 'Sin fecha'}</span>
                      </div>
                    ))}
                    {tasks.filter((t) => !t.completed).length === 0 && (
                      <p className="text-[#6E5A58]">No hay tareas pendientes registradas para este evento.</p>
                    )}
                  </div>
                </FestivaCard>
              </div>
            </div>
          )}

          {/* 2. TASKS & TIMELINE */}
          {subTab === 'tasks' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form onSubmit={handleAddTask} className="lg:col-span-4 festiva-card rounded-3xl p-5 space-y-3 h-fit">
                <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Agregar pendiente o actividad</h3>
                <div>
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Descripción</label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Ej. Confirmar prueba de menú / Llegada del DJ"
                    className={festivaInputClass}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#1F1112] mb-1">Tipo</label>
                    <select
                      value={taskPhase}
                      onChange={(e) => setTaskPhase(e.target.value as TaskPhase)}
                      className={festivaSelectClass}
                    >
                      <option value="checklist">Lista de pendientes</option>
                      <option value="timeline">Cronograma del día</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1F1112] mb-1">Prioridad</label>
                    <select
                      value={taskPriority}
                      onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                      className={festivaSelectClass}
                    >
                      <option value="alta">Alta</option>
                      <option value="media">Media</option>
                      <option value="baja">Baja</option>
                    </select>
                  </div>
                </div>
                {taskPhase === 'checklist' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#1F1112] mb-1">Fecha límite</label>
                    <input
                      type="date"
                      value={taskDueDate}
                      onChange={(e) => setTaskDueDate(e.target.value)}
                      className={festivaInputClass}
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#1F1112] mb-1">Horario (ej. 19:30)</label>
                    <input
                      type="time"
                      value={taskTimeSlot}
                      onChange={(e) => setTaskTimeSlot(e.target.value)}
                      className={festivaInputClass}
                    />
                  </div>
                )}
                <FestivaButton type="submit" variant="primary" className="w-full">
                  Agregar al plan
                </FestivaButton>
              </form>

              <div className="lg:col-span-8 space-y-6">
                <FestivaCard>
                  <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Lista de pendientes</h3>
                  {tasks.filter((t) => t.phase === 'checklist').length === 0 ? (
                    <p className="mt-3 text-xs text-[#6E5A58]">Todavía no tienes pendientes. Agrega tus tareas o pídele ideas a tu asistente FESTIVA.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[#E5D7D3]">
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
                                  t.completed ? 'border-[#C81E2B] bg-[#C81E2B] text-white' : 'border-[#6E5A58]'
                                }`}
                              >
                                {t.completed && <Check className="h-3.5 w-3.5" />}
                              </span>
                              <div className="min-w-0">
                                <p className={`text-sm truncate ${t.completed ? 'line-through text-[#6E5A58]' : 'text-[#1F1112]'}`}>
                                  {t.title}
                                </p>
                                <p className="text-xs text-[#6E5A58]">
                                  Prioridad {t.priority} {t.dueDate ? `· ${formatDateEs(t.dueDate)}` : ''}
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="p-2 text-[#6E5A58] hover:text-red-700"
                              aria-label="Eliminar tarea"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                </FestivaCard>

                <FestivaCard>
                  <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Cronograma del día del evento</h3>
                  {tasks.filter((t) => t.phase === 'timeline').length === 0 ? (
                    <p className="mt-3 text-xs text-[#6E5A58]">Agrega horarios clave (recepción, banquete, vals, pastel) para coordinar tu evento.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[#E5D7D3]">
                      {tasks
                        .filter((t) => t.phase === 'timeline')
                        .sort((a, b) => (a.timeSlot || '').localeCompare(b.timeSlot || ''))
                        .map((t) => (
                          <li key={t.id} className="py-3 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono text-xs font-bold text-[#C81E2B] tabular-nums shrink-0 flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5" />
                                {t.timeSlot || '--:--'}
                              </span>
                              <span className="text-sm text-[#1F1112] truncate">{t.title}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="p-2 text-[#6E5A58] hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                </FestivaCard>
              </div>
            </div>
          )}

          {/* 3. GUESTS & TABLES */}
          {subTab === 'guests' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <FestivaStatCard label="Invitados registrados" value={guests.length} />
                <FestivaStatCard label="Lugares confirmados" value={confirmedSeats} valueTone="success" />
                <FestivaStatCard label="Por confirmar" value={pendingGuestsCount} valueTone="warning" />
                <FestivaStatCard label="Mesas creadas" value={tables.length} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-4 space-y-5">
                  <form onSubmit={handleAddGuest} className="festiva-card rounded-3xl p-5 space-y-3">
                    <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Registrar invitado</h3>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Nombre completo"
                      className={festivaInputClass}
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="tel"
                        maxLength={30}
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        placeholder="WhatsApp"
                        className={festivaInputClass}
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={guestGroup}
                        onChange={(e) => setGuestGroup(e.target.value)}
                        placeholder="Grupo (ej. Familia)"
                        className={festivaInputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1F1112] mb-1">Acompañantes adicionales</label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={guestCompanions}
                        onChange={(e) => setGuestCompanions(Number(e.target.value))}
                        className={`${festivaInputClass} tabular-nums`}
                      />
                    </div>
                    <FestivaButton type="submit" variant="primary" className="w-full">
                      Agregar invitado
                    </FestivaButton>
                  </form>

                  <form onSubmit={handleAddTable} className="festiva-card rounded-3xl p-5 space-y-3">
                    <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Distribución de mesas</h3>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={tableName}
                      onChange={(e) => setTableName(e.target.value)}
                      placeholder="Ej. Mesa 1 - Novios"
                      className={festivaInputClass}
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={tableCapacity}
                        onChange={(e) => setTableCapacity(Number(e.target.value))}
                        placeholder="Lugares"
                        className={`${festivaInputClass} tabular-nums`}
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={tableZone}
                        onChange={(e) => setTableZone(e.target.value)}
                        placeholder="Zona"
                        className={festivaInputClass}
                      />
                    </div>
                    <FestivaButton type="submit" variant="secondary" className="w-full">
                      Crear mesa
                    </FestivaButton>

                    {tables.length > 0 && (
                      <div className="pt-2 space-y-2">
                        {tables.map((tbl) => {
                          const assignedSeats = guests
                            .filter((g) => g.tableId === tbl.id)
                            .reduce((s, g) => s + 1 + g.companions, 0);
                          return (
                            <div key={tbl.id} className="rounded-xl border border-[#E5D7D3] bg-[#FAF7F5] p-2.5 text-xs">
                              <div className="flex items-center justify-between font-semibold text-[#1F1112]">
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

                <FestivaCard className="lg:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5D7D3]">
                    <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Invitados</h3>
                    <FestivaButton type="button" variant="secondary" size="sm" onClick={handleExportGuestsCSV}>
                      <Download className="h-3.5 w-3.5" />
                      Exportar CSV
                    </FestivaButton>
                  </div>

                  {guests.length === 0 ? (
                    <p className="mt-4 text-xs text-[#6E5A58]">Todavía no tienes invitados en la lista.</p>
                  ) : (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E5D7D3] text-[#6E5A58]">
                            <th className="py-2.5 pr-3 font-semibold">Invitado</th>
                            <th className="py-2.5 pr-3 font-semibold">Lugares</th>
                            <th className="py-2.5 pr-3 font-semibold">RSVP</th>
                            <th className="py-2.5 pr-3 font-semibold">Mesa</th>
                            <th className="py-2.5 pr-3 font-semibold">Asistencia</th>
                            <th className="py-2.5 text-right font-semibold">Acción</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5D7D3]">
                          {guests.map((g) => (
                            <tr key={g.id} className="hover:bg-[#FAF7F5]">
                              <td className="py-2.5 pr-3">
                                <p className="font-semibold text-[#1F1112]">{g.fullName}</p>
                                <p className="text-[11px] text-[#6E5A58]">{g.groupName} {g.phone ? `· ${g.phone}` : ''}</p>
                              </td>
                              <td className="py-2.5 pr-3 font-mono tabular-nums text-[#1F1112]">1 + {g.companions}</td>
                              <td className="py-2.5 pr-3">
                                <select
                                  value={g.rsvpStatus}
                                  onChange={(e) => handleUpdateGuest(g.id, { rsvpStatus: e.target.value as EventGuest['rsvpStatus'] })}
                                  className="rounded-lg border border-[#E5D7D3] bg-white px-2 py-1 text-xs text-[#1F1112]"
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
                                  className="rounded-lg border border-[#E5D7D3] bg-white px-2 py-1 text-xs text-[#1F1112]"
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
                                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                                    g.checkedIn ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-[#F2EAE7] text-[#6E5A58]'
                                  }`}
                                >
                                  {g.checkedIn ? 'Presente' : 'Marcar entrada'}
                                </button>
                              </td>
                              <td className="py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteGuest(g.id)}
                                  className="p-1.5 text-[#6E5A58] hover:text-red-700"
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
                </FestivaCard>
              </div>
            </div>
          )}

          {/* 4. DIGITAL INVITATION & QR */}
          {subTab === 'invitation' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form onSubmit={handlePublishInvitation} className="lg:col-span-5 festiva-card rounded-3xl p-5 space-y-4">
                <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Arma tu invitación</h3>
                <div>
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Estilo visual</label>
                  <select
                    value={inviteTheme}
                    onChange={(e) => setInviteTheme(e.target.value as InviteTheme)}
                    className={festivaSelectClass}
                  >
                    <option value="editorial">Editorial Crema &amp; Manzana</option>
                    <option value="jardin">Jardín Botánico</option>
                    <option value="nocturno">Manzana Carmín &amp; Hoja Verde</option>
                    <option value="clasico">Clásico Hacienda</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Mensaje para tus invitados</label>
                  <textarea
                    rows={4}
                    maxLength={600}
                    value={inviteMessage}
                    onChange={(e) => setInviteMessage(e.target.value)}
                    className={festivaTextareaClass}
                  />
                </div>

                <label className="flex items-center gap-2.5 text-sm text-[#1F1112]">
                  <input
                    type="checkbox"
                    checked={rsvpEnabled}
                    onChange={(e) => setRsvpEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#C81E2B]"
                  />
                  <span>Dejar que confirmen asistencia en línea</span>
                </label>

                {inviteSavedMsg && (
                  <p className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">{inviteSavedMsg}</p>
                )}

                <FestivaButton type="submit" variant="primary" className="w-full">
                  Guardar y publicar invitación
                </FestivaButton>

                <div className="pt-3 border-t border-[#E5D7D3] flex flex-wrap gap-2">
                  <FestivaButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    onClick={() => {
                      navigator.clipboard?.writeText(inviteUrl);
                      setInviteCopied(true);
                      setTimeout(() => setInviteCopied(false), 2000);
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {inviteCopied ? 'Enlace copiado' : 'Copiar enlace'}
                  </FestivaButton>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `¡Hola! Te invito a ${selectedEvent.name} el ${formatDateEs(selectedEvent.date)} en ${selectedEvent.location}. Confirma tu asistencia aquí: ${inviteUrl}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 transition-colors"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Mandar por WhatsApp
                  </a>
                </div>
              </form>

              <div className="lg:col-span-7 space-y-5">
                <FestivaCard padding="lg" className="flex flex-col sm:flex-row items-center gap-6">
                  <div className="rounded-2xl border border-[#E5D7D3] bg-white p-3 shrink-0">
                    <QRCodeSVG value={inviteUrl} size={148} bgColor="#FFFFFF" fgColor="#1F1112" />
                  </div>
                  <div className="space-y-2 text-center sm:text-left">
                    <p className="text-xs font-bold text-[#C81E2B]">Así se ve tu invitación</p>
                    <h3 className="font-display text-2xl font-extrabold text-[#1F1112]">{selectedEvent.name}</h3>
                    <p className="text-xs text-[#6E5A58]">
                      {formatDateEs(selectedEvent.date)} {selectedEvent.time ? `· ${selectedEvent.time} hrs` : ''} · {selectedEvent.location}
                    </p>
                    <p className="text-xs text-[#6E5A58] italic">"{inviteMessage}"</p>
                    <a
                      href={inviteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block pt-1 text-xs font-bold text-[#C81E2B] hover:underline"
                    >
                      Ver como invitado →
                    </a>
                  </div>
                </FestivaCard>

                {/* Live RSVPs received from invitation link */}
                <FestivaCard>
                  <h3 className="font-display text-lg font-extrabold text-[#1F1112]">
                    Quienes ya respondieron ({rsvps.length})
                  </h3>
                  {rsvps.length === 0 ? (
                    <p className="mt-2 text-xs text-[#6E5A58]">
                      Cuando compartas tu enlace por WhatsApp o QR, aquí irás viendo quién confirma.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[#E5D7D3]">
                      {rsvps.map((r) => (
                        <li key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-bold text-[#1F1112]">{r.guestName}</p>
                            <p className="text-[#6E5A58]">
                              {r.attending ? `Asiste (+${r.companions} acompañantes)` : 'No asiste'}
                              {r.message ? ` · "${r.message}"` : ''}
                            </p>
                          </div>
                          <FestivaButton
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => handleImportRsvpAsGuest(r)}
                          >
                            Pasar a lista de invitados
                          </FestivaButton>
                        </li>
                      ))}
                    </ul>
                  )}
                </FestivaCard>
              </div>
            </div>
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
                    <FestivaButton type="submit" variant="primary" className="w-full">
                      Agregar al presupuesto
                    </FestivaButton>
                  </form>

                  {/* Payment & Transfers Architecture */}
                  <form onSubmit={handleRegisterPayment} className="festiva-card rounded-3xl p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-[#C81E2B]" />
                      <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Registrar pago o anticipo</h3>
                    </div>
                    <p className="text-xs text-[#6E5A58]">
                      {cardGatewayReady
                        ? 'Ya puedes pagar con tarjeta en línea o anotar tus transferencias SPEI.'
                        : 'Los pagos con tarjeta en línea estarán disponibles cuando activemos el cobro con tarjeta; por ahora anota aquí tus transferencias o pagos en efectivo.'}
                    </p>
                    {paymentNotice && (
                      <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{paymentNotice}</span>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2.5">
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
                      <select
                        value={txMethod}
                        onChange={(e) => setTxMethod(e.target.value as TransactionMethod)}
                        className={festivaSelectClass}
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
                    <FestivaButton type="submit" variant="dark" className="w-full">
                      Guardar movimiento
                    </FestivaButton>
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
                                        onClick={() => handleMarkExpensePaid(ex)}
                                        className="text-[#C81E2B] font-bold hover:underline"
                                      >
                                        Liquidar
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteExpense(ex.id)}
                                      className="text-[#6E5A58] hover:text-red-700"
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
                                {t.method === 'bank_transfer' ? 'Transferencia SPEI' : 'Efectivo'} {t.reference ? `· Ref: ${t.reference}` : ''}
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
            <FestivaCard padding="lg" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-extrabold text-[#1F1112]">Proveedores de este evento</h3>
                  <p className="text-xs text-[#6E5A58]">Precios que pediste y servicios contratados</p>
                </div>
                <FestivaButton type="button" variant="primary" size="sm" onClick={() => onNavigateMarketplace()}>
                  Encuentra todo para tu evento
                </FestivaButton>
              </div>

              {eventQuotes.length === 0 ? (
                <p className="text-sm text-[#6E5A58]">
                  Todavía no has pedido precios para {selectedEvent.name}. Entra a Encuentra todo para tu evento y pide precios reales.
                </p>
              ) : (
                <div className="divide-y divide-[#E5D7D3]">
                  {eventQuotes.map((q) => {
                    const linkedContract = contracts.find((c) => c.quoteId === q.id);
                    return (
                      <div key={q.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-[#1F1112]">{q.providerName}</p>
                          <p className="text-xs text-[#6E5A58]">
                            {q.serviceCategory || 'Servicio'} · Estado: <strong className="text-[#1F1112]">{q.status}</strong>
                            {linkedContract ? ` · Contrato ${linkedContract.folio} (${CONTRACT_STATUS_LABELS[linkedContract.status]})` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          {typeof q.proposedAmount === 'number' && (
                            <span className="font-mono text-sm font-bold text-[#C81E2B] tabular-nums">
                              {formatMXN(q.proposedAmount)}
                            </span>
                          )}
                          {linkedContract && onOpenContracts && (
                            <FestivaButton
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => onOpenContracts(linkedContract.id)}
                            >
                              <FileCheck2 className="h-3.5 w-3.5 text-[#2E7D32]" />
                              Ver contrato
                            </FestivaButton>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </FestivaCard>
          )}
        </>
      )}

      {/* CREATE / EDIT EVENT MODAL */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl border border-[#E5D7D3] bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <h2 className="font-display text-2xl font-extrabold text-[#1F1112]">
              {editingEvent ? 'Editar mi plan' : '¿Qué vamos a celebrar?'}
            </h2>
            <p className="mt-1 text-xs text-[#6E5A58]">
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
                  <FestivaButton
                    type="button"
                    variant="dark"
                    size="sm"
                    className="mt-2 w-full"
                    onClick={() => {
                      setShowEventModal(false);
                      onRequireAuth();
                    }}
                  >
                    Iniciar sesión o crear cuenta para guardar
                  </FestivaButton>
                )}
              </div>
            )}
            <form onSubmit={handleSaveEvent} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#1F1112] mb-1">Nombre del evento</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={evName}
                  onChange={(e) => setEvName(e.target.value)}
                  placeholder="Ej. Boda de Sofía y Diego / XV Años de Valeria"
                  className={festivaInputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Categoría</label>
                  <select
                    value={evCategory}
                    onChange={(e) => setEvCategory(e.target.value)}
                    className={festivaSelectClass}
                  >
                    {EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Estado</label>
                  <select
                    value={evStatus}
                    onChange={(e) => setEvStatus(e.target.value as EventStatus)}
                    className={festivaSelectClass}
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
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Fecha</label>
                  <input
                    type="date"
                    required
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className={festivaInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Hora</label>
                  <input
                    type="time"
                    value={evTime}
                    onChange={(e) => setEvTime(e.target.value)}
                    className={festivaInputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Ubicación / Salón</label>
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={evLocation}
                    onChange={(e) => setEvLocation(e.target.value)}
                    placeholder="Ej. Jardín Las Fuentes, Centro"
                    className={festivaInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Zona de operación</label>
                  <input
                    type="text"
                    readOnly
                    value="Acámbaro, Guanajuato"
                    className={`${festivaInputClass} bg-[#FAF7F5] font-semibold text-[#2E7D32] cursor-default`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Invitados estimados</label>
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    required
                    value={evGuests}
                    onChange={(e) => setEvGuests(Number(e.target.value))}
                    className={`${festivaInputClass} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1F1112] mb-1">Presupuesto (MXN)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={evBudget}
                    onChange={(e) => setEvBudget(Number(e.target.value))}
                    className={`${festivaInputClass} tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-[#1F1112]">Imagen de portada</label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C81E2B] cursor-pointer hover:underline">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingCover ? 'Subiendo imagen...' : 'Subir mi propia foto'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadCoverFile(file, editingEvent?.id);
                      }}
                    />
                  </label>
                </div>
                {evCover ? (
                  <div className="relative mb-2 h-28 overflow-hidden rounded-2xl border border-[#E5D7D3]">
                    <img src={evCover} alt="Vista previa de portada" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setEvCover('')}
                      className="absolute bottom-2 right-2 rounded-lg bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs hover:bg-black/80"
                    >
                      Quitar foto
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#6E5A58]">No has asignado una foto aún (opcional).</p>
                )}
              </div>


              <div>
                <label className="block text-xs font-semibold text-[#1F1112] mb-1">Descripción o notas</label>
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={evDesc}
                  onChange={(e) => setEvDesc(e.target.value)}
                  className={festivaTextareaClass}
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <FestivaButton
                  type="button"
                  variant="ghost"
                  onClick={() => setShowEventModal(false)}
                >
                  Cancelar
                </FestivaButton>
                <FestivaButton
                  type="submit"
                  variant="primary"
                  disabled={savingEvent}
                >
                  {savingEvent ? 'Guardando...' : editingEvent ? 'Guardar cambios' : 'Organizar mi evento'}
                </FestivaButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
