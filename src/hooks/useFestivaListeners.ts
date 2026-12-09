import { useEffect, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type {
  AppNotification,
  ContractRecord,
  FestivaEvent,
  MarketplaceCategory,
  ProviderProfile,
  Quote,
} from '../types/festiva';

interface UseFestivaListenersOptions {
  user: FirebaseUser | null;
  isAdminServerVerified: boolean;
  selectedEventId: string | null;
  onSelectEventId: (id: string | null) => void;
  retryNonce: number;
}

export function useFestivaListeners({
  user,
  isAdminServerVerified,
  selectedEventId,
  onSelectEventId,
  retryNonce,
}: UseFestivaListenersOptions) {
  const [events, setEvents] = useState<FestivaEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [listenerError, setListenerError] = useState<string | null>(null);

  const [approvedProviders, setApprovedProviders] = useState<ProviderProfile[]>([]);
  const [myProvider, setMyProvider] = useState<ProviderProfile | null>(null);
  const [adminAllProviders, setAdminAllProviders] = useState<ProviderProfile[]>([]);
  const [categories, setCategories] = useState<MarketplaceCategory[]>([]);

  const [clientQuotes, setClientQuotes] = useState<Quote[]>([]);
  const [providerQuotes, setProviderQuotes] = useState<Quote[]>([]);
  const [clientContracts, setClientContracts] = useState<ContractRecord[]>([]);
  const [providerContracts, setProviderContracts] = useState<ContractRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [totalSpentAllEvents, setTotalSpentAllEvents] = useState(0);

  // Public Marketplace & Categories listeners
  useEffect(() => {
    const unsubProv = onSnapshot(
      query(collection(db, 'providers'), where('approvalStatus', '==', 'approved'), limit(150)),
      (snap) => {
        setApprovedProviders(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProviderProfile, 'id'>) }))
        );
      },
      () => setApprovedProviders([])
    );

    const unsubCat = onSnapshot(
      query(collection(db, 'categories'), where('active', '==', true), limit(50)),
      (snap) => {
        setCategories(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MarketplaceCategory, 'id'>) }))
        );
      },
      () => setCategories([])
    );

    return () => {
      unsubProv();
      unsubCat();
    };
  }, [retryNonce]);

  const userUid = user?.uid || null;
  const userEmailVerified = Boolean(user?.emailVerified);

  // Keep selectedEventId synced with loaded events without re-subscribing listeners
  useEffect(() => {
    if (!userUid || !userEmailVerified) return;
    if (events.length === 0) {
      if (selectedEventId !== null) {
        onSelectEventId(null);
      }
      return;
    }
    if (!selectedEventId || !events.some((ev) => ev.id === selectedEventId)) {
      onSelectEventId(events[0].id);
    }
  }, [events, selectedEventId, onSelectEventId, userUid, userEmailVerified]);

  // Authenticated user real-time Firestore listeners
  useEffect(() => {
    if (!userUid || !userEmailVerified) {
      setEvents([]);
      setEventsLoading(false);
      setClientQuotes([]);
      setProviderQuotes([]);
      setClientContracts([]);
      setProviderContracts([]);
      setMyProvider(null);
      setNotifications([]);
      setTotalSpentAllEvents(0);
      return;
    }

    setEventsLoading(true);
    setListenerError(null);

    const unsubEvents = onSnapshot(
      query(collection(db, 'events'), where('ownerId', '==', userUid), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FestivaEvent, 'id'>) }));
        setEvents(list);
        setEventsLoading(false);
      },
      (err) => {
        setEventsLoading(false);
        console.warn('Events listener error:', err);
        setListenerError('No pudimos cargar tus planes. Revisa tu conexión e intenta de nuevo.');
      }
    );

    const unsubClientQuotes = onSnapshot(
      query(collection(db, 'quotes'), where('clientId', '==', userUid), limit(150)),
      (snap) => {
        setClientQuotes(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Quote, 'id'>) })));
      },
      (err) => {
        console.warn('Client quotes listener error:', err);
        setListenerError('No pudimos cargar tus precios y solicitudes.');
      }
    );

    const unsubProvQuotes = onSnapshot(
      query(collection(db, 'quotes'), where('providerOwnerId', '==', userUid), limit(150)),
      (snap) => {
        setProviderQuotes(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Quote, 'id'>) })));
      },
      (err) => console.warn('Provider quotes listener error:', err)
    );

    const unsubMyProv = onSnapshot(
      query(collection(db, 'providers'), where('ownerId', '==', userUid), limit(5)),
      (snap) => {
        if (!snap.empty) {
          const d = snap.docs[0];
          setMyProvider({ id: d.id, ...(d.data() as Omit<ProviderProfile, 'id'>) });
        } else {
          setMyProvider(null);
        }
      },
      (err) => console.warn('My provider listener error:', err)
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', userUid), limit(100)),
      (snap) => {
        setNotifications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
        );
      },
      (err) => console.warn('Notifications listener error:', err)
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), where('ownerId', '==', userUid), limit(200)),
      (snap) => {
        const total = snap.docs.reduce((sum, d) => {
          const data = d.data() as { amount?: number; status?: string };
          return data.status !== 'cancelled' ? sum + (Number(data.amount) || 0) : sum;
        }, 0);
        setTotalSpentAllEvents(total);
      },
      (err) => console.warn('Transactions listener error:', err)
    );

    const unsubClientContracts = onSnapshot(
      query(collection(db, 'contracts'), where('clientId', '==', userUid), limit(150)),
      (snap) => {
        setClientContracts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContractRecord, 'id'>) }))
        );
      },
      (err) => console.warn('Client contracts listener error:', err)
    );

    const unsubProvContracts = onSnapshot(
      query(collection(db, 'contracts'), where('providerOwnerId', '==', userUid), limit(150)),
      (snap) => {
        setProviderContracts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContractRecord, 'id'>) }))
        );
      },
      (err) => console.warn('Provider contracts listener error:', err)
    );

    return () => {
      unsubEvents();
      unsubClientQuotes();
      unsubProvQuotes();
      unsubMyProv();
      unsubNotifs();
      unsubTx();
      unsubClientContracts();
      unsubProvContracts();
    };
  }, [userUid, userEmailVerified, retryNonce]);

  // Admin all providers listener
  useEffect(() => {
    if (!isAdminServerVerified) {
      setAdminAllProviders([]);
      return;
    }
    const unsubAllProv = onSnapshot(
      query(collection(db, 'providers'), limit(200)),
      (snap) => {
        setAdminAllProviders(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProviderProfile, 'id'>) }))
        );
      },
      () => setAdminAllProviders([])
    );
    return () => unsubAllProv();
  }, [isAdminServerVerified, retryNonce]);

  return {
    events,
    eventsLoading,
    listenerError,
    setListenerError,
    approvedProviders,
    myProvider,
    adminAllProviders,
    categories,
    clientQuotes,
    providerQuotes,
    clientContracts,
    providerContracts,
    notifications,
    totalSpentAllEvents,
  };
}
