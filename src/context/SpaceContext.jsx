import { createContext, useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../hooks/useAuth';
import { BUSINESS_TEASER_PUBLIC, PLAN_LIMITS_ENFORCED, planAllows, planLimit } from '../data/plans';

export const SpaceContext = createContext(null);

const storageKey = (userId) => `gestion-depenses:space:${userId}`;

function loadChosen(userId) {
  try {
    return localStorage.getItem(storageKey(userId));
  } catch {
    return null;
  }
}

const modeKey = (userId) => `gestion-depenses:business-mode:${userId}`;

function loadMode(userId) {
  try {
    return localStorage.getItem(modeKey(userId)) !== 'off'; // activé par défaut pour un compte entreprise
  } catch {
    return true;
  }
}

function saveChosen(userId, spaceId) {
  try {
    localStorage.setItem(storageKey(userId), spaceId);
  } catch (error) {
    console.error("Erreur lors de la sauvegarde de l'espace :", error);
  }
}

/**
 * Espaces d'un utilisateur (ex. « Mon espace perso », « CESAM »).
 * Un seul login, plusieurs espaces totalement séparés : chaque donnée
 * (comptes, dépenses, revenus, budgets…) appartient à un espace.
 */
export function SpaceProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [spaces, setSpaces] = useState([]);
  const [chosenId, setChosenId] = useState(null);
  const [loadedFor, setLoadedFor] = useState(null);
  const [error, setError] = useState(null);
  const [entitled, setEntitled] = useState(false);
  const [plan, setPlan] = useState('gratuit');
  const [modeOn, setModeOn] = useState(true);

  const fetchSpaces = useCallback(async () => {
    if (!userId) return;
    setError(null);

    // Active les invitations reçues par email (sans effet s'il n'y en a pas).
    await supabase.rpc('accept_my_invites');

    const [{ data, error: err }, { data: memberships }, { data: planRow }] = await Promise.all([
      supabase.from('spaces').select('*').order('created_at', { ascending: true }),
      supabase.from('space_members').select('space_id, role').eq('user_id', userId),
      supabase.from('user_plans').select('business, plan').eq('user_id', userId).maybeSingle(),
    ]);
    // « Mode entreprise » : activé à la main (puis par abonnement) ; absent = appli simple comme avant.
    setEntitled(Boolean(planRow?.business));
    // niveau effectif : un compte « entreprise » (business) l'est toujours ; sinon la colonne plan, gratuit par défaut
    setPlan(planRow?.business ? 'entreprise' : planRow?.plan || 'gratuit');
    setModeOn(loadMode(userId));

    if (err) {
      console.error('Erreur de chargement des espaces :', err);
      setError(err);
      return;
    }

    let rows = data;
    // Filet de sécurité : un utilisateur doit toujours avoir son espace perso.
    if (!rows.some((s) => s.kind === 'perso')) {
      const { data: created, error: createErr } = await supabase
        .from('spaces')
        .insert([{ user_id: userId, name: 'Mon espace perso', kind: 'perso' }])
        .select()
        .single();
      if (createErr) {
        console.error("Erreur de création de l'espace perso :", createErr);
        setError(createErr);
        return;
      }
      rows = [created, ...rows];
    }

    const roles = new Map((memberships || []).map((m) => [m.space_id, m.role]));
    // role : 'owner' (créateur), 'editor' (saisie) ou 'viewer' (lecture seule)
    setSpaces(rows.map((s) => ({ ...s, role: s.user_id === userId ? 'owner' : roles.get(s.id) || 'viewer' })));
    setChosenId(loadChosen(userId));
    setLoadedFor(userId);
  }, [userId]);

  useEffect(() => {
    fetchSpaces();
  }, [fetchSpaces]);

  const ready = Boolean(userId) && loadedFor === userId;
  const visibleSpaces = useMemo(() => (ready ? spaces : []), [ready, spaces]);

  // Espace actif : celui choisi la dernière fois, sinon l'espace perso.
  const currentSpace = useMemo(() => {
    if (!ready) return null;
    return (
      spaces.find((s) => s.id === chosenId) ||
      spaces.find((s) => s.kind === 'perso') ||
      spaces[0] ||
      null
    );
  }, [ready, spaces, chosenId]);

  const spaceId = currentSpace?.id ?? null;

  const setSpaceId = useCallback(
    (id) => {
      if (!spaces.some((s) => s.id === id)) return;
      saveChosen(userId, id);
      setChosenId(id);
    },
    [spaces, userId]
  );

  const createSpace = useCallback(
    async (name, { activity = false } = {}) => {
      const clean = name.trim();
      if (!clean) return { error: new Error('Nom vide') };
      const { data, error: err } = await supabase
        .from('spaces')
        .insert([{ user_id: userId, name: clean, kind: 'custom', is_activity: activity }])
        .select()
        .single();
      if (err) {
        console.error("Erreur de création de l'espace :", err);
        return { error: err };
      }
      setSpaces((prev) => [...prev, { ...data, role: 'owner' }]);
      saveChosen(userId, data.id);
      setChosenId(data.id);
      return { data };
    },
    [userId]
  );

  const renameSpace = useCallback(async (id, name) => {
    const clean = name.trim();
    if (!clean) return { error: new Error('Nom vide') };
    const { data, error: err } = await supabase
      .from('spaces')
      .update({ name: clean })
      .eq('id', id)
      .select()
      .single();
    if (err) {
      console.error("Erreur de renommage de l'espace :", err);
      return { error: err };
    }
    setSpaces((prev) => prev.map((s) => (s.id === id ? { ...s, ...data } : s)));
    return { data };
  }, []);

  // Supprime l'espace ET toutes ses données (cascade en base). L'espace perso est protégé.
  const deleteSpace = useCallback(
    async (id) => {
      const target = spaces.find((s) => s.id === id);
      if (!target || target.kind === 'perso') {
        return { error: new Error('Cet espace ne peut pas être supprimé') };
      }
      const { error: err } = await supabase.from('spaces').delete().eq('id', id);
      if (err) {
        console.error("Erreur de suppression de l'espace :", err);
        return { error: err };
      }
      const perso = spaces.find((s) => s.kind === 'perso');
      setSpaces((prev) => prev.filter((s) => s.id !== id));
      if (perso) {
        saveChosen(userId, perso.id);
        setChosenId(perso.id);
      }
      return {};
    },
    [spaces, userId]
  );

  // Quitter un espace partagé (le propriétaire, lui, supprime l'espace).
  const leaveSpace = useCallback(
    async (id) => {
      const { error: err } = await supabase.from('space_members').delete().eq('space_id', id).eq('user_id', userId);
      if (err) {
        console.error("Erreur en quittant l'espace :", err);
        return { error: err };
      }
      const perso = spaces.find((s) => s.kind === 'perso');
      setSpaces((prev) => prev.filter((s) => s.id !== id));
      if (perso) {
        saveChosen(userId, perso.id);
        setChosenId(perso.id);
      }
      return {};
    },
    [spaces, userId]
  );

  const setBusinessMode = useCallback(
    (on) => {
      setModeOn(on);
      try {
        localStorage.setItem(modeKey(userId), on ? 'on' : 'off');
      } catch (error) {
        console.error('Erreur lors de la sauvegarde du mode :', error);
      }
    },
    [userId]
  );
  // entitled = droit (abonnement) ; business = droit ET interrupteur allumé -> fonctions d'entreprise visibles
  const business = entitled && modeOn;
  const showBusinessSwitch = entitled || BUSINESS_TEASER_PUBLIC;

  const role = currentSpace?.role ?? 'owner';

  // Mode entreprise, deux niveaux : « groupe » (aucune activité ouverte : vue du patron sur toutes ses
  // activités) ou « activité » (une seule activité ouverte : tout le menu ne montre que ses données).
  // Seuls les espaces marqués « activité » comptent ; le perso et la CESAM n'y entrent jamais.
  const activities = useMemo(() => visibleSpaces.filter((s) => s.is_activity), [visibleSpaces]);
  const inActivity = business && Boolean(currentSpace?.is_activity);
  const leaveActivity = useCallback(() => {
    const perso = spaces.find((s) => s.kind === 'perso');
    if (perso) setSpaceId(perso.id);
  }, [spaces, setSpaceId]);

  // Droits d'abonnement : can('fonction') et limite d'espaces. Les limites ne s'appliquent qu'une fois les abonnements ouverts.
  const can = useCallback((feature) => planAllows(plan, feature), [plan]);
  const ownedCount = useMemo(() => visibleSpaces.filter((s) => s.role === 'owner').length, [visibleSpaces]);
  const spaceLimit = planLimit(plan, 'spaces');
  const canCreateSpace = !PLAN_LIMITS_ENFORCED || spaceLimit === null || ownedCount < spaceLimit;

  const value = useMemo(
    () => ({
      plan,
      can,
      spaceLimit,
      canCreateSpace,
      spaces: visibleSpaces,
      currentSpace,
      spaceId,
      role,
      business,
      activities,
      inActivity,
      leaveActivity,
      entitled,
      showBusinessSwitch,
      setBusinessMode,
      isOwner: role === 'owner',
      canWrite: role !== 'viewer',
      ownerId: currentSpace?.user_id ?? userId,
      loading: Boolean(userId) && !ready && !error,
      error,
      reload: fetchSpaces,
      setSpaceId,
      createSpace,
      renameSpace,
      deleteSpace,
      leaveSpace,
    }),
    [
      plan, can, spaceLimit, canCreateSpace, visibleSpaces, currentSpace, spaceId, role, business, activities, inActivity, leaveActivity, entitled, showBusinessSwitch, setBusinessMode, userId, ready, error,
      fetchSpaces, setSpaceId, createSpace, renameSpace, deleteSpace, leaveSpace,
    ]
  );

  return <SpaceContext.Provider value={value}>{children}</SpaceContext.Provider>;
}
